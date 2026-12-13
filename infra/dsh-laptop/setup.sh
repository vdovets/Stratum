#!/usr/bin/env bash
# Установка локального полигона T490: профиль `laptop`, семь плагинов ссылками
# на infra/dsh-*, короткий AGENTS.md и каталоги для аудита и проверок.
#
# Зачем одним скриптом: установка «руками» уже расходилась с репозиторием
# (разные профили, забытая ссылка, конфиг из серверного /run/secrets). Здесь
# состав назван в одном месте, повторный запуск безопасен.
#
# Использование (в WSL2, из клона репозитория):
#   bash infra/dsh-laptop/setup.sh            # установить и показать, что дальше
#   bash infra/dsh-laptop/setup.sh --verify   # + прогон проверок (check.mjs)
#   bash infra/dsh-laptop/setup.sh --force    # перезаписать AGENTS.md полигона
#
# Переменные: DSH_HOME (по умолчанию ~/.dsh), DSH_LAPTOP_PROFILE (laptop),
#             DSH_LAPTOP_HOME (~/dsh) — workspace, audit, секреты, логи.
#
# Код возврата: 0 — установлено, 1 — не хватает инструментов или что-то не так.
set -euo pipefail

PROFILE="${DSH_LAPTOP_PROFILE:-laptop}"
HOME_DIR="${DSH_LAPTOP_HOME:-$HOME/dsh}"
export DSH_HOME="${DSH_HOME:-$HOME/.dsh}"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
KIT="$REPO_ROOT/infra/dsh-laptop"
EXPECTED_DSH="0.2.2-rc.5"
MARK_START="# == dsh-laptop overrides (start) — генерирует infra/dsh-laptop/setup.sh"
MARK_END="# == dsh-laptop overrides (end)"
VERIFY=0
FORCE=0
ALLOW_VERSION=0

say() { printf '%s\n' "$*"; }
die() { printf 'НАРУШЕНО: %s\n' "$*" >&2; exit 1; }

for arg in "$@"; do
  case "$arg" in
    --verify) VERIFY=1 ;;
    --force) FORCE=1 ;;
    --allow-version) ALLOW_VERSION=1 ;;
    -h|--help)
      sed -n '2,22p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
      exit 0 ;;
    *) die "неизвестный аргумент: $arg" ;;
  esac
done

# 1. Окружение: WSL2/Linux, node ≥ 22, dsh нужной версии, pnpm, git.
if ! grep -qi microsoft /proc/version 2>/dev/null; then
  say "ВНИМАНИЕ: это не WSL2. Скрипт рассчитан на Ubuntu в WSL2 — на native Windows пути и bash не совпадут."
fi
command -v node >/dev/null || die "нет node — поставьте Node.js 22+ (nvm install 22)"
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
[ "$NODE_MAJOR" -ge 22 ] || die "node $NODE_MAJOR — нужен 22 или новее"
command -v git >/dev/null || die "нет git"
command -v dsh >/dev/null || die "нет dsh — npm i -g @deepseek-ai/dsh@$EXPECTED_DSH"

DSH_VERSION="$(dsh --version 2>/dev/null | tail -1 | tr -d '[:space:]')"
if [ "$DSH_VERSION" != "$EXPECTED_DSH" ] && [ "$ALLOW_VERSION" != 1 ]; then
  die "dsh $DSH_VERSION, а профиль проверен на $EXPECTED_DSH — поставьте npm i -g @deepseek-ai/dsh@$EXPECTED_DSH или запустите с --allow-version"
fi

if ! command -v pnpm >/dev/null; then
  say "pnpm нет — включаю через corepack"
  corepack enable pnpm 2>/dev/null || die "corepack enable pnpm не удался — поставьте pnpm (sudo corepack enable pnpm)"
fi

# 2. Каталоги полигона: рабочее пространство, аудит, секреты.
mkdir -p "$HOME_DIR/workspace" "$HOME_DIR/audit" "$HOME_DIR/secrets"
chmod 700 "$HOME_DIR/secrets"

# 3. Профиль: из штатного шаблона `web`, если его ещё нет.
PROFILE_DIR="$DSH_HOME/profiles/$PROFILE"
if [ ! -f "$PROFILE_DIR/package.json" ]; then
  say "профиль $PROFILE: создаю из шаблона web"
  dsh --profile "$PROFILE" --from-default-profile web --dump-config >/dev/null || die "не удалось создать профиль $PROFILE"
