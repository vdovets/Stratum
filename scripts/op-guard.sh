#!/usr/bin/env bash
# op-guard.sh — защищённая админ-операция: бэкап → выполнение → проверка → откат.
# Использование: scripts/op-guard.sh --name <имя> --backup '<cmd>' --run '<cmd>' --verify '<cmd>' --rollback '<cmd>' [--journal <файл>]
set -u
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NAME=""; BACKUP=""; RUN=""; VERIFY=""; ROLLBACK=""; JOURNAL="$ROOT/var/ops-journal.log"
usage() {
  cat <<'USAGE'
op-guard.sh — бэкап → выполнение → проверка → откат.
  --name <имя>       имя операции для журнала
  --backup '<cmd>'   обязательный бэкап; ошибка = операция не начинается
  --run '<cmd>'      выполнение операции
  --verify '<cmd>'   проверка результата; ошибка = откат
  --rollback '<cmd>' откат при ошибке run/verify
  --journal <файл>   журнал (по умолчанию var/ops-journal.log)
Коды: 0 ok; 2 бэкап; 3 run+откат; 4 run+откат не удался; 5 verify+откат; 6 verify+откат не удался.
USAGE
}
while [ $# -gt 0 ]; do
  case "$1" in
    --name) NAME="${2:-}"; shift 2;;
    --backup) BACKUP="${2:-}"; shift 2;;
    --run) RUN="${2:-}"; shift 2;;
    --verify) VERIFY="${2:-}"; shift 2;;
    --rollback) ROLLBACK="${2:-}"; shift 2;;
    --journal) JOURNAL="${2:-}"; shift 2;;
    -h|--help) usage; exit 0;;
    *) echo "op-guard: неизвестный аргумент: $1" >&2; usage >&2; exit 1;;
  esac
done
if [ -z "$NAME" ] || [ -z "$BACKUP" ] || [ -z "$RUN" ] || [ -z "$VERIFY" ] || [ -z "$ROLLBACK" ]; then
  echo "op-guard: нужны --name, --backup, --run, --verify, --rollback" >&2; usage >&2; exit 1
fi
mkdir -p "$(dirname "$JOURNAL")"
record() { printf '%s\t%s\t%s\n' "$(date -Iseconds)" "$1" "$NAME" >> "$JOURNAL"; }
step() { echo "== $1"; bash -c "$2"; }
echo "== op-guard: $NAME"
if ! step backup "$BACKUP"; then record "fail-backup"; echo "op-guard: бэкап не удался — операция не начата" >&2; exit 2; fi
if ! step run "$RUN"; then
  echo "op-guard: выполнение не удалось — откат" >&2
  if step rollback "$ROLLBACK"; then record "fail-run-rollback-ok"; exit 3; else record "fail-run-rollback-fail"; exit 4; fi
fi
if ! step verify "$VERIFY"; then
  echo "op-guard: проверка не прошла — откат" >&2
  if step rollback "$ROLLBACK"; then record "fail-verify-rollback-ok"; exit 5; else record "fail-verify-rollback-fail"; exit 6; fi
fi
record ok
echo "op-guard: $NAME — ok"
exit 0
