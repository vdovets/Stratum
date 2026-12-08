#!/usr/bin/env bash
# Ротация токенов stratum-mcp по расписанию: скрипт + systemd-таймер на хосте.
#
# Что ставит (при --apply):
#   /usr/local/sbin/stratum-token-rotation                 (root:root 755)
#   /etc/systemd/system/stratum-token-rotation.service
#   /etc/systemd/system/stratum-token-rotation.timer       (ежедневно 04:20 CET)
#   /opt/stacks/stratum-mcp/secrets/rotation.json          (интервал 90 дней, даты последней ротации)
#   /etc/stratum/kuma-rotation-push                        (600 root:root, push-URL монитора Kuma;
#                                                           файла нет — шаг пропускается)
#
# Использование:
#   scripts/install-stratum-token-rotation.sh           # только проверки и план
#   scripts/install-stratum-token-rotation.sh --apply   # поставить/обновить: скрипт, юниты,
#                                                     # push-URL; идемпотентно
#   scripts/install-stratum-token-rotation.sh --remove  # выключить и убрать (таймер + скрипт)
#   --keep-secret — не удалять /tmp/dsh-secrets/kuma-rotation-push после установки
#   --force-old-code — поставить таймер, даже если мост ещё не 0.2.0 (опасно: старый код
#                      не читает окно ротации и отключит клиента при первом рестарте)
#
# Плейнтекстов токенов здесь нет: скрипт ротации сам пишет их в secrets/ на хосте.
#
# Про `docker run`: AGENTS.md запрещает поднимать сервисы командой. Здесь это не сервис,
# а одноразовый CLI (--rm, --network none) в образе стека — на хосте нет node. Исключение
# названо явно и в infra/stratum-mcp/rotate/README.md.
# «--apply» и «--remove» меняют сервер — только после «да» владельца (AGENTS.md).
# Порядок, ротация вручную и откат — infra/stratum-mcp/rotate/README.md.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
GIT_COMMON="$(git -C "$ROOT" rev-parse --path-format=absolute --git-common-dir)"
MAIN_ROOT="$(dirname "$GIT_COMMON")"
KEY="${KEY:-$MAIN_ROOT/ops/ssh/id_ed25519_stratum}"
KNOWN="${KNOWN:-$MAIN_ROOT/ops/ssh/known_hosts}"
HOST="${HOST:-agent@82.23.177.216}"
PORT="${PORT:-2222}"
SRC="$ROOT/infra/stratum-mcp/rotate"
SECRETS="/opt/stacks/stratum-mcp/secrets"
INTERVAL_DAYS="${INTERVAL_DAYS:-90}"
# Push-URL монитора Kuma «Ротация токенов stratum». Его кладёт scripts/kuma-monitor.mjs
# в файл 600; на хост уходит по stdin и остаётся только там — значение не печатается.
SECRET_FILE="${SECRET_FILE:-/tmp/dsh-secrets/kuma-rotation-push}"
SECRET_REMOTE="/etc/stratum/kuma-rotation-push"
CLIENTS="${CLIENTS:-perplexity dsh}"

MODE=plan
FORCE_OLD=0
KEEP_SECRET=0
for arg in "$@"; do
  case "$arg" in
    --apply) MODE=apply ;;
    --force-old-code) FORCE_OLD=1 ;;
    --remove) MODE=remove ;;
    --keep-secret) KEEP_SECRET=1 ;;
    *) echo "неизвестный аргумент: $arg" >&2; exit 2 ;;
  esac
done

for f in rotate-tokens.sh stratum-token-rotation.service stratum-token-rotation.timer; do
  [ -f "$SRC/$f" ] || { echo "нет $SRC/$f" >&2; exit 1; }
done

ssh_run() {
  ssh -p "$PORT" -i "$KEY" -o UserKnownHostsFile="$KNOWN" -o BatchMode=yes "$HOST" "$@"
}

