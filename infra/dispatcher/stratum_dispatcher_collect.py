#!/usr/bin/env python3
"""Stratum dispatcher collector (0 AI): host/swap/containers/PSI -> JSON + history.

Запускается systemd-таймером stratum-dispatcher-collect.timer раз в 60 с.
Пишет только метрики/имена/счётчики (без env, логов и секретов):
  /var/lib/stratum/dispatcher/status.json
  /var/lib/stratum/dispatcher/history.ndjson (последние ~5000 строк)
  /opt/stacks/portal/html/dispatcher/status.json (для live-страницы портала)
Пороги алертов — из второго мнения Perplexity (раунд 2, 17.12.2026).
"""
import ipaddress
import json
import os
import re
import shutil
import socket
import ssl
import subprocess
import time
from datetime import datetime, timezone, timedelta

STATE_DIR = '/var/lib/stratum/dispatcher'
PORTAL_DIR = '/opt/stacks/portal/html/dispatcher'
STATE_FILE = os.path.join(STATE_DIR, 'state.json')
STATUS_FILE = os.path.join(STATE_DIR, 'status.json')
HISTORY_FILE = os.path.join(STATE_DIR, 'history.ndjson')
PORTAL_STATUS = os.path.join(PORTAL_DIR, 'status.json')
WORKSPACE_DIR = '/srv/stratum/volume/.cache/dispatcher'
WORKSPACE_STATUS = os.path.join(WORKSPACE_DIR, 'status.json')
ADMIN_STATE_FILE = os.path.join(STATE_DIR, 'admin-status.json')
ADMIN_PORTAL_DIR = '/opt/stacks/portal/html/admin'
ADMIN_PORTAL_STATUS = os.path.join(ADMIN_PORTAL_DIR, 'status.json')
ADMIN_WORKSPACE_STATUS = os.path.join(WORKSPACE_DIR, 'admin-status.json')
APT_CACHE_FILE = os.path.join(STATE_DIR, 'admin-apt-cache.json')
CERT_CACHE_FILE = os.path.join(STATE_DIR, 'admin-cert-cache.json')
CERT_DOMAINS = ['core.offlinenet.io', 'agents.offlinenet.io', 'plane.offlinenet.io', 'infra.offlinenet.io']
FIREWALL_CACHE_FILE = os.path.join(STATE_DIR, 'admin-firewall-cache.json')
FIREWALL_BASELINE_FILE = os.path.join(STATE_DIR, 'firewall-baseline.json')
IFACE = 'enp6s0'
MSK = timezone(timedelta(hours=3))
GiB = 1024 ** 3
MiB = 1024 ** 2
KIB = 1024

ERRORS = []


def add_error(msg):
    ERRORS.append(str(msg)[:300])


def run(cmd, timeout=12):
    try:
        p = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
        return p.returncode, (p.stdout or '').strip(), (p.stderr or '').strip()
    except Exception as e:
        add_error(' '.join(cmd[:2]) + ': ' + str(e)[:150])
        return 1, '', str(e)


def read_text(path, default=''):
    try:
        with open(path, encoding='utf-8') as f:
            return f.read().strip()
    except Exception:
        return default


def read_int(path, default=None):
    try:
        with open(path, encoding='utf-8') as f:
            return int(f.read().strip())
    except Exception:
        return default


def parse_kv_pressure(name):
    out = {}
    try:
        with open('/proc/pressure/' + name, encoding='utf-8') as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                kind, *rest = line.split()
                kind = kind.rstrip(':')
                vals = {}
                for tok in rest:
                    if '=' in tok:
                        k, v = tok.split('=', 1)
                        try:
                            vals[k] = float(v)
                        except ValueError:
                            pass
                out[kind] = vals
    except Exception as e:
        add_error('psi ' + name + ': ' + str(e)[:100])
    return out


def meminfo():
    d = {}
    try:
        with open('/proc/meminfo', encoding='utf-8') as f:
            for line in f:
                parts = line.split()
                if len(parts) >= 2:
                    try:
                        d[parts[0].rstrip(':')] = int(parts[1]) * KIB
                    except ValueError:
                        pass
    except Exception as e:
        add_error('meminfo: ' + str(e)[:100])
    return d


def swap_devices():
    devs = []
    try:
        with open('/proc/swaps', encoding='utf-8') as f:
            lines = f.read().strip().splitlines()
        for line in lines[1:]:
            parts = line.split()
            if len(parts) >= 5:
                try:
                    size = int(parts[2]) * KIB
                    used = int(parts[3]) * KIB
                except ValueError:
                    continue
                devs.append({
                    'name': parts[0], 'type': parts[1], 'size': size, 'used': used,
                    'used_pct': round(used * 100.0 / size, 1) if size else None,
                    'priority': parts[4],
                })
    except Exception as e:
        add_error('swaps: ' + str(e)[:100])
    return devs


def zswap_info():
    params = {}
    for p in ('enabled', 'compressor', 'max_pool_percent', 'shrinker_enabled'):
        params[p] = read_text('/sys/module/zswap/parameters/' + p, None)
    stats = {}
    dbg = '/sys/kernel/debug/zswap'
    if os.path.isdir(dbg):
        for p in ('stored_pages', 'pool_total_size', 'same_filled_pages', 'written_back_pages',
                  'reject_compress_poor', 'reject_compress_fail', 'reject_alloc_fail'):
            v = read_int(os.path.join(dbg, p))
            if v is not None:
                stats[p] = v
    return {'params': params, 'stats': stats}


def vmstat_key(key):
    try:
        with open('/proc/vmstat', encoding='utf-8') as f:
            for line in f:
                if line.startswith(key + ' '):
                    return int(line.split()[1])
    except Exception:
        pass
    return None


def cpu_times():
    try:
        with open('/proc/stat', encoding='utf-8') as f:
            parts = f.readline().split()
        nums = [int(x) for x in parts[1:9]]
        total = sum(nums)
        steal = nums[7]
        idle = nums[3] + nums[4]
        return {'total': total, 'steal': steal, 'idle': idle}
    except Exception:
        return None


