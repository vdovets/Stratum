#!/usr/bin/env bash
# Предстартовая проверка сессии: где я, чисто ли дерево, что в проде.
#
# Зачем: расхождение `/workspace/main` с `origin/main`, незакоммиченные правки в
# дереве сборки и деплой не из чистого дерева уже дважды ломали работу (04.12 и 05.12).
# Правила — `docs/parallel-sessions.md`; запускать первым делом в каждой сессии.
#
# Использование:
#   scripts/preflight.sh              # проверка текущего дерева
#   scripts/preflight.sh --quiet      # только итог (для CI/скриптов)
#   scripts/preflight.sh --network    # + дубли версий в открытых PR (GitHub API)
#
# Код возврата: 0 — всё хорошо, 1 — нарушено правило, 2 — не репозиторий.
set -uo pipefail

QUIET=0
NETWORK=0
for arg in "$@"; do
  case "$arg" in
    --quiet) QUIET=1 ;;
    --network) NETWORK=1 ;;
    *) echo "неизвестный аргумент: $arg" >&2; exit 2 ;;
  esac
done

say() { [ "$QUIET" = 1 ] || echo "$@"; }
fail=0
bad() { echo "НАРУШЕНО: $*" >&2; fail=1; }

ROOT="$(git rev-parse --show-toplevel 2>/dev/null)" || { echo "не git-репозиторий" >&2; exit 2; }
cd "$ROOT"

BRANCH="$(git rev-parse --abbrev-ref HEAD)"
HEAD_SHA="$(git rev-parse --short HEAD)"
COMMON="$(git rev-parse --path-format=absolute --git-common-dir)"
MAIN_TREE="$(dirname "$COMMON")"

say "== дерево"
say "   путь:   $ROOT"
say "   ветка:  $BRANCH ($HEAD_SHA)"

# 1. Свежесть. Только fetch и сравнение: никаких reset --hard в общем дереве.
if git fetch --quiet origin 2>/dev/null; then
  UPSTREAM="$(git rev-parse --short origin/main 2>/dev/null || echo '?')"
  if git rev-parse --verify -q origin/main >/dev/null; then
    BEHIND="$(git rev-list --count HEAD..origin/main)"
    AHEAD="$(git rev-list --count origin/main..HEAD)"
    say "   origin/main: $UPSTREAM (впереди $AHEAD, позади $BEHIND)"
    if [ "$ROOT" = "$MAIN_TREE" ] && [ "$BEHIND" -gt 0 ]; then
      bad "сборочное дерево позади origin/main на $BEHIND — синхронизируйте: git pull --ff-only"
    fi
  fi
else
  say "   origin недоступен — свежесть не проверена"
fi

# 1b. Сборочное дерево — со стороны. Из worktree видно чужую грязь раньше, чем
# сломается `git pull --ff-only` или следующий PR (инцидент 09.12: дерево осталось
# на смерженной ветке, потом в нём же — staged-откат уже влитого файла).
if [ "$ROOT" != "$MAIN_TREE" ]; then
  MAIN_BRANCH="$(git -C "$MAIN_TREE" rev-parse --abbrev-ref HEAD 2>/dev/null || echo '?')"
  MAIN_DIRTY="$(git -C "$MAIN_TREE" status --porcelain 2>/dev/null | head -10)"
  if [ "$MAIN_BRANCH" != "main" ]; then
    bad "сборочное дерево $MAIN_TREE на ветке $MAIN_BRANCH — верните main: git -C $MAIN_TREE checkout main"
  elif [ -n "$MAIN_DIRTY" ]; then
    bad "в сборочном дереве $MAIN_TREE есть незакоммиченные файлы — перенесите их в worktree:"
    printf '%s\n' "$MAIN_DIRTY" | sed 's/^/     /' >&2
  else
    say "   сборочное дерево: $MAIN_TREE — main, чисто"
  fi
fi

