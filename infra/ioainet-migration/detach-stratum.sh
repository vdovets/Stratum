#!/usr/bin/env bash
# Отвязать ioainet от stratum: снять live-mount в dsh, удалить регистрацию
# workspace (без удаления сессий/файлов), остановить и замаскировать хостовые
# sshfs/peer-юниты. Запускать на хосте stratum от root.
# Режимы: --check | --apply
set -uo pipefail

MODE="${1:---check}"
STAMP="${STAMP:-$(date -u +%Y%m%dT%H%M%SZ)}"
BACKUP="/opt/stacks/dsh/home/backups/${STAMP}-ioainet-detach"
UNIT_VOLUME="/etc/systemd/system/ioainet-volume.service"
UNIT_PEER="/etc/systemd/system/ioainet-peer-check.service"
UNIT_PEER_TIMER="/etc/systemd/system/ioainet-peer-check.timer"

if [ "$MODE" = "--check" ]; then
  echo "dsh_ioainet_readme=$(docker exec dsh test -r /root/ioainet_io/README.md >/dev/null 2>&1 && echo yes || echo no)"
  echo "host_ioainet_mounted=$(findmnt -rn -T /srv/ioainet_volume 2>/dev/null | grep -c 'fuse.sshfs' || true)"
  echo "volume_unit=$(systemctl is-enabled ioainet-volume.service 2>&1 || true)"
  echo "peer_timer=$(systemctl is-enabled ioainet-peer-check.timer 2>&1 || true)"
  docker exec dsh node -e 'const fs=require("fs");const p="/root/.dsh/storages/workspace.json";try{const j=JSON.parse(fs.readFileSync(p,"utf8"));console.log("workspaces="+Object.values(j.tables.workspaces).map(w=>w.path).join(","))}catch(e){console.log("workspaces_error="+e.message)}'
  exit 0
fi

if [ "$MODE" != "--apply" ]; then echo "usage: $0 [--check|--apply]"; exit 2; fi
if [ "$(id -u)" != "0" ]; then echo "run as root"; exit 1; fi

mkdir -p "$BACKUP"
cp -a /opt/stacks/dsh/home/storages/workspace.json "$BACKUP/workspace.json"
cp -a "$UNIT_VOLUME" "$BACKUP/" 2>/dev/null || true
cp -a "$UNIT_PEER" "$BACKUP/" 2>/dev/null || true
cp -a "$UNIT_PEER_TIMER" "$BACKUP/" 2>/dev/null || true
cp -a /usr/local/sbin/ioainet-dsh-remount.sh "$BACKUP/" 2>/dev/null || true
docker cp portainer:/data/compose/4/docker-compose.yml "$BACKUP/dsh-portainer-compose.yml" >/dev/null 2>&1 || true
echo "backup=$BACKUP"

# 1. Live-umount только для DSH (контейнер остаётся жив, текущая сессия не рвётся).
PID="$(docker inspect -f '{{.State.Pid}}' dsh 2>/dev/null || true)"
if [ -n "$PID" ] && [ -e "/proc/$PID/ns/mnt" ]; then
  python3 - "$PID" <<'PY'
import ctypes, os, sys
pid = sys.argv[1]
libc = ctypes.CDLL("libc.so.6", use_errno=True)
libc.umount2.argtypes = [ctypes.c_char_p, ctypes.c_int]
mnt = os.open(f"/proc/{pid}/ns/mnt", os.O_RDONLY)
if libc.setns(mnt, 0x00020000) != 0:
    e = ctypes.get_errno(); raise SystemExit(f"setns: {e} {os.strerror(e)}")
r = libc.umount2(b"/proc/1/root/root/ioainet_io", 2)
if r != 0:
    e = ctypes.get_errno()
    if e not in (2, 22):
        print(f"umount2: {e} {os.strerror(e)}")
print("dsh-mount-detached" if r == 0 else "dsh-mount-absent")
PY
fi

