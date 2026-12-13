#!/bin/sh
# Тест сторожа дрейфа: сравнение копий и напоминание о --verify.
#
#   sh infra/backup/test_check_installed.sh
#
# Сеть и Kuma не нужны: KUMA_PUSH_FILE указывает на отсутствующий файл, поэтому
# push молчит. ROOT и BIN — временные каталоги, настоящие /usr/local/bin
# и /srv/stratum/volume не трогаются.
set -u

HERE=$(cd "$(dirname "$0")" && pwd)
SCRIPT="$HERE/check-installed.sh"
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

pass=0
fail=0
check() {
  if [ "$2" -eq "$3" ]; then
    echo "  ok   $1"
    pass=$((pass + 1))
  else
    echo "  FAIL $1 (код $2, ждали $3)"
    fail=$((fail + 1))
  fi
}

mkroot() {
  rm -rf "$WORK/root" "$WORK/bin"
  mkdir -p "$WORK/root/infra/backup" "$WORK/bin"
  for f in stratum-offsite.py backup-freshness.sh stratum-backup.sh check-installed.sh; do
    printf 'echo %s\n' "$f" > "$WORK/root/infra/backup/$f"
    cp "$WORK/root/infra/backup/$f" "$WORK/bin/$f"
  done
}

last=0
run() {
  ROOT="$WORK/root" BIN="$WORK/bin" KUMA_PUSH_FILE="$WORK/no-push" \
    OFFSITE_VERIFY_STATE="$WORK/verify" VERIFY_DAYS=120 \
    sh "$SCRIPT" >"$WORK/out" 2>&1
  last=$?
}

now=$(date -u +%Y-%m-%dT%H:%M:%SZ)
mkroot
printf '{"at": "%s"}' "$now" > "$WORK/verify"
run
check 'копии совпали, проверка свежая — код 0' "$last" 0

mkroot
printf 'другой\n' >> "$WORK/bin/stratum-backup.sh"
printf '{"at": "%s"}' "$now" > "$WORK/verify"
run
check 'дрейф установленного — код 1' "$last" 1
grep -q 'дрейф' "$WORK/out" && check 'дрейф назван в выводе' 0 0 || check 'дрейф назван в выводе' 1 0

mkroot
printf '{"at": "2026-01-01T00:00:00Z"}' > "$WORK/verify"
run
check 'просроченная проверка — код 1' "$last" 1

mkroot
rm -f "$WORK/verify"
run
check 'нет отметки --verify — код 1' "$last" 1

mkroot
printf 'мусор' > "$WORK/verify"
printf 'другой\n' >> "$WORK/bin/backup-freshness.sh"
run
check 'битая отметка не мешает увидеть дрейф' "$last" 1

echo "check-installed: pass $pass, fail $fail"
[ "$fail" -eq 0 ] || exit 1