# 2. Чистота. В сборочном дереве незакоммиченных файлов быть не должно.
DIRTY="$(git status --porcelain | head -20)"
if [ -n "$DIRTY" ]; then
  if [ "$ROOT" = "$MAIN_TREE" ]; then
    bad "в сборочном дереве есть незакоммиченные файлы — перенесите их в ветку/worktree:"
  else
    bad "в рабочем дереве есть незакоммиченные файлы (коммит обязателен до PR):"
  fi
  printf '%s\n' "$DIRTY" | sed 's/^/     /' >&2
fi

# 3. Ветка. Сборочное дерево всегда на main, рабочее — никогда не на main.
if [ "$ROOT" = "$MAIN_TREE" ]; then
  [ "$BRANCH" = "main" ] || bad "сборочное дерево должно быть на main, а оно на $BRANCH"
else
  [ "$BRANCH" != "main" ] || bad "рабочее дерево на main: создайте ветку feat|fix|chore/…"
  case "$BRANCH" in
    feat/*|fix/*|chore/*|docs/*|wip/*) : ;;
    *) bad "имя ветки вне схемы feat|fix|chore|docs|wip: $BRANCH" ;;
  esac
fi

# 3b. Хук секретов. Без core.hooksPath проверка секретов не запускается.
HOOKS="$(git config --get core.hooksPath || true)"
if [ "$HOOKS" != "scripts/git-hooks" ]; then
  bad "хук секретов не включён: bash scripts/setup-git.sh"
fi

# 3c. Деревья: показать, что уже влито и что можно убрать (не ошибка).
# Влитость по PR, а не по предку: squash-мерж не делает ветку предком main,
# и деревья копились (находка Навигатора 14.12). Сеть есть — спрашиваем GitHub;
# нет — честно остаёмся при локальной проверке.
MERGED_BRANCHES=""
if command -v node >/dev/null 2>&1 && [ -f "$ROOT/scripts/merged-branches.mjs" ]; then
  MERGED_BRANCHES="$(timeout 60 node "$ROOT/scripts/merged-branches.mjs" 2>/dev/null || true)"
fi

say "== деревья"
while IFS= read -r wt; do
  [ -n "$wt" ] || continue
  [ "$wt" = "$ROOT" ] && continue
  wb="$(git -C "$wt" rev-parse --abbrev-ref HEAD 2>/dev/null || echo '?')"
  wn="$(git -C "$wt" status --porcelain 2>/dev/null | wc -l | tr -d ' ')"
  if printf '%s\n' "$MERGED_BRANCHES" | grep -Fxq "$wb"; then
    wm="влита (PR влит) — можно удалить"
  elif git -C "$wt" merge-base --is-ancestor HEAD main 2>/dev/null; then
    wm="влита — можно удалить"
  else
    wm="не влита"
  fi
  say "   $wt — $wb (изменений $wn, $wm)"
done < <(git worktree list --porcelain | awk '/^worktree /{print $2}')

# 3c-2. Кандидаты на уборку — только предупреждение; удаляет scripts/worktree-gc.mjs --apply.
if [ -f "$ROOT/scripts/worktree-gc.mjs" ] && command -v node >/dev/null 2>&1; then
  GC_LIST="$(node "$ROOT/scripts/worktree-gc.mjs" --list --no-fetch --no-network 2>/dev/null || true)"
  if [ -n "$GC_LIST" ]; then
    say "   ⚠ можно убрать (scripts/worktree-gc.mjs --apply):"
    printf '%s\n' "$GC_LIST" | sed 's/^/     /'
  fi
fi

# 3d. Возраст ветки: подсказка, не ошибка. Цель — сутки, порог 48 ч.
if [ "$ROOT" != "$MAIN_TREE" ]; then
  TS="$(git log -1 --format=%ct HEAD 2>/dev/null || echo 0)"
  NOW="$(date +%s)"
  if [ "${TS:-0}" -gt 0 ]; then
    AGE=$(( (NOW - TS) / 86400 ))
    [ "$AGE" -ge 2 ] && say "   ветка не менялась $AGE дн. — PR уже открыт?"
  fi
fi

# 3e. Ветки, версии, T-ID и числа — те же проверки, что в CI-job `versions`.
# Сеть (дубли версий в открытых PR) — только по `--network`: в начале сессии
# обычно достаточно локального сравнения с origin/main.
# Правила и «что делать при срабатывании» — docs/branch-guard.md.
if [ -f "$ROOT/scripts/check-branch.mjs" ] && command -v node >/dev/null 2>&1; then
  GUARD_ARGS="--quiet"
  [ "$NETWORK" = 1 ] && GUARD_ARGS="$GUARD_ARGS --network"
  GUARD_OUT="$(node "$ROOT/scripts/check-branch.mjs" $GUARD_ARGS 2>&1)"
  GUARD_RC=$?
  if [ "$GUARD_RC" != 0 ]; then
    bad "проверка ветки: версия/T-ID/числа/свежесть — см. ниже и docs/branch-guard.md"
    printf '%s\n' "$GUARD_OUT" | sed 's/^/     /' >&2
  elif [ "$QUIET" = 0 ]; then
    say "   проверки: версия, T-ID, числа — в порядке"
  fi
  if command -v node >/dev/null 2>&1 && [ -f "$ROOT/scripts/release-tag.mjs" ]; then
    tag_line="$(node "$ROOT/scripts/release-tag.mjs" --project tgbridge 2>/dev/null | tail -1)"
    if [ -n "$tag_line" ]; then say "   тег: $tag_line"; fi
    portal_tag="$(node "$ROOT/scripts/release-tag.mjs" --project portal 2>/dev/null | tail -1)"
    if [ -n "$portal_tag" ]; then say "   тег портала: $portal_tag"; fi
  fi
else
  say "   проверки: пропущены — нет node или scripts/check-branch.mjs (docs/branch-guard.md)"
fi

# 3e-bis. Карта сессий: кто что трогает сейчас (docs/session-coordination.md).
if [ -f "$ROOT/scripts/session-claim.mjs" ] && command -v node >/dev/null 2>&1; then
  claims="$(node "$ROOT/scripts/session-claim.mjs" --list 2>/dev/null | head -5)"
  if [ -n "$claims" ] && [ "$QUIET" = 0 ]; then
    say "   карта сессий:"
    printf '%s\n' "$claims" | sed 's/^/     /'
  fi
fi

# 3e-2. События Спирали за сутки: журнал var/spiral/events.jsonl.
# Видно, что шина жива и какие модули писали, ещё до первого вопроса.
if [ -f "$ROOT/scripts/spiral-event.mjs" ] && command -v node >/dev/null 2>&1; then
  EVENTS_LINE="$(node "$ROOT/scripts/spiral-event.mjs" stats --since-hours 24 2>/dev/null | head -1)"
  if [ -n "$EVENTS_LINE" ] && [ "$QUIET" = 0 ]; then
    say "   $EVENTS_LINE"
  fi
fi

# 3e-3. Заметки между сессиями: что учесть, не разыскивая автора.
if [ -n "${DSH_SESSION_ID:-}" ] && [ -f "$ROOT/scripts/session-note.mjs" ] && command -v node >/dev/null 2>&1; then
  NOTES="$(node "$ROOT/scripts/session-note.mjs" read --to "$DSH_SESSION_ID" --quiet --limit 5 2>/dev/null)"
  if [ -n "$NOTES" ] && [ "$QUIET" = 0 ]; then
    say "   заметки сессий:"
    printf '%s\n' "$NOTES" | sed 's/^/     /'
  fi
fi

# 3f. Реестр правил: у каждого правила есть документ и проверка, GH-покрытие
# сходится с docs/github-rules.md. Правило, как добавить — docs/rules/README.md.
if [ -f "$ROOT/scripts/rules-check.mjs" ] && command -v node >/dev/null 2>&1; then
  RULES_OUT="$(node "$ROOT/scripts/rules-check.mjs" 2>&1)"
  RULES_RC=$?
  if [ "$RULES_RC" != 0 ]; then
    bad "реестр правил: см. ниже и docs/rules/README.md"
    printf '%s\n' "$RULES_OUT" | sed 's/^/     /' >&2
  elif [ "$QUIET" = 0 ]; then
    say "   $RULES_OUT"
  fi
else
  say "   правила: пропущено — нет node или scripts/rules-check.mjs"
fi

# 3f-2. Карта правил: таблица портала совпадает с docs/rules/registry.json.
if [ -f "$ROOT/scripts/rules-map.mjs" ] && command -v node >/dev/null 2>&1; then
  RULES_MAP_OUT="$(node "$ROOT/scripts/rules-map.mjs" --check 2>&1)"
  if [ $? != 0 ]; then
    bad "карта правил устарела — см. ниже и docs/rules/README.md"
    printf '%s\n' "$RULES_MAP_OUT" | sed 's/^/     /' >&2
  elif [ "$QUIET" = 0 ]; then
    say "   $RULES_MAP_OUT"
  fi
fi

# 3f-3. Правило R-26: сначала софт, ИИ — только для анализа.
if [ -f "$ROOT/scripts/software-first-check.mjs" ] && command -v node >/dev/null 2>&1; then
  SF_OUT="$(node "$ROOT/scripts/software-first-check.mjs" 2>&1)"
  if [ $? != 0 ]; then
    bad "правило «сначала софт»: см. ниже и docs/no-ai-first.md"
    printf '%s\n' "$SF_OUT" | sed 's/^/     /' >&2
  elif [ "$QUIET" = 0 ]; then
    say "   $SF_OUT"
  fi
fi

# 3f-4. Скилы: фронтматтер .agents/skills/*/SKILL.md — как его читает dsh-skill-filesystem.
if [ -f "$ROOT/scripts/skills-check.mjs" ] && command -v node >/dev/null 2>&1; then
  SK_OUT="$(node "$ROOT/scripts/skills-check.mjs" 2>&1)"
  if [ $? != 0 ]; then
    bad "скилы: битый фронтматтер — см. ниже и scripts/skills-check.mjs"
    printf '%s\n' "$SK_OUT" | sed 's/^/     /' >&2
  elif [ "$QUIET" = 0 ]; then
    say "   $SK_OUT"
  fi
