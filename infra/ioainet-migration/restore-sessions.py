#!/usr/bin/env python3
"""Restore archived ioainet sessions from the ungrouped-cleanup backup and attach them to the DSH archive workspace.

Run on the stratum host as root (use stratum-ssh.sh wrapper from DSH). DSH reads
workspace.json at startup, so run the script while DSH is stopped or restart DSH
once afterwards. Backs up the current ioainet sessions dir and workspace.json
before writing. Only extraction under sessions/--root-ioainet_io-- is touched;
other sessions are left alone. --apply is required to write.
"""
import argparse, datetime, json, os, shutil, tarfile, tempfile
from pathlib import Path

DSH_HOME = Path('/opt/stacks/dsh/home')
BACKUP = Path('/srv/stratum/volume/inbox/backups/20261227T193111Z-dsh-sessions-ungrouped')

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--apply', action='store_true')
    ap.add_argument('--dsh-home', default=str(DSH_HOME))
    ap.add_argument('--backup', default=str(BACKUP))
    ap.add_argument('--workspace-path', default='/root/ioainet_io')
    a = ap.parse_args()
    home = Path(a.dsh_home); backup = Path(a.backup)
    sessions_io = home / 'sessions' / '--root-ioainet_io--'
    ws_file = home / 'storages' / 'workspace.json'
    tar_file = backup / 'sessions.tar.gz'
    if not (tar_file.is_file() and ws_file.is_file() and sessions_io.is_dir()):
        raise SystemExit('backup or DSH paths missing')
    print('before: ioainet session dirs =', len([p for p in sessions_io.iterdir() if p.is_dir()]))
    if not a.apply:
        print('dry-run; pass --apply to restore and patch workspace.json (DSH restart needed afterwards)')
        return
    stamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    bdir = home / 'backups' / f'{stamp}-ioainet-sessions-restore'
    bdir.mkdir(parents=True, exist_ok=False)
    shutil.copy2(ws_file, bdir / 'workspace.json')
    shutil.copytree(sessions_io, bdir / 'sessions-ioainet')
    # Extract only the ioainet directory from the backup tar (never the other 76 sessions).
    prefix = './--root-ioainet_io--/'
    with tarfile.open(tar_file, 'r:gz') as tf:
        members = [m for m in tf.getmembers() if m.name == './--root-ioainet_io--' or m.name.startswith(prefix)]
        with tempfile.TemporaryDirectory(dir=str(sessions_io.parent)) as td:
            tf.extractall(td, members=members, filter='data')
            src = Path(td) / '--root-ioainet_io--'
            for item in src.iterdir():
                dst = sessions_io / item.name
                if dst.exists():
                    continue
                if item.is_dir():
                    shutil.copytree(item, dst, copy_function=shutil.copy2)
                else:
                    shutil.copy2(item, dst)
    ids = sorted((p.name for p in sessions_io.iterdir() if p.is_dir()), key=lambda n: (sessions_io / n).stat().st_mtime, reverse=True)
    if not ids:
        raise SystemExit('no ioainet session dirs after restore')
    j = json.loads(ws_file.read_text())
    key = None; rec = None
    for k, v in j['tables']['workspaces'].items():
        if v.get('path') == a.workspace_path:
            key, rec = k, v; break
    if rec is None:
        raise SystemExit('workspace record not found for ' + a.workspace_path)
    now = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')
    old = set(rec.get('sessionIds', []))
    rec['sessionIds'] = ids          # ordered newest first, exact workspace account
    rec['updatedAt'] = now
    arch = j['global'].setdefault('archivedSessionIds', [])
    add = [i for i in ids if i not in arch]
    if add:
        arch.extend(add)
    tmp = ws_file.with_suffix('.json.tmp')
    tmp.write_text(json.dumps(j, ensure_ascii=False, indent=2) + '\n')
    os.replace(tmp, ws_file)
    print('backup:', bdir)
    print('restored ioainet sessions:', len(ids))
    print('newly attached:', len(set(ids) - old), 'newly archived:', len(add))
    print('workspace key:', key)
    print('NOTE: DSH must be restarted once to load restored sessions and the updated workspace account.')

if __name__ == '__main__':
    main()
