#!/usr/bin/env bash
# Механическая часть GitHub-цикла без ИИ (systemd-таймер github-cycle, ежедневно):
# rules-check + github-audit --tg + pr-update-all --apply + collab-metrics → отчёт
# в тему «GitHub» и письмо [GH]. Предложения/обновление loop.md/improvements.json —
# суждение, в этот таймер не входят (при необходимости — отдельная мини-сессия).
set -uo pipefail
cd /workspace
DATE="$(date +%F)"
OUT="/tmp/github-report-$DATE.md"
{
  echo "# GitHub-цикл $DATE (без ИИ)"
  echo
  echo "## rules-check"
  node scripts/rules-check.mjs 2>&1 || true
  echo
  echo "## audit"
  node scripts/github-audit.mjs --tg 2>&1
  echo
  echo "## pr-update-all"
  node scripts/pr-update-all.mjs --apply 2>&1 || echo "(код: $?)"
  echo
  echo "## collab-metrics"
  node scripts/collab-metrics.mjs --json 2>&1 | head -c 3000
  echo
  echo "## contour-keeper"
  node scripts/contour-keeper.mjs --fix 2>&1 || echo "(код: $?)"
  echo
  echo "## live verify (плагины, API, ledger долгов)"
  node scripts/verify-stratum-live.mjs 2>&1 | tail -6 || true
} > "$OUT"
if node scripts/github-mail.mjs --file "$OUT" --subject "отчёт GitHub $DATE" --tag "[GH]" >/tmp/github-mail-$DATE.log 2>&1; then
  echo "GitHub-цикл: отчёт собран, письмо [GH] ушло ($OUT)"
else
  echo "GitHub-цикл: письмо не ушло — см. /tmp/github-mail-$DATE.log"; tail -2 /tmp/github-mail-$DATE.log; exit 1
fi
