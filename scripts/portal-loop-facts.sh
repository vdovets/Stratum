#!/usr/bin/env bash
# Портал-цикл: детерминированный сбор фактов без ИИ (одеяло для недельной DSH-сессии).
# Пишет /tmp/portal-loop-facts-<дата>.md; диагноз и предложения — суждение (ИИ отдельно).
set -uo pipefail
cd /workspace
DATE="$(date +%F)"; OUT="/tmp/portal-loop-facts-$DATE.md"
run() { if [ -f "$1" ]; then shift; "$@" 2>&1 | head -30; else echo "нет файла: $1"; fi; }
{
  echo "# Факты портал-цикла $DATE (без ИИ)"
  echo "## git"; git status -sb 2>&1 | head -10; git log --oneline -3 2>&1
  echo "## preflight"; if [ -f scripts/preflight.sh ]; then bash scripts/preflight.sh 2>&1 | tail -10; else echo "нет scripts/preflight.sh"; fi
  echo "## state"; if [ -f scripts/state.mjs ]; then node scripts/state.mjs 2>&1 | head -30; else echo "нет scripts/state.mjs"; fi
  echo "## recon-run"; node scripts/recon-run.mjs --report 2>&1 | head -35
  echo "## links-check"; node scripts/links-check.mjs 2>&1 | tail -5
  echo "## incidents"; if [ -f docs/incidents.md ]; then grep -c "2026-12" docs/incidents.md; else echo 0; fi
  echo "## ledger open"; if [ -f inbox/duty/ledger.md ]; then node --input-type=module -e 'import fs from "node:fs"; import { ledgerStats } from "./scripts/lib/duty-ledger.mjs"; console.log(ledgerStats(fs.readFileSync("inbox/duty/ledger.md","utf8")).open)'; else echo 0; fi
  echo "## improvements"; node -e 'try{const j=JSON.parse(require("fs").readFileSync("docs/improvements.json","utf8"));console.log(Array.isArray(j)?j.length:(j.items?j.items.length:Object.keys(j).length))}catch{console.log("нет данных")}' 2>/dev/null
  echo "## отчёты portal-loop"; ls -t docs/reports/portal-loop/ 2>/dev/null | head -3
  echo "## сборка портала на хосте (команда для оператора/ИИ)"
  echo "ssh -p 2222 agent@82.23.177.216 'cd /srv/stratum/volume && PORTAL_OUT=/tmp/portal-loop python3 docs/portal/build.py'"
} > "$OUT"
echo "Факты портал-цикла: $OUT"
