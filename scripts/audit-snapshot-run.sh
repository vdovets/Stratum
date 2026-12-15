#!/usr/bin/env bash
# Снимок аудит-лога за прошлый месяц: короткое дерево от origin/main, снимок,
# ветка docs/audit-<YYYY-MM>, PR (авто-мерж для docs). Запускает systemd-таймер
# audit-snapshot.timer через infra/reglament/run.sh (без сессии DSH).
set -euo pipefail

ROOT="/workspace"
cd "$ROOT"
MONTH="${1:-$(date -d "$(date +%Y-%m-01) -1 day" +%Y-%m)}"
BRANCH="docs/audit-$MONTH"
WT=".worktrees/audit-snapshot-$MONTH"

git fetch -q origin --prune
if git -C "$ROOT" cat-file -e "origin/main:docs/history/audit/$MONTH.jsonl" 2>/dev/null; then
  echo "снимок $MONTH уже в origin/main — не нужен"
  exit 0
fi
if [ ! -f "$ROOT/docs/audit/$MONTH.jsonl" ]; then
  echo "нет docs/audit/$MONTH.jsonl — снимок не нужен"
  exit 0
fi
if [ -e "$ROOT/$WT" ]; then
  echo "дерево $WT уже есть — не трогаю"
  exit 1
fi
git worktree add -q "$ROOT/$WT" -b "$BRANCH" origin/main
cd "$ROOT/$WT"
bash scripts/audit-snapshot.sh "$MONTH"
if [ ! -f "docs/history/audit/$MONTH.jsonl" ]; then
  echo "снимок не создан — убираю дерево"
  cd "$ROOT" && git worktree remove "$WT" && git branch -D "$BRANCH"
  exit 0
fi
git add "docs/history/audit/$MONTH.jsonl"
git -c user.name="dsh-agent" -c user.email="agent@stratum.local" commit -q -m "chore(audit): snapshot $MONTH"
git push -q -u origin "$BRANCH"
node "$ROOT/scripts/gh-pr.mjs" --auto --title "chore(audit): snapshot $MONTH" --body "Автоматический месячный снимок аудит-лога за $MONTH (systemd-таймер audit-snapshot, scripts/audit-snapshot-run.sh). Файл: docs/history/audit/$MONTH.jsonl; исходник — docs/audit/$MONTH.jsonl (вне git)." 
echo "PR создан для $BRANCH"
