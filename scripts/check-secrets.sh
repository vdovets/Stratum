#!/usr/bin/env bash
# Проверка staged-диффа на секреты: токены, ключи, пароли в открытом виде.
#
# Зачем: секрет, попавший в коммит, считается скомпрометированным (AGENTS.md).
# Этот скрипт — дешёвая половина стража; вторая (маска в выводе инструментов
# через `tools/post-execute`) описана в docs/control-and-safety.md §24.
#
# Использование:
#   bash scripts/check-secrets.sh              # staged-дифф (перед коммитом)
#   bash scripts/check-secrets.sh --all        # весь рабочий каталог (grep -rI)
#   git config core.hooksPath scripts/git-hooks   # включить как pre-commit
#
# Код возврата: 0 — чисто, 1 — найдено.
set -uo pipefail

PATTERNS=(
  'y0__[A-Za-z0-9_-]{16,}'                        # OAuth Яндекс 360
  'sk-[A-Za-z0-9_-]{16,}'                         # DeepSeek/OpenAI-подобные
  'ghp_[A-Za-z0-9]{20,}'                          # GitHub personal token
  'xox[baprs]-[A-Za-z0-9-]{10,}'                  # Slack
  '-----BEGIN [A-Z ]*PRIVATE KEY-----'
  'Authorization:[[:space:]]*OAuth[[:space:]]+[A-Za-z0-9_.-]{12,}'
  '[?&]token=[A-Za-z0-9_-]{16,}'                  # launch-токен dsh web
)

MODE_STAGED=1
if [ "${1:-}" = "--all" ]; then MODE_STAGED=0; fi

found=0
for pattern in "${PATTERNS[@]}"; do
  if [ "$MODE_STAGED" = 1 ]; then
    # Только добавленные строки: удаления и контекст не интересны.
    hits="$(git diff --cached -U0 | grep -E '^\+' | grep -Ec -e "$pattern" || true)"
  else
    root="$(git rev-parse --show-toplevel)"
    hits="$(cd "$root" && grep -rIl -E -e "$pattern" --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=.worktrees --exclude-dir=dist -- . 2>/dev/null | wc -l | tr -d ' ')"
  fi
  if [ "${hits:-0}" -gt 0 ]; then
    found=1
    echo "НАЙДЕНО (${hits}): шаблон ${pattern}"
  fi
done

if [ "$found" = 1 ]; then
  echo
  echo "Секрет в диффе. Значения не печатаются намеренно:"
  echo "  - уберите строку из коммита, секрет считайте скомпрометированным;"
  echo "  - ротация и запись в docs/incidents.md — по docs/control-and-safety.md §24."
  exit 1
fi

echo "чисто: секретов по известным шаблонам не найдено"