# 2. Удалить только регистрацию workspace; сессии и каталог не удаляются.
docker exec -i dsh node - <<'NODE'
const fs = require('fs');
(async () => {
  const p = '/root/.dsh/storages/workspace.json';
  let entry;
  try {
    const j = JSON.parse(fs.readFileSync(p, 'utf8'));
    entry = Object.entries(j.tables.workspaces).find(([, w]) => w.path === '/root/ioainet_io');
  } catch (e) { console.log('registry-read-error', e.message); process.exit(2); }
  if (!entry) { console.log('workspace-already-removed'); return; }
  const [id] = entry;
  const u = new URL(fs.readFileSync('/root/.dsh/web-token', 'utf8').trim());
  const r = await fetch(u.href, { redirect: 'manual', headers: { accept: 'text/plain' }, signal: AbortSignal.timeout(10000) });
  if (r.status !== 303) throw new Error('launch HTTP ' + r.status);
  const ck = (r.headers.get('set-cookie') || '').split(';')[0];
  const res = await fetch(u.origin + '/api/workspace/delete', {
    method: 'POST', headers: { cookie: ck, 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'client-request', rpcId: 'detach-' + id, method: 'workspace/delete', payload: { args: { request: { workspaceId: id } } } }),
    signal: AbortSignal.timeout(15000),
  });
  const text = await res.text();
  let ok = false;
  try { ok = res.ok && JSON.parse(text)?.result?.ok === true; } catch {}
  console.log('workspace-delete', res.status, ok ? 'ok' : 'failed', id);
  if (!ok) process.exit(1);
})().catch(e => { console.log('workspace-delete-error', e.message); process.exit(1); });
NODE
WS_RC=$?
if [ "$WS_RC" != 0 ]; then echo "warning: workspace delete rc=$WS_RC (продолжаю mount/systemd)"; fi

# 3. Хостовые ioainet-юниты: остановить, запретить автозапуск, замаскировать.
systemctl disable --now ioainet-peer-check.timer ioainet-peer-check.service >/dev/null 2>&1 || true
systemctl disable --now ioainet-volume.service >/dev/null 2>&1 || true
# Если fuse остался занят/залип, лениво отмонтировать.
if findmnt -rn -T /srv/ioainet_volume 2>/dev/null | grep -q 'fuse.sshfs'; then
  fusermount3 -uz /srv/ioainet_volume >/dev/null 2>&1 || umount -l /srv/ioainet_volume >/dev/null 2>&1 || true
fi
systemctl reset-failed ioainet-volume.service ioainet-peer-check.service ioainet-peer-check.timer >/dev/null 2>&1 || true
# mask не может заменить существующий unit-файл; после disable и backup удаляем
# активные юниты и remount-hook, чтобы ioainet не поднялся снова.
rm -f "$UNIT_VOLUME" "$UNIT_PEER" "$UNIT_PEER_TIMER" /usr/local/sbin/ioainet-dsh-remount.sh
systemctl daemon-reload >/dev/null 2>&1 || true

# 4. Проверки: DSH не видит ioainet, workspace остались только 2.
echo "--- verify ---"
echo "dsh_ioainet_readme=$(docker exec dsh test -r /root/ioainet_io/README.md >/dev/null 2>&1 && echo yes || echo no)"
echo "host_ioainet_mounted=$(findmnt -rn -T /srv/ioainet_volume 2>/dev/null | grep -c 'fuse.sshfs' || true)"
echo "volume_unit=$(systemctl is-enabled ioainet-volume.service 2>&1 || true)"
echo "peer_timer=$(systemctl is-enabled ioainet-peer-check.timer 2>&1 || true)"
docker exec dsh node -e 'const fs=require("fs");const j=JSON.parse(fs.readFileSync("/root/.dsh/storages/workspace.json","utf8"));console.log("workspaces="+Object.values(j.tables.workspaces).map(w=>w.path).join(","))'
docker exec dsh test -d /workspace && echo "dsh_workspace=ok" || echo "dsh_workspace=missing"
docker exec code test -d /workspace && echo "code_workspace=ok" || echo "code_workspace=missing"
echo "backup=$BACKUP"
