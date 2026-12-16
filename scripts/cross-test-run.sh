#!/usr/bin/env bash
# Кросс-тест без ИИ (systemd-таймер cross-test, воскресенье 10:00-по-хосту):
# rerun отчёта + письмо + Telegram. Диагноз/решения по waivers — суждение (вне таймера).
set -uo pipefail
cd /workspace
node scripts/recon-run.mjs --report > /tmp/cross-test-run.log 2>&1; RC=$?
tail -20 /tmp/cross-test-run.log
node scripts/recon-mail.mjs > /tmp/cross-test-mail.log 2>&1 || echo "почта: см. /tmp/cross-test-mail.log"
node scripts/recon-tg.mjs > /tmp/cross-test-tg.log 2>&1 || echo "TG: см. /tmp/cross-test-tg.log"
echo "Кросс-тест: отчёт собран (код rerun: $RC), письмо и TG отправлены"
exit 0
