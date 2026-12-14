#!/usr/bin/env bash
# Слепок рабочей станции с DSH: что стоит, какие профили, где сенсор.
#
# Зачем: `docs/agents-parity.md` §0 требует один раз снять факты с десктопа,
# иначе «у dgs этого нет» — догадка. Этот скрипт снимает только **имена и версии**:
# значения токенов, ключей и содержимое `~/.dsh/profiles/*/cordis.patch.yml`
# не печатаются никогда (AGENTS.md § Секреты).
#
# Запуск (на ноутбуке): bash scripts/dgs-snapshot.sh
# Сохранить в файл:      bash scripts/dgs-snapshot.sh > ~/dgs-snapshot.txt
set -uo pipefail

have() { command -v "$1" >/dev/null 2>&1; }
row() { printf '%-22s %s\n' "$1" "$2"; }
probe() { # probe <cmd...> — печатает первую строку вывода или «нет»
  if ! have "$1"; then
    echo "нет"
    return
  fi
  "${@}" 2>/dev/null | head -1 || echo "ошибка"
}

echo "== слепок =="
row "дата" "$(date -Iseconds)"
row "хост" "$(uname -srm 2>/dev/null)"

if grep -qi microsoft /proc/version 2>/dev/null; then
  row "среда" "WSL ($(grep -oiE 'microsoft[^ ]*' /proc/version | head -1))"
elif [ -f /proc/version ]; then
  row "среда" "Linux"
else
  row "среда" "не Linux (Windows/macOS)"
fi

echo
echo "== ядро DSH =="
row "node" "$(probe node --version)"
row "npm" "$(probe npm --version)"
row "dsh" "$(probe dsh --version)"

profiles="${DSH_HOME:-$HOME/.dsh}/profiles"
if [ -d "$profiles" ]; then
  row "профили" "$(ls -1 "$profiles" 2>/dev/null | tr '\n' ' ')"
else
  row "профили" "нет каталога $profiles"
fi

echo
echo "== плагины в профилях (имена и версии) =="
for p in "$profiles"/*; do
  [ -d "$p" ] || continue
  name=$(basename "$p")
  echo "-- $name"
  if have dsh; then
    dsh plugin --profile "$name" ls 2>/dev/null | sed -n "1,60p" || echo "   список недоступен (нет прав или dsh не инициализировал профиль)"
  else
    echo "   dsh не установлен"
  fi
done

echo
echo "== сенсор Perplexity (pwm) =="
row "pwm" "$(probe pwm --version)"
row "pwm-mcp" "$(have pwm-mcp && echo "есть" || echo "нет")"
row "python3" "$(probe python3 --version)"
row "uv" "$(probe uv --version)"
row "pipx" "$(probe pipx --version)"

echo
echo "== локальные модели и порты =="
row "ollama" "$(probe ollama --version)"
if have ss; then
  echo "-- слушающие порты (локальные)"
  ss -lnt 2>/dev/null | awk 'NR>1 {print $4}' | sort -u | head -20
else
  row "порты" "ss нет"
fi

echo
echo "== рабочая папка =="
for d in "$HOME/dsh/workspace" "$HOME/dsh/repo" "$HOME/Stratum"; do
  [ -d "$d" ] && row "$(basename "$d")" "$d"
done
[ -f "$HOME/dsh/workspace/AGENTS.md" ] && row "AGENTS.md" "$(wc -l < "$HOME/dsh/workspace/AGENTS.md") строк"

echo
echo "== что не печатаем =="
echo "значения токенов, ключей, содержимое профиля — по правилу AGENTS.md § Секреты"