def load_state():
    try:
        with open(STATE_FILE, encoding='utf-8') as f:
            return json.load(f)
    except Exception:
        return {}


def save_state(st):
    try:
        os.makedirs(STATE_DIR, exist_ok=True)
        tmp = STATE_FILE + '.tmp'
        with open(tmp, 'w', encoding='utf-8') as f:
            json.dump(st, f)
        os.replace(tmp, STATE_FILE)
    except Exception as e:
        add_error('state write: ' + str(e)[:100])


def containers_info():
    info = {
        'running': 0, 'restarting': 0, 'unhealthy': 0, 'oom_killed': 0,
        'top_mem': [], 'top_swap': [], 'restarted': [], 'total_defined': 0,
    }
    code, out, err = run(['docker', 'ps', '-aq'], timeout=15)
    if code != 0 or not out:
        add_error('docker ps: ' + (err or 'empty')[:120])
        return info
    ids = out.split()
    info['total_defined'] = len(ids)
    code, out, err = run(['docker', 'inspect'] + ids, timeout=25)
    if code != 0:
        add_error('docker inspect: ' + (err or 'rc')[:120])
        return info
    try:
        items = json.loads(out)
    except Exception as e:
        add_error('docker inspect json: ' + str(e)[:100])
        return info
    rows = []
    for c in items:
        try:
            name = (c.get('Name') or '').lstrip('/') or c.get('Id', '')[:12]
            state = c.get('State') or {}
            hc = c.get('HostConfig') or {}
            if state.get('Restarting'):
                info['restarting'] += 1
            if state.get('Running'):
                info['running'] += 1
            health = (state.get('Health') or {}).get('Status') if isinstance(state.get('Health'), dict) else ''
            if health == 'unhealthy':
                info['unhealthy'] += 1
            if state.get('OOMKilled'):
                info['oom_killed'] += 1
            restarts = int(c.get('RestartCount') or 0)
            if restarts:
                info['restarted'].append({'name': name, 'restarts': restarts})
            cid = c.get('Id') or ''
            mem = read_int('/sys/fs/cgroup/system.slice/docker-%s.scope/memory.current' % cid)
            if mem is None:
                mem = read_int('/sys/fs/cgroup/docker/%s/memory.current' % cid)
            sw = read_int('/sys/fs/cgroup/system.slice/docker-%s.scope/memory.swap.current' % cid)
            if sw is None:
                sw = read_int('/sys/fs/cgroup/docker/%s/memory.swap.current' % cid)
            rows.append({
                'name': name, 'running': bool(state.get('Running')), 'status': state.get('Status'),
                'health': health or None, 'restarts': restarts,
                'mem': mem, 'swap': sw,
                'mem_limit': hc.get('Memory'), 'swap_limit': hc.get('MemorySwap'),
            })
        except Exception as e:
            add_error('container parse: ' + str(e)[:100])
    def fmt(r):
        return {
            'name': r['name'], 'mem_mb': round((r['mem'] or 0) / MiB, 1) if r['mem'] is not None else None,
            'swap_mb': round((r['swap'] or 0) / MiB, 1) if r['swap'] is not None else None,
            'mem_limit_mb': round(r['mem_limit'] / MiB, 1) if r['mem_limit'] else None,
        }
    info['top_mem'] = [fmt(r) for r in sorted(rows, key=lambda r: (r['mem'] or 0), reverse=True)[:10]]
    info['top_swap'] = [fmt(r) for r in sorted(rows, key=lambda r: (r['swap'] or 0), reverse=True)[:10] if (r['swap'] or 0) > 0]
    info['restarted'] = info['restarted'][:10]
    return info


def systemd_info():
    out = {}
    for unit in ('stratum-backup.timer', 'stratum-opt-runtime.timer', 'stratum-dispatcher-collect.timer'):
        rc, so, se = run(['systemctl', 'is-active', unit], timeout=5)
        out[unit] = so or se or ('active' if rc == 0 else 'inactive')
    for unit in ('stratum-zswap.service', 'stratum-qdisc-fq.service', 'stratum-thp.service'):
        rc, so, se = run(['systemctl', 'is-enabled', unit], timeout=5)
        out[unit] = so or se or 'unknown'
    return out


def http_code(url):
    rc, so, se = run(['curl', '-s', '-o', '/dev/null', '-w', '%{http_code}', '--max-time', '7', url], timeout=11)
    return so.strip() if rc == 0 else '000'


def iso_utc(ts):
    try:
        return datetime.fromtimestamp(float(ts), tz=timezone.utc).isoformat(timespec='seconds')
    except Exception:
        return None


def us_to_iso(us):
    try:
        if not us:
            return None
        return datetime.fromtimestamp(float(us) / 1000000.0, tz=timezone.utc).isoformat(timespec='seconds')
    except Exception:
        return None


def json_file(path):
    try:
        with open(path, encoding='utf-8') as f:
            return json.load(f)
    except Exception:
        return None


def write_json_atomic(path, data, mode=0o644):
    parent = os.path.dirname(path)
    if parent:
        os.makedirs(parent, exist_ok=True)
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    os.chmod(tmp, mode)
    os.replace(tmp, path)


def svc_state(unit, verb):
    rc, so, se = run(['systemctl', verb, unit], timeout=5)
    return (so or se or ('active' if rc == 0 else 'inactive')).strip()