fi

# 3f-5. Скелет: правила/скилы/плагины — один гейт (skeleton-guard.mjs).
if [ -f "$ROOT/scripts/skeleton-guard.mjs" ] && command -v node >/dev/null 2>&1; then
  SKEL_OUT="$(node "$ROOT/scripts/skeleton-guard.mjs" 2>&1)"
  if [ $? != 0 ]; then
    bad "скелет: см. ниже и scripts/skeleton-guard.mjs"
    printf '%s\n' "$SKEL_OUT" | sed 's/^/     /' >&2
  elif [ "$QUIET" = 0 ]; then
    say "   $SKEL_OUT"
  fi
fi


# 4. Прод: версия и ключевые числа (если мост доступен из этого контейнера).
if command -v curl >/dev/null 2>&1; then
  HEALTH="$(curl -s --max-time 3 http://tgbridge:8098/health 2>/dev/null || true)"
  if [ -n "$HEALTH" ]; then
    echo "$HEALTH" | node -e '
      let raw = "";
      process.stdin.on("data", (c) => { raw += c; }).on("end", () => {
        try {
          const h = JSON.parse(raw);
          console.log("   прод:   " + h.version + " | active " + h.active + " | queued " + h.queued +
            " | stale " + h.stale + " | reconnects " + h.reconnects + " | wsDrops " + (h.wsDrops ?? "—"));
        } catch { console.log("   прод:   /health вернул не JSON"); }
      });
    '
  else
    say "   прод:   /health недоступен (tgbridge не отвечает из этого контейнера)"
  fi
