#!/usr/bin/env bash
# Переподключает свежий /srv/ioainet_volume в mount-namespace контейнера dsh.
# Нужен после перезапуска ioainet-volume.service: старый bind в dsh остаётся
# на умершем FUSE-соединении и даёт ENOTCONN, хотя хост-том уже здоров.
# Запуск: ioainet-dsh-remount.sh [--check|--apply]
set -uo pipefail

MODE="${1:---check}"
CONTAINER="${DSH_CONTAINER:-dsh}"
SRC="${IOAINET_VOLUME:-/srv/ioainet_volume}"
DOCKER="${DOCKER:-docker}"

PID="$("$DOCKER" inspect -f '{{.State.Pid}}' "$CONTAINER" 2>/dev/null || true)"
if [ -z "$PID" ] || [ ! -e "/proc/$PID/ns/mnt" ]; then
  echo "dsh-not-running"
  exit 0
fi
if ! test -r "$SRC/README.md"; then
  echo "host-volume-not-readable"
  exit 1
fi
if "$DOCKER" exec "$CONTAINER" test -r /root/ioainet_io/README.md >/dev/null 2>&1; then
  echo "dsh-ioainet-readable"
  exit 0
fi
if [ "$MODE" = "--check" ]; then
  echo "dsh-ioainet-stale"
  exit 0
fi

# open_tree/OPEN_TREE_CLONE -> setns(mnt) -> umount2(stale) -> move_mount.
# Python3 есть на хосте; в контейнере он не нужен.
exec python3 - "$PID" "$SRC" <<'PY'
import ctypes
import os
import sys

pid, src = sys.argv[1], sys.argv[2]
libc = ctypes.CDLL("libc.so.6", use_errno=True)
libc.mount.argtypes = [ctypes.c_char_p, ctypes.c_char_p, ctypes.c_char_p, ctypes.c_ulong, ctypes.c_void_p]
libc.umount2.argtypes = [ctypes.c_char_p, ctypes.c_int]

AT_FDCWD = -100
OPEN_TREE_CLONE = 1
OPEN_TREE_CLOEXEC = 0x80000
CLONE_NEWNS = 0x00020000
MNT_DETACH = 2
MOVE_MOUNT_F_EMPTY_PATH = 4
SYS_open_tree = 428
SYS_move_mount = 429

def fail(message):
    err = ctypes.get_errno()
    print(f"{message}: errno={err} {os.strerror(err)}")
    sys.exit(1)

ctypes.set_errno(0)
tree = libc.syscall(SYS_open_tree, AT_FDCWD, src.encode(), OPEN_TREE_CLONE | OPEN_TREE_CLOEXEC)
if tree < 0:
    fail("open_tree failed")
mnt = os.open(f"/proc/{pid}/ns/mnt", os.O_RDONLY)
if libc.setns(mnt, CLONE_NEWNS) != 0:
    fail("setns failed")

# path through PID 1 of the container; /proc/self не подходит, т.к. процесс
# остаётся в PID-namespace хоста, а /proc в контейнере — свой.
target = b"/proc/1/root/root/ioainet_io"
ctypes.set_errno(0)
if libc.umount2(target, MNT_DETACH) != 0:
    err = ctypes.get_errno()
    if err not in (2, 22):  # ENOENT/EINVAL: уже нет монтирования
        ctypes.set_errno(err)
        fail("umount2 stale failed")

if not os.path.isdir(target.decode()):
    fail("container target directory is missing")

ctypes.set_errno(0)
if libc.syscall(SYS_move_mount, tree, b"", AT_FDCWD, target, MOVE_MOUNT_F_EMPTY_PATH) != 0:
    fail("move_mount failed")
if not os.path.exists("/proc/1/root/root/ioainet_io/README.md"):
    fail("remounted volume has no README.md")
print("remounted-dsh-ioainet")
PY