def host_admin_info(now):
    d = {}
    for line in read_text('/etc/os-release', '').splitlines():
        if '=' in line and not line.startswith('#'):
            k, v = line.split('=', 1)
            d[k] = v.strip().strip('"')
    uptime_s = None
    try:
        uptime_s = int(float(read_text('/proc/uptime', '0').split()[0]))
    except Exception:
        pass
    u = os.uname()
    ntp = None
    tz = None
    try:
        rc1, so1, _ = run(['timedatectl', 'show', '-p', 'NTPSynchronized', '--value'], timeout=5)
        if rc1 == 0:
            ntp = so1.strip() == 'yes'
        rc2, so2, _ = run(['timedatectl', 'show', '-p', 'Timezone', '--value'], timeout=5)
        if rc2 == 0:
            tz = so2.strip()
    except Exception:
        pass
    failed_units = []
    try:
        rcf, sof, _ = run(['systemctl', '--failed', '--no-legend', '--no-pager'], timeout=6)
        if rcf == 0:
            failed_units = [l.split()[0] for l in sof.splitlines() if l.strip()][:10]
    except Exception:
        pass
    need_restart = []
    try:
        rcn, son, _ = run(['needrestart', '-b'], timeout=12)
        for l in (son or '').splitlines():
            if l.startswith('NEEDRESTART-SVC:'):
                need_restart.append(l.split(':', 1)[1].strip())
    except Exception:
        pass
    inodes = {}
    try:
        stv = os.statvfs('/')
        if stv.f_files:
            inodes = {'total': stv.f_files, 'free': stv.f_ffree,
                      'used_pct': round((stv.f_files - stv.f_ffree) * 100.0 / stv.f_files, 1)}
    except Exception:
        pass
    block_devices = []
    try:
        rcb, sob, _ = run(['lsblk', '-dn', '-o', 'NAME,SIZE,TYPE,MODEL'], timeout=5)
        if rcb == 0:
            block_devices = [l.strip() for l in sob.splitlines() if l.strip()][:10]
    except Exception:
        pass
    smart = {'available': bool(shutil.which('smartctl')), 'note': None if shutil.which('smartctl') else 'smartctl не установлен; SMART не читается'}
    return {
        'hostname': u.nodename,
        'inodes': inodes,
        'block_devices': block_devices,
        'smart': smart,
        'ntp_synchronized': ntp,
        'timezone': tz,
        'failed_units': failed_units,
        'needrestart_services': need_restart[:20],
        'os': d.get('PRETTY_NAME') or d.get('NAME') or 'unknown',
        'version_id': d.get('VERSION_ID') or '',
        'codename': d.get('VERSION_CODENAME') or '',
        'kernel': u.release,
        'arch': u.machine,
        'uptime_s': uptime_s,
        'boot_time': iso_utc(now.timestamp() - uptime_s) if uptime_s is not None else None,
        'cpus': os.cpu_count(),
    }


def apt_admin_info(now):
    cache = json_file(APT_CACHE_FILE) or {}
    if now.timestamp() - float(cache.get('ts') or 0) > 600:
        rc, out, err = run(['apt', 'list', '--upgradable'], timeout=30)
        if rc == 0:
            lines = [l.strip() for l in out.splitlines() if l.strip() and not l.startswith('Listing')]
            cache = {
                'ts': now.timestamp(),
                'upgradable': len(lines),
                'security': sum(1 for l in lines if 'security' in l.lower()),
                'checked_at': now.isoformat(timespec='seconds'),
                'ok': True,
            }
        else:
            cache = dict(cache)
            cache['ts'] = float(cache.get('ts') or 0)
            cache['checked_at'] = now.isoformat(timespec='seconds')
            cache['ok'] = False
            cache['error'] = (err or 'apt list failed')[:160]
        try:
            write_json_atomic(APT_CACHE_FILE, cache, 0o600)
        except Exception as e:
            add_error('apt cache: ' + str(e)[:100])
    lists_mtimes = []
    try:
        for ent in os.scandir('/var/lib/apt/lists'):
            if ent.is_file() and not ent.name.endswith('.lock'):
                lists_mtimes.append(ent.stat().st_mtime)
    except Exception:
        pass
    last_apt = iso_utc(max(lists_mtimes)) if lists_mtimes else None
    last_upgrade = None
    try:
        starts = re.findall(r'^Start-Date: (.+)$', read_text('/var/log/apt/history.log', ''), re.M)
        if starts:
            last_upgrade = starts[-1].strip()
    except Exception:
        pass
    cfg = read_text('/etc/apt/apt.conf.d/20auto-upgrades', '')
    au_cfg = {
        'periodic_update': bool(re.search(r'Update-Package-Lists\s+"1"', cfg)),
        'unattended_upgrade': bool(re.search(r'Unattended-Upgrade\s+"1"', cfg)),
    }
    backups = []
    try:
        for name in os.listdir('/srv/stratum/volume/inbox/backups'):
            if name.endswith('-host-patches'):
                backups.append(name)
    except Exception:
        pass
    trivy = json_file('/var/lib/stratum/trivy-scan.json')
    restore = json_file('/var/lib/stratum/restore-drill.json')
    return {
        'upgradable': int(cache.get('upgradable') or 0),
        'security': int(cache.get('security') or 0),
        'checked_at': cache.get('checked_at'),
        'cache_ok': bool(cache.get('ok', True)),
        'last_apt_update': last_apt,
        'last_upgrade': last_upgrade,
        'reboot_required': os.path.exists('/var/run/reboot-required'),
        'unattended_upgrades': {
            'installed': bool(shutil.which('unattended-upgrade')),
            'active': svc_state('unattended-upgrades', 'is-active'),
            'enabled': svc_state('unattended-upgrades', 'is-enabled'),
            'config': au_cfg,
        },
        'trivy': trivy,
        'restore_drill': restore,
        'patch_backups': sorted(backups)[-3:],
    }


