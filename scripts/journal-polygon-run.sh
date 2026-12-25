#!/usr/bin/env bash
# Полигон журнала без ИИ (systemd-таймер journal-polygon, 01:00 и 13:00):
# короткое дерево от origin/main → scripts/journal-test.sh (Playwright в контейнере на хосте) →
# journal/test-status.json + test-findings.json → коммит/push/PR (авто-мерж) →
# после мержа деплой портала со статусами. Новые FAIL не чиним — они остаются находками.
#   bash scripts/journal-polygon-run.sh --dry   # только дерево + отчёт-проверка, без прогона/PR
set -euo pipefail
ROOT="/workspace"
cd "$ROOT"
DRY=0; [ "${1:-}" = "--dry" ] && DRY=1
TODAY="$(date +%F)"; HH="$(date +%H)"
BRANCH="journal/$TODAY-$HH"
WT=".worktrees/journal-$TODAY-$HH"
if [ -e "$WT" ]; then echo "дерево $WT уже есть — пропуск"; exit 0; fi
git fetch -q origin --prune
git worktree add -q "$WT" -b "$BRANCH" origin/main
cleanup() { git -C "$ROOT" worktree remove --force "$WT" >/dev/null 2>&1 || true; git -C "$ROOT" branch -D "$BRANCH" >/dev/null 2>&1 || true; }
trap cleanup EXIT
cd "$WT"
if [ "$DRY" = "1" ]; then
  node --check scripts/journal-check.mjs >/dev/null 2>&1 && echo "полигон журнала: дерево/скрипт ок (dry — прогон Playwright не выполняю)"
  exit 0
fi
bash scripts/journal-test.sh || true
# итог прогона в лог (артефакты обновляются в дереве)
node -e 'const s=require("./journal/test-status.json"); const f=require("./journal/test-findings.json"); const c={}; for(const g of (s.groups||[])) c[g.status]=(c[g.status]||0)+1; console.log("полигон:", JSON.stringify(c), "находок:", (f.items||[]).length)' 2>/dev/null || true
if ! git status --porcelain -- journal/test-status.json journal/test-findings.json | grep -q .; then
  echo "статусы журнала не изменились — тишина"; exit 0
fi
cat > "docs/sessions/$TODAY-journal-polygon-$HH.md" <<EOF
---
topic: Полигон журнала — автоматический прогон $TODAY $HH:00
branch: $BRANCH
worktree: $WT
pr: —
status: готово
state: archived
last-touched: $TODAY
date: $TODAY
guards: pending
приёмка: 0 вопросов — автоматический прогон полигона журнала
долгов заведено: 0 / в очереди: 0
---
# Полигон журнала — $TODAY $HH:00
## Цель и контракт
Обновить journal/test-status.json и test-findings.json прогоном Playwright; новые FAIL — находки, не чиним.
## План
- [x] Прогон выполнен, статусы обновлены.
Портал: обновление статусов журнала; отдельная страница не требуется.
## Сделано
- Обновлены journal/test-status.json и journal/test-findings.json.
## Сомнения
- Автоматический прогон без ИИ; стражи не запускались.
## Проверки
- scripts/journal-test.sh; scripts/journal-check.mjs; коммит и PR — скриптом.
## Публикация
нет
## Дифф
journal/test-status.json; journal/test-findings.json; карточка.
## Долги
- нет
проверено: $TODAY, scripts/journal-polygon-run.sh
Простыми словами: полигон журнала прогнан автоматически, статусы обновлены.
Без ИИ: прогон, коммит и PR — скриптом.
EOF
git add -A
git -c user.name="dsh-agent" -c user.email="agent@stratum.local" commit -q -m "chore(journal): test run $TODAY $HH:00"
git push -q -u origin "$BRANCH"
REASON="регламент journal-polygon без модели: автоматическая ветка, DSH-сессии нет"
PR_OUT="$(node "$ROOT/scripts/gh-pr.mjs" --auto --title "chore(journal): test run $TODAY $HH:00" --allow-no-guards="$REASON" --allow-no-preflight="$REASON" --body "Автоматический прогон полигона журнала (systemd-таймер journal-polygon, Playwright-контейнер на хосте): обновлены journal/test-status.json и journal/test-findings.json. Новые FAIL — находки, не чинились. Обход guards: $REASON.
preflight-bypass: $REASON" 2>&1 || true)"
echo "$PR_OUT" | tail -3
PR_NUM="$(printf '%s' "$PR_OUT" | grep -oE 'PR #[0-9]+' | grep -oE '[0-9]+' | head -1)"
[ -z "$PR_NUM" ] && { echo "PR не создан — ручной разбор"; exit 1; }
TOKEN="$(cat "$ROOT/secrets/gh-token")"; MERGED=0
for i in $(seq 1 12); do
  sleep 15
  STATE="$(curl -s -H "Authorization: Bearer $TOKEN" "https://api.github.com/repos/vdovets/Stratum/pulls/$PR_NUM" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const j=JSON.parse(s);console.log(j.merged?"merged":j.state)}catch{console.log("?")}})')"
  [ "$STATE" = "merged" ] && MERGED=1 && break
done
if [ "$MERGED" != "1" ]; then echo "PR #$PR_NUM создан, но не влит — деплой портала отложен"; exit 0; fi
git -C "$ROOT" pull -q --ff-only || true
bash "$ROOT/scripts/deploy-tgbridge.sh" --portal-only --allow-same-version >/tmp/journal-polygon-deploy.log 2>&1 && echo "портал выложен (PR #$PR_NUM)" || { echo "деплой портала не удался — см. /tmp/journal-polygon-deploy.log"; tail -3 /tmp/journal-polygon-deploy.log; exit 1; }
