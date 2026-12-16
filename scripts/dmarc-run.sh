#!/usr/bin/env bash
# DMARC stratum.is без ИИ (одноразовый таймер 26.12): поиск отчётов в ящике через шлюз,
# разбор scripts/dmarc-check.mjs, письмо на stratum@stratum.is. DNS не меняет.
set -uo pipefail
cd /workspace
DIR=/tmp/dmarc-reports
OUT="/tmp/dmarc-report-$(date +%F).md"
rm -rf "$DIR"; mkdir -p "$DIR"
node scripts/dmarc-fetch.mjs "$DIR" > /tmp/dmarc-fetch.log 2>&1 || echo "fetch: код $?"
{
  echo "# DMARC stratum.is $(date +%F) — наблюдение (без ИИ)"
  echo
  echo "## Поиск отчётов в ящике stratum@stratum.is (с 12.12.2026)"
  cat /tmp/dmarc-fetch.log 2>/dev/null
  echo
  echo "## Разбор"
  if ls "$DIR"/* >/dev/null 2>&1; then node scripts/dmarc-check.mjs "$DIR"; else echo "отчётов не найдено (проверить rua=mailto:stratum@stratum.is в DNS и доставку почты)"; fi
  echo
  echo "## Что дальше"
  echo "- если чужих/проваливающих источников нет — предложить владельцу перейти p=none -> p=quarantine (сначала pct=25); DNS не менять без «да» владельца;"
  echo "- если отчётов нет — политика p=none остаётся, проверить rua/MX и повторить позже."
} > "$OUT"
node scripts/github-mail.mjs --to stratum@stratum.is --tag "[DMARC]" --file "$OUT" --subject "DMARC stratum.is $(date +%F): отчёт" > /tmp/dmarc-mail.log 2>&1 || echo "письмо не ушло: см. /tmp/dmarc-mail.log"
echo "DMARC: отчёт $OUT"