def ufw_admin_info():
    installed = bool(shutil.which('ufw'))
    rc, out, err = run(['ufw', 'status', 'verbose'], timeout=8)
    rules = []
    di = do = dr = None
    logging = None
    in_rules = False
    for line in out.splitlines():
        if line.startswith('Logging:'):
            logging = line.split(':', 1)[1].strip()
        elif line.startswith('Default:'):
            m = re.search(r'Default: (\w+) \(incoming\), (\w+) \(outgoing\), (\w+) \(routed\)', line)
            if m:
                di, do, dr = m.groups()
        elif line.startswith('-- '):
            in_rules = True
        elif in_rules and line.strip():
            m = re.match(r'^(.+?)\s{2,}(ALLOW|DENY|REJECT|LIMIT)(?:\s+(IN|OUT|FWD))?\s{2,}(.+)$', line.strip())
            if m:
                to, action, direction, frm = m.groups()
                frm = frm.split('#', 1)[0].strip()
                rules.append({'to': to.strip(), 'action': action, 'direction': direction or 'IN', 'from': frm})
    status = 'active' if 'Status: active' in out else ('inactive' if 'Status: inactive' in out else 'unknown')
    return {
        'installed': installed,
        'status': status if rc == 0 else 'error',
        'active': svc_state('ufw', 'is-active'),
        'enabled': svc_state('ufw', 'is-enabled'),
        'default_incoming': di,
        'default_outgoing': do,
        'default_routed': dr,
        'logging': logging,
        'rules': rules[:100],
        'rules_count': len(rules),
        'error': None if rc == 0 else (err or 'ufw status failed')[:160],
    }


def fail2ban_admin_info():
    installed = bool(shutil.which('fail2ban-client'))
    jails = []
    error = None
    if installed:
        rc, out, err = run(['fail2ban-client', 'status'], timeout=8)
        if rc == 0:
            m = re.search(r'Jail list:\s*(.+)', out)
            names = [x.strip() for x in (m.group(1).split(',') if m else []) if x.strip()]
            for name in names[:10]:
                rc2, out2, err2 = run(['fail2ban-client', 'status', name], timeout=6)
                if rc2 != 0:
                    jails.append({'name': name, 'error': (err2 or 'status failed')[:100]})
                    continue
                def grab(label):
                    mm = re.search(label + r':\s*(\d+)', out2)
                    return int(mm.group(1)) if mm else None
                jails.append({
                    'name': name,
                    'currently_banned': grab('Currently banned'),
                    'total_banned': grab('Total banned'),
                    'currently_failed': grab('Currently failed'),
                    'total_failed': grab('Total failed'),
                })
        else:
            error = (err or 'fail2ban-client failed')[:160]
    return {
        'installed': installed,
        'active': svc_state('fail2ban', 'is-active'),
        'enabled': svc_state('fail2ban', 'is-enabled'),
        'jails': jails,
        'error': error,
    }


def audit_admin_info():
    rc, out, err = run(['auditctl', '-l'], timeout=6)
    rules = len([l for l in out.splitlines() if l.strip()]) if rc == 0 else 0
    return {
        'installed': bool(shutil.which('auditctl')),
        'active': svc_state('auditd', 'is-active'),
        'enabled': svc_state('auditd', 'is-enabled'),
        'rules_count': rules,
        'error': None if rc == 0 else (err or 'auditctl failed')[:160],
    }


def automation_admin_info():
    rows = []
    rc, out, err = run(['systemctl', 'list-timers', '--all', '--no-pager', '--output=json'], timeout=10)
    items = []
    if rc == 0:
        try:
            items = json.loads(out)
        except Exception:
            items = []
    known = [
        'apt-daily.timer', 'apt-daily-upgrade.timer', 'trivy-scan.timer', 'restore-drill.timer',
        'stratum-backup.timer', 'backup-freshness.timer', 'backup-drift.timer', 'audit.timer',
        'stratum-dispatcher-collect.timer', 'stratum-dispatcher-alert.timer', 'portal-pulse.timer',
        'stratum-reboot-resume.timer', 'stratum-host-patches.timer',
    ]
    seen = set()
    for item in items:
        unit = item.get('unit') or ''
        if not unit:
            continue
        seen.add(unit)
        rows.append({
            'unit': unit,
            'activates': item.get('activates'),
            'next': us_to_iso(item.get('next')),
            'last': us_to_iso(item.get('last')),
            'active': 'active',
            'enabled': svc_state(unit, 'is-enabled'),
        })
    for unit in known:
        if unit in seen:
            continue
        rows.append({
            'unit': unit,
            'activates': None,
            'next': None,
            'last': None,
            'active': svc_state(unit, 'is-active'),
            'enabled': svc_state(unit, 'is-enabled'),
        })
    rows.sort(key=lambda r: r['unit'])
    scripts = []
    try:
        for name in sorted(os.listdir('/usr/local/bin')):
            if name.startswith('stratum-') or name == 'trivy-install-scan.sh':
                scripts.append(name)
    except Exception:
        pass
    return {'timers': rows, 'scripts': scripts}


def certs_admin_info(now):
    cache = json_file(CERT_CACHE_FILE) or {}
    if now.timestamp() - float(cache.get('ts') or 0) > 21600:
        results = []
        for domain in CERT_DOMAINS:
            try:
                ctx = ssl.create_default_context()
                with socket.create_connection((domain, 443), timeout=6) as sock:
                    with ctx.wrap_socket(sock, server_hostname=domain) as tls:
                        cert = tls.getpeercert()
                not_after = datetime.strptime(cert['notAfter'], '%b %d %H:%M:%S %Y %Z').replace(tzinfo=timezone.utc)
                days_left = round((not_after - now).total_seconds() / 86400.0, 1)
                results.append({'domain': domain, 'ok': True, 'not_after': not_after.isoformat(), 'days_left': days_left})
            except Exception as e:
                results.append({'domain': domain, 'ok': False, 'error': type(e).__name__ + ': ' + str(e)[:100]})
        cache = {'ts': now.timestamp(), 'checked_at': now.isoformat(timespec='seconds'), 'certs': results}
        try:
            write_json_atomic(CERT_CACHE_FILE, cache, 0o600)
        except Exception as e:
            add_error('cert cache: ' + str(e)[:100])
    return {'checked_at': cache.get('checked_at'), 'certs': cache.get('certs') or []}