fi

say "== карта знаний"
if ! command -v node >/dev/null 2>&1; then
  say "   node не найден — пропускаю"
elif [ -f docs/knowledge-map.md ]; then
  if KM="$(node scripts/knowledge-map.mjs --check 2>&1)"; then
    say "   $KM"
  else
    say "   НАРУШЕНО: карта знаний разошлась — $KM"
    say "   починить: node scripts/knowledge-map.mjs --write (дописывает новые документы)"
    fail=1
  fi
else
  say "   карты нет — пропускаю"
fi

say "== круг"
if command -v node >/dev/null 2>&1 && [ -f scripts/circle-metric.mjs ]; then
  # Совет, а не гейт: решение 0021. Круг решает, чем заняться, а не краснит preflight.
  CIRCLE="$(node scripts/circle-metric.mjs 2>&1 || true)"
  printf '%s\n' "$CIRCLE" | sed 's/^/   /'
else
  say "   метрики круга нет — пропускаю"
fi

# 3e-ter. Обходы гейтов за неделю: счёт, а не «сколько помним» (S-2026-12-0096).
if command -v node >/dev/null 2>&1 && [ -f "$ROOT/scripts/bypass-report.mjs" ]; then
  node "$ROOT/scripts/bypass-report.mjs" 2>/dev/null | sed 's/^/   /'