else
  say "профиль $PROFILE: уже есть ($PROFILE_DIR)"
fi

# 4. Семь плагинов ссылками. Уже установленные пропускаем: повторный `add` не нужен.
PLUGINS=(dsh-control dsh-tags dsh-push dsh-pwa dsh-reconnect dsh-stratum-mcp dsh-plane-mcp)
for dir in "${PLUGINS[@]}"; do
  [ -f "$REPO_ROOT/infra/$dir/package.json" ] || die "нет каталога infra/$dir"
  NAME="$(node -p "require('$REPO_ROOT/infra/$dir/package.json').name")"
  if node -e "
    const p = require('$PROFILE_DIR/package.json');
    process.exit(p.dependencies && p.dependencies['$NAME'] ? 0 : 1)
  "; then
    say "плагин $NAME: уже связан"
  else
    say "плагин $NAME: link:$REPO_ROOT/infra/$dir"
    dsh plugin --profile "$PROFILE" add "$REPO_ROOT/infra/$dir" >/dev/null || die "не удалось добавить $NAME"
  fi
done

# 5. Слой полигона в профиле: пути к дому вместо серверных /run/secrets.
PATCH="$PROFILE_DIR/cordis.patch.yml"
[ -f "$PATCH" ] || : > "$PATCH"
BLOCK="$(mktemp)"
sed -e "s|__HOME__|$HOME|g" -e "s|__REPO__|$REPO_ROOT|g" "$KIT/cordis.patch.yml" > "$BLOCK"
# Бэкап — только первый: иначе повторный запуск затрёт исходный чистый патч уже пропатченным.
[ -f "$PATCH.bak-laptop" ] || cp "$PATCH" "$PATCH.bak-laptop"
node "$KIT/patch-merge.mjs" --file "$PATCH" --block "$BLOCK" || die "слой полигона не записан"
rm -f "$BLOCK"
say "профиль $PROFILE: слой полигона записан (бэкап — $(basename "$PATCH").bak-laptop)"

# 6. Короткий AGENTS.md рабочего пространства полигона.
AGENTS="$HOME_DIR/workspace/AGENTS.md"
if [ ! -f "$AGENTS" ] || [ "$FORCE" = 1 ]; then
  install -m 644 "$KIT/AGENTS.laptop.md" "$AGENTS"
  say "AGENTS.md: $AGENTS"
else
  say "AGENTS.md: уже есть (--force перезапишет)"
fi

# 7. Хук проверки секретов: без него preflight ругается и не пропускает.
if [ -d "$REPO_ROOT/.git" ] && [ -x "$REPO_ROOT/scripts/setup-git.sh" ]; then
  bash "$REPO_ROOT/scripts/setup-git.sh" >/dev/null 2>&1 || say "ВНИМАНИЕ: scripts/setup-git.sh не отработал — preflight скажет про хук"
fi

# 8. Сверка состава: ровно семь строк полигона в собранном профиле.
ROWS="$(dsh --profile "$PROFILE" --dump-config 2>/dev/null | grep -cE '^- id: (stratum-(control|tags|push|pwa-brand|reconnect|mcp)|plane-mcp)$' || true)"
[ "$ROWS" = "7" ] || die "в профиле $ROWS строк полигона вместо 7 — смотрите dsh --profile $PROFILE --dump-config"

say ""
say "установлено: профиль $PROFILE, 7 плагинов, AGENTS.md, каталоги $HOME_DIR"
say ""
say "дальше:"
say "  cd $HOME_DIR/workspace && dsh --profile $PROFILE   # веб; AGENTS.md берётся из этого каталога"
say "  bash $KIT/portal/start.sh         # портал: http://127.0.0.1:8790/ и /health"
say "  node $KIT/check.mjs --run-preflight   # проверки и один прогон preflight"

if [ "$VERIFY" = 1 ]; then
  say ""
  say "== проверки"
  # Красная проверка — код 1: установка на месте, но полигон ещё не готов.
  # Так `--verify` не врёт «всё хорошо» (находка логика 14.12).
  if ! node "$KIT/check.mjs" --repo "$REPO_ROOT"; then
    say ""
    say "проверки красные — установка на месте, но полигон не готов (см. «далее» выше)"
    exit 1
  fi
fi