def listening_ports_info():
    rc, out, err = run(['ss', '-ltnH'], timeout=6)
    if rc != 0:
        return [], (err or 'ss failed')[:160]
    by = {}
    for line in out.splitlines():
        parts = line.split()
        if len(parts) < 4:
            continue
        local = parts[3]
        if local.startswith('['):
            if ']:' not in local:
                continue
            host, port = local.rsplit(':', 1)
            host = host[1:-1]
        else:
            if ':' not in local:
                continue
            host, port = local.rsplit(':', 1)
        try:
            pnum = int(port)
        except Exception:
            continue
        if host.startswith('127.') or host == '::1':
            scope = 'loopback'
        elif host in ('0.0.0.0', '::', '*', ''):
            scope = 'public'
        elif host.startswith('172.20.') or host.startswith('10.') or host.startswith('192.168.'):
            scope = 'internal'
        else:
            scope = 'public'
        ent = by.setdefault(pnum, {'port': pnum, 'public': False, 'internal': False, 'loopback': False, 'addrs': []})
        ent[scope] = True
        if host not in ent['addrs']:
            ent['addrs'].append(host)
    return sorted(by.values(), key=lambda x: x['port']), None


def firewall_learning_info(now):
    cache = json_file(FIREWALL_CACHE_FILE) or {}
    if now.timestamp() - float(cache.get('ts') or 0) <= 300 and isinstance(cache.get('data'), dict):
        return cache['data']
    rc, out, err = run(['ufw', 'status', 'verbose'], timeout=8)
    allowed = set()
    if rc == 0:
        for line in out.splitlines():
            m = re.match(r'^(.+?)\s{2,}(ALLOW|LIMIT)(?:\s+(IN|OUT|FWD))?\s{2,}(.+)$', line.strip())
            if not m:
                continue
            to, action, direction, _frm = m.groups()
            if action not in ('ALLOW', 'LIMIT'):
                continue
            if direction and direction != 'IN':
                continue
            for pnum in re.findall(r'(?<!\d)(\d{1,5})/(?:tcp|udp)', to):
                try:
                    allowed.add(int(pnum))
                except Exception:
                    pass
    listeners, lerr = listening_ports_info()
    public_ports = sorted({x['port'] for x in listeners if x.get('public')})
    internal_ports = sorted({x['port'] for x in listeners if x.get('internal')})
    all_ports = sorted({x['port'] for x in listeners})
    baseline = json_file(FIREWALL_BASELINE_FILE)
    if not isinstance(baseline, dict) or not isinstance(baseline.get('known_public_ports'), list):
        baseline = {
            'created_at': now.isoformat(timespec='seconds'),
            'known_public_ports': public_ports,
            'known_internal_ports': internal_ports,
        }
        try:
            write_json_atomic(FIREWALL_BASELINE_FILE, baseline, 0o600)
        except Exception as e:
            add_error('firewall baseline: ' + str(e)[:100])
    known_public = set()
    for pnum in baseline.get('known_public_ports') or []:
        try:
            known_public.add(int(pnum))
        except Exception:
            pass
    new_public = sorted(set(public_ports) - known_public)
    missing_rule = sorted(p for p in public_ports if p not in allowed)
    stale_rule = sorted(p for p in allowed if p not in all_ports)

    blocks = 0
    skipped = 0
    src_counts = {}
    dpt_counts = {}
    brc, bout, _berr = run(['journalctl', '-k', '--grep', 'UFW BLOCK', '-n', '2000', '--no-pager', '-o', 'cat'], timeout=15)
    if brc == 0:
        for line in (bout or '').splitlines():
            if '[UFW BLOCK]' not in line:
                continue
            ms = re.search(r'\bSRC=(\S+)', line)
            if not ms:
                continue
            src = ms.group(1)
            try:
                ip = ipaddress.ip_address(src)
                if ip.is_loopback or ip.is_link_local or ip.is_multicast or ip.is_private:
                    skipped += 1
                    continue
            except Exception:
                skipped += 1
                continue
            blocks += 1
            src_counts[src] = src_counts.get(src, 0) + 1
            md = re.search(r'\bDPT=(\d+)', line)
            if md:
                try:
                    pnum = int(md.group(1))
                    dpt_counts[pnum] = dpt_counts.get(pnum, 0) + 1
                except Exception:
                    pass
    top_sources = [{'src': k, 'count': v} for k, v in sorted(src_counts.items(), key=lambda kv: (-kv[1], kv[0]))[:8]]
    top_ports = [{'port': k, 'count': v} for k, v in sorted(dpt_counts.items(), key=lambda kv: (-kv[1], kv[0]))[:8]]
    recommendations = []
    for pnum in new_public:
        recommendations.append({'severity': 'warning', 'code': 'new_public_port', 'title': 'Новый внешний порт %d' % pnum,
                                'detail': 'порт появился впервые и его нет в выученной базе; проверьте, нужен ли доступ, и только потом меняйте ufw вручную.'})
    for pnum in missing_rule:
        recommendations.append({'severity': 'warning', 'code': 'public_port_without_rule', 'title': 'Порт %d слушает снаружи без ALLOW-правила' % pnum,
                                'detail': 'сервис может быть недоступен снаружи; решите: закрыть сервис или добавить правило ufw вручную после теста доступа.'})
    for pnum in stale_rule:
        recommendations.append({'severity': 'info', 'code': 'stale_rule', 'title': 'Правило ufw для порта %d без слушателя' % pnum,
                                'detail': 'возможно, правило лишнее; удаляйте только вручную после проверки.'})
    added_src = 0
    for item in top_sources:
        if item['count'] >= 25 and added_src < 3:
            recommendations.append({'severity': 'info', 'code': 'blocked_source', 'title': 'Частые блокировки с %s (%d)' % (item['src'], item['count']),
                                    'detail': 'кандидат на fail2ban/бан; правило/бан добавлять вручную, авто-применения нет.'})
            added_src += 1
    data = {
        'checked_at': now.isoformat(timespec='seconds'),
        'window': 'последние 2000 UFW BLOCK',
        'blocks_analyzed': blocks,
        'skipped_events': skipped,
        'ufw_allowed_ports': sorted(allowed),
        'listeners': listeners,
        'public_ports': public_ports,
        'internal_ports': internal_ports,
        'baseline_created_at': baseline.get('created_at'),
        'new_public_ports': new_public,
        'missing_rule_ports': missing_rule,
        'stale_rule_ports': stale_rule,
        'top_sources': top_sources,
        'top_ports': top_ports,
        'recommendations': recommendations,
        'auto_apply': False,
        'note': 'Только наблюдения и рекомендации; правила ufw не изменяются.',
    }
    if lerr:
        data['listener_error'] = lerr
    try:
        write_json_atomic(FIREWALL_CACHE_FILE, {'ts': now.timestamp(), 'data': data}, 0o600)
    except Exception as e:
        add_error('firewall cache: ' + str(e)[:100])
    return data


