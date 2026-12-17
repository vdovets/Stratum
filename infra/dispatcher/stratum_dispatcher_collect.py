#!/usr/bin/env python3
"""Stratum dispatcher collector (0 AI): host/swap/containers/PSI -> JSON + history.

Запускается systemd-таймером stratum-dispatcher-collect.timer раз в 60 с.
Пишет только метрики/имена/счётчики (без env, логов и секретов):
  /var/lib/stratum/dispatcher/status.json
  /var/lib/stratum/dispatcher/history.ndjson (последние ~5000 строк)
  /opt/stacks/portal/html/dispatcher/status.json (для live-страницы портала)
Пороги алертов — из второго мнения Perplexity (раунд 2, 17.12.2026).
"""
import json
import os
import shutil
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