fi

# 3g. Диспетчер сессий: WIP-лимит (≤2 открытых PR, ≤3 claim, ≤5 вопросов).
# Без сети — предупреждение; с сетью (--network) и превышением — блок.
if command -v node >/dev/null 2>&1 && [ -f "$ROOT/scripts/session-dispatcher.mjs" ]; then
  if [ "$NETWORK" = 1 ]; then
    WIP_OUT="$(node "$ROOT/scripts/session-dispatcher.mjs" --check --root "$ROOT" 2>&1)"
    WIP_RC=$?
    if [ "$WIP_RC" != 0 ]; then
      bad "диспетчер сессий: WIP выше лимита — см. ниже"
      printf '%s\n' "$WIP_OUT" | sed 's/^/     /' >&2
    elif [ "$QUIET" = 0 ]; then
      printf '%s\n' "$WIP_OUT" | sed 's/^/   /'
    fi
  else
    WIP_OUT="$(node "$ROOT/scripts/session-dispatcher.mjs" --check --offline --root "$ROOT" 2>&1 || true)"
    if [ -n "$WIP_OUT" ] && [ "$QUIET" = 0 ]; then
      printf '%s\n' "$WIP_OUT" | sed 's/^/   /'
    fi
  fi
fi

# 3h. Глобальный AGENTS.md: дрейф от docs/agents-global.md после sync (R-28 478).
GLOBAL_AGENTS="${AGENTS_GLOBAL_PATH:-$HOME/.dsh/AGENTS.md}"
if [ -f "$GLOBAL_AGENTS" ] && [ -f docs/agents-global.md ] && [ -f scripts/agents-global-sync.sh ]; then
  if AGENTS_GLOBAL_PATH="$GLOBAL_AGENTS" bash scripts/agents-global-sync.sh --check >/dev/null 2>&1; then
    say "   глобальный AGENTS.md: синхронизирован"
  else
    bad "глобальный AGENTS.md дрейфует от docs/agents-global.md — bash scripts/agents-global-sync.sh --apply"
  fi
fi

say "== итог"
if [ "$fail" = 1 ]; then
  say "   есть нарушения — исправьте их до работы/PR"
  exit 1
fi
say "   дерево в порядке; перед PR: cd projects/tgbridge && npm run verify"
say "   при сомнении — /second-opinion; ссылки — node scripts/links-check.mjs"
exit 0