def tcp_open(host, port, timeout=3):
    try:
        sock = socket.create_connection((host, port), timeout=timeout)
        sock.close()
        return True
    except Exception:
        return False


def access_admin_info(now):
    checks = []
    for name, url in [
        ('https_core', 'https://core.offlinenet.io/'),
        ('https_agents', 'https://agents.offlinenet.io/'),
        ('https_plane', 'https://plane.offlinenet.io/'),
        ('https_infra', 'https://infra.offlinenet.io/'),
    ]:
        code = http_code(url)
        ok = code.isdigit() and code != '000' and int(code) < 500
        checks.append({'name': name, 'url': url, 'code': code, 'ok': ok})
    for name, port in [('ssh_local', 2222), ('https_local', 443)]:
        checks.append({'name': name, 'url': '127.0.0.1:%d' % port, 'code': 'tcp', 'ok': tcp_open('127.0.0.1', port)})
    return {'checked_at': now.isoformat(timespec='seconds'), 'checks': checks, 'all_ok': all(c['ok'] for c in checks)}


def trends_slo_info(now):
    rows = []
    try:
        with open(HISTORY_FILE, encoding='utf-8') as f:
            lines = f.readlines()[-5000:]
        for line in lines:
            try:
                row = json.loads(line)
                t = datetime.fromisoformat(str(row.get('ts', '')).replace('Z', '+00:00'))
                row['_t'] = t
                rows.append(row)
            except Exception:
                continue
    except Exception:
        pass
    cutoff = now - timedelta(hours=24)
    samples = [r for r in rows if r.get('_t') and r['_t'] >= cutoff]
    if not samples:
        samples = rows[-100:]
    trends = {}
    if len(samples) >= 2:
        a, b = samples[0], samples[-1]
        def gib(v):
            try:
                return round(float(v) / GiB, 2)
            except Exception:
                return None
        trends = {
            'mem_available_gib_from': gib(a.get('mem_avail')), 'mem_available_gib_to': gib(b.get('mem_avail')),
            'swap_used_gib_from': gib(a.get('swap_used')), 'swap_used_gib_to': gib(b.get('swap_used')),
            'running_from': a.get('running'), 'running_to': b.get('running'),
            'restarting_sum': sum(int(r.get('restarting') or 0) for r in samples),
            'unhealthy_sum': sum(int(r.get('unhealthy') or 0) for r in samples),
        }
    total = len(samples)
    bad = sum(1 for r in samples if int(r.get('restarting') or 0) > 0 or int(r.get('unhealthy') or 0) > 0)
    health = round((total - bad) * 100.0 / total, 3) if total else None
    http_total = 0
    http_bad = 0
    for r in samples:
        svc = r.get('services')
        if not isinstance(svc, dict):
            continue
        for key in ('agents_http', 'plane_http'):
            val = str(svc.get(key) or '000')
            http_total += 1
            if not (val.isdigit() and val != '000' and int(val) < 500):
                http_bad += 1
    http_ok = round((http_total - http_bad) * 100.0 / http_total, 3) if http_total else None
    target = 99.5
    def burn(success):
        if success is None:
            return None
        return round((100.0 - success) / (100.0 - target), 2)
    return {
        'window_hours': 24,
        'samples': total,
        'trends': trends,
        'slo': {
            'target_pct': target,
            'health_success_pct': health,
            'health_burn_rate': burn(health),
            'http_success_pct': http_ok,
            'http_burn_rate': burn(http_ok),
            'http_samples': http_total,
        },
    }


def admin_info(now):
    return {
        'ts': now.isoformat(timespec='seconds'),
        'ts_msk': now.astimezone(MSK).strftime('%Y-%m-%d %H:%M:%S MSK'),
        'host': host_admin_info(now),
        'patches': apt_admin_info(now),
        'firewall': {
            'ufw': ufw_admin_info(),
            'fail2ban': fail2ban_admin_info(),
            'auditd': audit_admin_info(),
            'learning': firewall_learning_info(now),
        },
        'certificates': certs_admin_info(now),
        'access': access_admin_info(now),
        'trends_slo': trends_slo_info(now),
        'automation': automation_admin_info(),
    }