echo "== текущее состояние"
ssh_run 'test -f /usr/local/sbin/stratum-token-rotation && echo "скрипт: есть" || echo "скрипт: нет"'
ssh_run 'systemctl is-enabled stratum-token-rotation.timer 2>/dev/null || echo "таймер: не включён"'
ssh_run "sudo test -f $SECRETS/rotation.json && echo 'rotation.json: есть' || echo 'rotation.json: нет'"
ssh_run "sudo test -f $SECRETS/tokens.json && echo 'tokens.json: есть' || echo 'tokens.json: нет'"
ssh_run 'sudo docker image inspect node:24-alpine >/dev/null 2>&1 && echo "образ node:24-alpine: есть" || echo "образ node:24-alpine: нет"'
ssh_run "sudo test -s $SECRET_REMOTE && echo 'push-URL монитора: есть' || echo 'push-URL монитора: нет'"

if [ "$MODE" = remove ]; then
  echo "== удаление"
  ssh_run 'sudo systemctl disable --now stratum-token-rotation.timer 2>/dev/null || true'
  ssh_run 'sudo rm -f /etc/systemd/system/stratum-token-rotation.service /etc/systemd/system/stratum-token-rotation.timer /usr/local/sbin/stratum-token-rotation'
  ssh_run "sudo rm -f $SECRET_REMOTE"
  ssh_run 'sudo systemctl daemon-reload'
  echo "снято. rotation.json и rotation.log оставлены (история); открытое окно закрывается tokens.mjs confirm"
  exit 0
fi

if [ "$MODE" = plan ]; then
  cat <<EOF
== план (ничего не изменено)
   1. /usr/local/sbin/stratum-token-rotation из infra/stratum-mcp/rotate/rotate-tokens.sh
   2. юниты stratum-token-rotation.{service,timer} в /etc/systemd/system
   3. $SECRETS/rotation.json — интервал ${INTERVAL_DAYS} дн., клиенты: ${CLIENTS}
      (если файла нет: даты последней ротации = сегодня, чтобы не ротировать сразу)
   4. $SECRET_REMOTE — push-URL монитора Kuma из $SECRET_FILE (если файла нет — шаг пропускается,
      таймер работает без уведомлений)
   5. systemctl daemon-reload && enable --now stratum-token-rotation.timer
   6. пробный запуск в режиме --dry-run: печатает, что созрело, ничего не меняя
   Запуск: scripts/install-stratum-token-rotation.sh --apply
   Откат:  scripts/install-stratum-token-rotation.sh --remove
EOF
  exit 0
fi

echo "== проверка версии моста"
HEALTH=$(ssh_run 'curl -s -m 10 https://mcp.offlinenet.io/healthz' || true)
case "$HEALTH" in
  *'"version":"0.2.0"'*) echo "мост отвечает 0.2.0 — окно ротации поддерживается" ;;
  *)
    if [ "$FORCE_OLD" = 1 ]; then
      echo "ВНИМАНИЕ: мост не 0.2.0, таймер ставится по --force-old-code (окно ротации работать не будет)"
    else
      echo "стек ещё не 0.2.0: сначала выкладка кода (рестарт стека stratum-mcp)." >&2
      echo "Порядок: docs/stratum-mcp-tokens.md, раздел «Порядок применения»." >&2
      echo "Осознанное исключение: --force-old-code" >&2
      exit 1
    fi
    ;;
esac

echo "== установка файлов"
ssh_run 'sudo install -d -m 755 /usr/local/sbin /etc/systemd/system'
ssh_run 'sudo install -d -m 755 -o root -g root /opt/stacks/stratum-mcp 2>/dev/null || true'
ssh_run "sudo install -d -m 700 -o root -g root $SECRETS 2>/dev/null || true"
ssh_run 'sudo sh -c "cat > /usr/local/sbin/stratum-token-rotation && chown root:root /usr/local/sbin/stratum-token-rotation && chmod 755 /usr/local/sbin/stratum-token-rotation"' < "$SRC/rotate-tokens.sh"
ssh_run 'sudo sh -c "cat > /etc/systemd/system/stratum-token-rotation.service && chown root:root /etc/systemd/system/stratum-token-rotation.service && chmod 644 /etc/systemd/system/stratum-token-rotation.service"' < "$SRC/stratum-token-rotation.service"
ssh_run 'sudo sh -c "cat > /etc/systemd/system/stratum-token-rotation.timer && chown root:root /etc/systemd/system/stratum-token-rotation.timer && chmod 644 /etc/systemd/system/stratum-token-rotation.timer"' < "$SRC/stratum-token-rotation.timer"

