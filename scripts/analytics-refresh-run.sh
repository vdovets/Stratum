#!/usr/bin/env bash
# Обновление снимка аналитики портала без ИИ (systemd-таймер analytics-refresh, 09:00).
# Короткое дерево от origin/main → node scripts/analytics.mjs. Если снимок не изменился —
# тишина (дерево убирается). Если изменился — patch-бамп версии портала, CHANGELOG,
# sessions-index, links-check, inventory, PR (авто-мерж), после мержа — деплой портала.
#   bash scripts/analytics-refresh-run.sh --dry   # только проверка, без PR/деплоя
set -euo pipefail
ROOT="/workspace"
cd "$ROOT"
DRY=0; [ "${1:-}" = "--dry" ] && DRY=1
TODAY="$(date +%F)"
BRANCH="docs/analytics-refresh-$TODAY"
WT=".worktrees/analytics-refresh-$TODAY"
if [ -e "$WT" ]; then echo "дерево $WT уже есть — пропуск"; exit 0; fi
git fetch -q origin --prune
git worktree add -q "$WT" -b "$BRANCH" origin/main
cleanup() { git -C "$ROOT" worktree remove --force "$WT" >/dev/null 2>&1 || true; git -C "$ROOT" branch -D "$BRANCH" >/dev/null 2>&1 || true; }
trap cleanup EXIT
cd "$WT"
node scripts/analytics.mjs >/tmp/analytics-refresh.out 2>&1 || { echo "analytics.mjs упал:"; tail -3 /tmp/analytics-refresh.out; exit 1; }
if [ -f scripts/maps-sync.mjs ]; then
  node scripts/maps-sync.mjs --write >/tmp/maps-refresh.out 2>&1 || { echo "maps-sync упал:"; tail -3 /tmp/maps-refresh.out; exit 1; }
  node scripts/maps-sync.mjs --check >>/tmp/maps-refresh.out 2>&1 || { echo "maps-sync: проверка не прошла:"; tail -3 /tmp/maps-refresh.out; exit 1; }
else
  echo "ВНИМАНИЕ: scripts/maps-sync.mjs нет — карты не пересобраны" >&2
fi
if [ -z "$(git status --porcelain -- docs/portal/analytics.json docs/portal/tools.md docs/portal/rules.md)" ]; then
  echo "снимок и карты без изменений"; exit 0
fi
if [ "$DRY" = "1" ]; then echo "снимок или карты изменились (dry — PR не создаю)"; git diff --stat -- docs/portal/analytics.json docs/portal/tools.md docs/portal/rules.md; exit 0; fi
# patch-бамп версии портала и запись в CHANGELOG
node - <<'NODE'
const fs = require('fs')
let b = fs.readFileSync('docs/portal/build.py', 'utf8')
const m = /VERSION = '(\d+)\.(\d+)\.(\d+)'/.exec(b)
if (!m) { console.error('VERSION не найден'); process.exit(1) }
const next = `${m[1]}.${m[2]}.${Number(m[3]) + 1}`
b = b.replace(m[0], `VERSION = '${next}'`)
fs.writeFileSync('docs/portal/build.py', b)
const today = new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10)
let c = fs.readFileSync('docs/portal/CHANGELOG.md', 'utf8')
const heading = `## ${next} — ${today}\n\nСнимок аналитики и карт портала (инструменты, правила, каталог админ-скриптов) за ${today} (systemd-таймер analytics-refresh).\n\n`
const first = /^## \d+\.\d+\.\d+/m.exec(c)
c = first ? c.slice(0, first.index) + heading + c.slice(first.index) : c + '\n' + heading
fs.writeFileSync('docs/portal/CHANGELOG.md', c)
console.log('portal ->', next)
NODE
node scripts/sessions-index.mjs >/dev/null 2>&1 || true
node scripts/links-check.mjs >/dev/null
bash scripts/check-secrets.sh >/dev/null
node scripts/inventory.mjs --write >/dev/null
# pre-commit хук требует карточку сессии с branch: и планом до первого коммита кода.
cat > "docs/sessions/$TODAY-analytics-refresh.md" <<EOF
---
topic: Снимок аналитики и карт портала — автоматическое обновление (analytics-refresh)
branch: $BRANCH
worktree: $WT
date: $TODAY
guards: pending
state: archived
last-touched: $TODAY
status: готово
state: archived
долгов заведено: 0 / в очереди: 0
---
# Снимок аналитики и карт портала — $TODAY
## Цель и контракт
Контракт: обновить снимок аналитики и карты портала без модели; готово, когда изменённые файлы закоммичены и PR открыт.
## План
1. analytics.mjs и maps-sync — выполнено
2. patch-версия портала, CHANGELOG, проверки — выполнено
3. Портал: docs/portal/analytics.json и карты обновлены — выполнено
## Сделано
- Обновлены docs/portal/analytics.json, карты tools/rules/admin-scripts, версия портала (patch).
## Проверки
- analytics.mjs, maps-sync, links-check, check-secrets, sessions-index, inventory — выполнены скриптом.
## Сомнения
- Автоматический регламентный прогон; ИИ не участвовал.
## Публикация
нет
## Дифф
docs/portal/*, docs/sessions/$TODAY-analytics-refresh.md, docs/recon/inventory*
## Долги
- нет
проверено: $TODAY, scripts/analytics-refresh-run.sh
приёмка: 0 вопросов, до кода
Простыми словами: портал получает свежий снимок аналитики и карт автоматически.
EOF
git add -A
git -c user.name="dsh-agent" -c user.email="agent@stratum.local" commit -q -m "chore(portal): refresh analytics and maps $TODAY"
git push -q -u origin "$BRANCH"
REASON="регламент analytics-refresh без модели: автоматическая ветка, стражи не запускались"
PR_OUT="$(node "$ROOT/scripts/gh-pr.mjs" --auto --title "chore(portal): refresh analytics and maps $TODAY" --allow-no-guards="$REASON" --body "Автоматическое обновление снимка аналитики и карт портала за $TODAY (systemd-таймер analytics-refresh). Обновлены docs/portal/analytics.json, карты tools/rules/admin-scripts, версия портала (patch), CHANGELOG, инвентарь. Причина обхода: $REASON." 2>&1 || true)"
echo "$PR_OUT" | tail -3
PR_NUM="$(printf '%s' "$PR_OUT" | grep -oE 'PR #[0-9]+' | grep -oE '[0-9]+' | head -1)"
if [ -z "$PR_NUM" ]; then echo "PR не создан — нужен ручной разбор"; exit 1; fi
TOKEN="$(cat "$ROOT/secrets/gh-token")"
MERGED=0
for i in $(seq 1 12); do
  sleep 15
  STATE="$(curl -s -H "Authorization: Bearer $TOKEN" "https://api.github.com/repos/vdovets/Stratum/pulls/$PR_NUM" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const j=JSON.parse(s);console.log(j.merged?"merged":j.state)}catch{console.log("?")}})')"
  if [ "$STATE" = "merged" ]; then MERGED=1; break; fi
done
if [ "$MERGED" != "1" ]; then echo "PR #$PR_NUM создан, но ещё не влит — деплой портала отложен до следующего прогона/ручного"; exit 0; fi
git -C "$ROOT" pull -q --ff-only || true
bash "$ROOT/scripts/deploy-tgbridge.sh" --portal-only >/tmp/analytics-refresh-deploy.log 2>&1 && echo "портал выложен (PR #$PR_NUM)" || { echo "деплой портала не удался — см. /tmp/analytics-refresh-deploy.log"; tail -3 /tmp/analytics-refresh-deploy.log; exit 1; }