def main():
    now = datetime.now(timezone.utc)
    prev = load_state()
    m = meminfo()
    total = m.get('MemTotal', 0)
    avail = m.get('MemAvailable', 0)
    sw_total = m.get('SwapTotal', 0)
    sw_used = sw_total - m.get('SwapFree', 0)
    devs = swap_devices()
    psi_cpu = parse_kv_pressure('cpu')
    psi_mem = parse_kv_pressure('memory')
    psi_io = parse_kv_pressure('io')
    ct = cpu_times()
    steal_pct = None
    if ct and isinstance(prev.get('cpu'), dict):
        dt = ct['total'] - int(prev['cpu'].get('total', 0))
        ds = ct['steal'] - int(prev['cpu'].get('steal', 0))
        if dt > 0:
            steal_pct = round(ds * 100.0 / dt, 2)
    steal_hist = list(prev.get('steal_hist') or [])
    if steal_pct is not None:
        steal_hist = (steal_hist + [steal_pct])[-5:]
    steal_avg5 = round(sum(steal_hist) / len(steal_hist), 2) if len(steal_hist) >= 5 else None
    pswpin = vmstat_key('pswpin')
    pswpout = vmstat_key('pswpout')
    elapsed = 0.0
    if prev.get('ts'):
        try:
            elapsed = max(1.0, now.timestamp() - float(prev['ts']))
        except Exception:
            elapsed = 0.0
    swap_in_ps = swap_out_ps = None
    if pswpin is not None and isinstance(prev.get('pswpin'), int) and elapsed > 0:
        swap_in_ps = round(max(0, pswpin - prev['pswpin']) / elapsed, 2)
    if pswpout is not None and isinstance(prev.get('pswpout'), int) and elapsed > 0:
        swap_out_ps = round(max(0, pswpout - prev['pswpout']) / elapsed, 2)
    try:
        du = shutil.disk_usage('/')
        disk = {'total': du.total, 'used': du.total - du.free, 'free': du.free,
                'used_pct': round((du.total - du.free) * 100.0 / du.total, 1)}
    except Exception as e:
        add_error('disk: ' + str(e)[:100])
        disk = {}
    rc, qout, qerr = run(['tc', 'qdisc', 'show', 'dev', IFACE], timeout=6)
    qdisc = qout.splitlines()[0].split()[1] if qout else 'unknown'
    net = {
        'qdisc': qdisc, 'bbr': read_text('/proc/sys/net/ipv4/tcp_congestion_control', 'unknown'),
        'default_qdisc': read_text('/proc/sys/net/core/default_qdisc', 'unknown'),
        'tcp_estab': None,
    }
    try:
        with open('/proc/net/tcp', encoding='utf-8') as f:
            net['tcp_estab'] = sum(1 for l in f if l.split()[3:4] == ['01']) if False else None
    except Exception:
        pass
    load = read_text('/proc/loadavg', '0 0 0').split()[:3]
    cont = containers_info()
    zswap = zswap_info()
    timers = systemd_info()
    admin = admin_info(now)
    services = {'agents_http': http_code('https://agents.offlinenet.io/'),
                'plane_http': http_code('https://plane.offlinenet.io/')}
    backup = {'last_rc': read_text('/var/lib/stratum/backup-last-rc', None)}
    offsite_raw = read_text('/var/lib/stratum/offsite-last', '')
    try:
        offsite = json.loads(offsite_raw) if offsite_raw else None
    except Exception:
        offsite = None
    backup['offsite'] = offsite
    backup['offsite_age_h'] = None
    if isinstance(offsite, dict) and offsite.get('at'):
        try:
            t = datetime.fromisoformat(offsite['at'].replace('Z', '+00:00'))
            backup['offsite_age_h'] = round((now - t).total_seconds() / 3600.0, 1)
        except Exception:
            pass

    alerts = []
    def alert(code, sev, msg):
        alerts.append({'code': code, 'severity': sev, 'message': msg})

    cpu300 = (psi_cpu.get('some') or {}).get('avg300', 0)
    mem60 = (psi_mem.get('some') or {}).get('avg60', 0)
    io60 = (psi_io.get('some') or {}).get('avg60', 0)
    if cpu300 > 25:
        alert('psi_cpu', 'warning', 'CPU PSI some avg300 %.1f%% > 25%%' % cpu300)
    if mem60 > 5:
        alert('psi_mem', 'critical', 'MEM PSI some avg60 %.1f%% > 5%%' % mem60)
    if io60 > 20:
        alert('psi_io', 'warning', 'IO PSI some avg60 %.1f%% > 20%%' % io60)
    if steal_avg5 is not None and steal_avg5 > 5:
        alert('steal', 'warning', 'CPU steal avg5 %.1f%% > 5%% (устойчивый, шумный сосед/хост)' % steal_avg5)
    if sw_total > 0 and sw_used > 6 * GiB:
        alert('swap_high', 'warning', 'swap used %.2f GiB > 6 GiB' % (sw_used / GiB))
    if total and avail < 1 * GiB:
        alert('mem_low', 'critical', 'MemAvailable %.2f GiB < 1 GiB' % (avail / GiB))
    if (zswap.get('params') or {}).get('enabled') != 'Y':
        alert('zswap_off', 'warning', 'zswap не включён')
    if qdisc != 'fq':
        alert('qdisc', 'warning', 'qdisc на %s = %s (ожидается fq)' % (IFACE, qdisc))
    if net['bbr'] != 'bbr':
        alert('bbr', 'warning', 'tcp_congestion_control = %s' % net['bbr'])
    if cont['unhealthy'] > 0:
        alert('unhealthy', 'critical', 'unhealthy контейнеров: %d' % cont['unhealthy'])
    if cont['restarting'] > 0:
        alert('restarting', 'critical', 'restarting контейнеров: %d' % cont['restarting'])
    if cont['oom_killed'] > 0:
        alert('oom', 'warning', 'OOMKilled контейнеров: %d' % cont['oom_killed'])
    if disk.get('used_pct', 0) > 85:
        alert('disk', 'warning', 'диск / занят %.1f%%' % disk['used_pct'])
    if backup['last_rc'] not in (None, '', '0'):
        alert('backup_rc', 'warning', 'backup-last-rc = %s' % backup['last_rc'])
    if backup['offsite_age_h'] is not None and backup['offsite_age_h'] > 36:
        alert('offsite_age', 'warning', 'offsite-бэкап старше 36 ч (%.1f ч)' % backup['offsite_age_h'])
    for unit, st in timers.items():
        if unit.endswith('.timer') and st != 'active':
            alert('timer_' + unit.split('stratum-')[1].split('.')[0], 'warning', 'таймер %s: %s' % (unit, st))
    fw = admin['firewall']
    if fw['ufw']['status'] != 'active':
        alert('ufw_off', 'warning', 'ufw: %s' % fw['ufw']['status'])
    if fw['fail2ban']['active'] != 'active':
        alert('fail2ban_off', 'warning', 'fail2ban: %s' % fw['fail2ban']['active'])
    if fw['auditd']['active'] != 'active':
        alert('auditd_off', 'warning', 'auditd: %s' % fw['auditd']['active'])
    if admin['patches']['unattended_upgrades']['active'] != 'active':
        alert('unattended_off', 'warning', 'unattended-upgrades: %s' % admin['patches']['unattended_upgrades']['active'])
    if admin['patches']['reboot_required']:
        alert('reboot_required', 'warning', 'требуется перезагрузка хоста')
    for c in admin.get('certificates', {}).get('certs', []):
        if not c.get('ok'):
            alert('cert_check_failed', 'warning', 'сертификат %s: проверка не удалась' % c.get('domain'))
        elif c.get('days_left') is not None and c['days_left'] < 14:
            alert('cert_expiring', 'warning', 'сертификат %s истекает через %.1f дн.' % (c.get('domain'), c['days_left']))
    bad_access = [c['name'] for c in admin.get('access', {}).get('checks', []) if not c.get('ok')]
    if bad_access:
        alert('admin_access_down', 'warning', 'проверка доступа не прошла: ' + ', '.join(bad_access))
    fl = admin.get('firewall', {}).get('learning', {})
    if fl.get('new_public_ports'):
        alert('fw_new_public_port', 'warning', 'новые внешние порты: ' + ', '.join(str(x) for x in fl['new_public_ports']))
    if fl.get('missing_rule_ports'):
        alert('fw_port_without_rule', 'warning', 'порт(ы) слушают снаружи без ALLOW: ' + ', '.join(str(x) for x in fl['missing_rule_ports']))

    admin_doc = dict(admin)
    admin_doc['alerts'] = [a for a in alerts if a['code'] in ('ufw_off', 'fail2ban_off', 'auditd_off', 'unattended_off', 'reboot_required', 'cert_expiring', 'cert_check_failed', 'fw_new_public_port', 'fw_port_without_rule', 'admin_access_down')]
    doc = {
        'ts': now.isoformat(timespec='seconds'),
        'ts_msk': now.astimezone(MSK).strftime('%Y-%m-%d %H:%M:%S MSK'),
        'host': {
            'loadavg': load, 'mem_total': total, 'mem_available': avail,
            'mem_used_pct': round((total - avail) * 100.0 / total, 1) if total else None,
            'cpus': os.cpu_count(), 'kernel': os.uname().release,
        },
        'swap': {
            'total': sw_total, 'used': sw_used,
            'used_pct': round(sw_used * 100.0 / sw_total, 1) if sw_total else None,
            'devices': devs, 'psi_some': psi_mem.get('some') or {},
            'pswpin': pswpin, 'pswpout': pswpout,
            'swap_in_pages_per_s': swap_in_ps, 'swap_out_pages_per_s': swap_out_ps,
            'zswap': zswap,
        },
        'psi': {'cpu': psi_cpu, 'memory': psi_mem, 'io': psi_io},
        'steal_pct': steal_pct,
        'steal_avg5': steal_avg5,
        'disk': disk,
        'net': net,
        'containers': cont,
        'services': services,
        'systemd': timers,
        'backup': backup,
        'alerts': alerts,
        'errors': ERRORS,
    }
    try:
        os.makedirs(STATE_DIR, exist_ok=True)
        tmp = STATUS_FILE + '.tmp'
        with open(tmp, 'w', encoding='utf-8') as f:
            json.dump(doc, f, ensure_ascii=False, indent=1)
        os.replace(tmp, STATUS_FILE)
        try:
            with open(HISTORY_FILE, 'a', encoding='utf-8') as f:
                f.write(json.dumps({
                    'ts': doc['ts'], 'mem_avail': avail, 'swap_used': sw_used,
                    'psi_cpu300': cpu300, 'psi_mem60': mem60, 'psi_io60': io60,
                    'steal': steal_pct, 'running': cont['running'],
                    'restarting': cont['restarting'], 'unhealthy': cont['unhealthy'],
                    'alerts': len(alerts), 'top_mem': cont['top_mem'][:3],
                    'services': services,
                }, ensure_ascii=False) + '\n')
            if os.path.getsize(HISTORY_FILE) > 2 * 1024 * 1024:
                with open(HISTORY_FILE, encoding='utf-8') as f:
                    lines = f.readlines()[-5000:]
                tmp_h = HISTORY_FILE + '.tmp'
                with open(tmp_h, 'w', encoding='utf-8') as f:
                    f.writelines(lines)
                os.replace(tmp_h, HISTORY_FILE)
        except Exception as e:
            add_error('history: ' + str(e)[:100])
        os.makedirs(PORTAL_DIR, exist_ok=True)
        ptmp = PORTAL_STATUS + '.tmp'
        with open(ptmp, 'w', encoding='utf-8') as f:
            json.dump(doc, f, ensure_ascii=False)
        os.chmod(ptmp, 0o644)
        os.replace(ptmp, PORTAL_STATUS)
        admin_doc['errors'] = ERRORS
        try:
            write_json_atomic(ADMIN_STATE_FILE, admin_doc, 0o600)
            os.makedirs(ADMIN_PORTAL_DIR, exist_ok=True)
            os.chmod(ADMIN_PORTAL_DIR, 0o755)
            write_json_atomic(ADMIN_PORTAL_STATUS, admin_doc, 0o644)
            write_json_atomic(ADMIN_WORKSPACE_STATUS, admin_doc, 0o644)
        except Exception as e:
            add_error('admin status write: ' + str(e)[:120])
        try:
            os.makedirs(WORKSPACE_DIR, exist_ok=True)
            os.chmod(WORKSPACE_DIR, 0o755)
            wtmp = WORKSPACE_STATUS + '.tmp'
            with open(wtmp, 'w', encoding='utf-8') as f:
                json.dump(doc, f, ensure_ascii=False)
            os.chmod(wtmp, 0o644)
            os.replace(wtmp, WORKSPACE_STATUS)
        except Exception as e:
            add_error('workspace status write: ' + str(e)[:120])
    except Exception as e:
        add_error('status write: ' + str(e)[:120])
    save_state({
        'ts': now.timestamp(), 'cpu': ct, 'pswpin': pswpin, 'pswpout': pswpout,
        'steal_hist': steal_hist,
    })


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:  # всегда выходим 0, чтобы таймер не «падал» молча
        add_error('fatal: ' + str(exc)[:200])
        print('dispatcher-collect error:', str(exc)[:200])
    raise SystemExit(0)