# Push-URL монитора: секрет идёт по stdin, на экран не выводится; локальный
# временный файл удаляется (как в install-antivirus-reminder.sh).
echo "== push-URL монитора Kuma"
if [ -s "$SECRET_FILE" ]; then
  # Форма та же, что у антивирусного монитора: push-URL Kuma, а не что угодно.
  if ! grep -Eq '^https://status\.offlinenet\.io/api/push/[A-Za-z0-9]+$' "$SECRET_FILE"; then
    echo "в $SECRET_FILE не push-URL монитора — секрет не ставлю" >&2
    exit 1
  fi
  ssh_run 'sudo install -d -m 755 /etc/stratum'
  ssh_run "sudo sh -c 'umask 077; cat > $SECRET_REMOTE && chown root:root $SECRET_REMOTE && chmod 600 $SECRET_REMOTE'" < "$SECRET_FILE"
  echo "push-URL установлен: $SECRET_REMOTE (600 root:root)"
  if [ "$KEEP_SECRET" = 1 ]; then
    echo "секрет оставлен: $SECRET_FILE (--keep-secret)"
  else
    rm -f "$SECRET_FILE"
    echo "временный файл секрета удалён"
  fi
elif ssh_run "sudo test -s $SECRET_REMOTE"; then
  echo "push-URL уже на хосте ($SECRET_REMOTE) — не трогаю"
else
  echo "push-URL не найден ($SECRET_FILE): таймер работает без уведомлений Kuma."
  echo "Взять его: KUMA_PUSH_OUT=$SECRET_FILE node scripts/kuma-monitor.mjs push-url «Ротация токенов stratum»"
fi

echo "== состояние ротации"
if ssh_run "sudo test -f $SECRETS/rotation.json"; then
  echo "rotation.json уже есть — не трогаю (даты и интервал остаются как были)"
else
  TODAY=$(date +%F)
  # JSON собираем node в контейнере агента (python3 тут нет), на хост уходит готовый файл.
  STATE_JSON=$(node -e '
    const [interval, today, clients] = process.argv.slice(1);
    const list = clients.split(/\s+/).filter(Boolean);
    const lastRotated = Object.fromEntries(list.map((client) => [client, today]));
    process.stdout.write(JSON.stringify({
      intervalDays: Number(interval),
      clients: list,
      lastRotated,
      note: "ротация по календарю: infra/stratum-mcp/rotate/, политика — docs/stratum-mcp-tokens.md",
    }, null, 2) + "\n");
  ' "$INTERVAL_DAYS" "$TODAY" "$CLIENTS")
  printf '%s' "$STATE_JSON" | ssh_run "sudo sh -c 'umask 077; cat > $SECRETS/rotation.json && chown root:root $SECRETS/rotation.json && chmod 600 $SECRETS/rotation.json'"
  echo "rotation.json создан: интервал ${INTERVAL_DAYS} дн., даты последней ротации = ${TODAY}"
fi

echo "== включение таймера"
ssh_run 'sudo systemctl daemon-reload && sudo systemctl enable --now stratum-token-rotation.timer'
ssh_run 'systemctl list-timers stratum-token-rotation.timer --no-pager | head -3'

echo "== пробный запуск (dry-run, ничего не меняет)"
if ! ssh_run 'sudo /usr/local/sbin/stratum-token-rotation --dry-run'; then
  echo "dry-run вернул ошибку: таймер включён, но расписание не работает — см. journalctl -u stratum-token-rotation" >&2
  echo "и /opt/stacks/stratum-mcp/data/rotation.log" >&2
  exit 1
fi

echo "== дальше"
echo "   смотреть: sudo journalctl -u stratum-token-rotation -n 20 --no-pager"
echo "   журнал ротаций: sudo tail -n 5 /opt/stacks/stratum-mcp/data/rotation.log"
echo "   политика и шаги владельца: docs/stratum-mcp-tokens.md"
echo "   откат: scripts/install-stratum-token-rotation.sh --remove"
