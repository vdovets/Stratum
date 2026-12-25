# Портал 1.48.3 — 25.12.2026: пульс на странице цикла и глубокий прогон

## Что
- PR #1295 (f778aaa7): глубокий прогон «Портал-цикла» в чистом worktree; `portal-loop.html` показывает `pulse.last`/`pulse.next` (`id=pulse`), тест в `test_portal.py`; state `last_run=2026-12-25T10:45+03:00`, `next_run=2026-12-27T10:00+03:00`, отчёт `docs/reports/portal-loop/2026-12-25.md`; версия портала 1.48.3 (включая ранее перенесённые vscode/crypto).
- PR #1296 (6f71b236): daily portal-pulse обновил `pulse.last/next` на 25.12 10:52 и починил снимки inventory/releases в самом скрипте.
- PR #1297 (084c744d): фильтр «Долги» в поповере «Диспетчерская» Spiral UI (те же карточки из ledger); серверная версия 0.22.1 не менялась.

## Где видно и как проверить
- `https://core.offlinenet.io/portal-loop.html` (за Access List, норма 401 снаружи); внутри контейнера `portal`: `meta build-version 1.48.3`, блок `id=pulse` → «Пульс: последний 25.12 10:52 · следующий 26.12 10:52», «Последний прогон 25.12 10:45», «следующий 27.12 10:00».
- Смоук: `/index`, `/sitemap`, `/recon`, `/improvements`, `/portal-loop` — 200 и `<title>`; `portal-live-check --internal` — 3×200.
- В Spiral UI обновить страницу (Ctrl+F5): в поповере «Диспетчерская» фильтр «Долги»; в боковой панели «Диспетчерская» вкладка «Долги» (Dispatcher 0.2.7).

## Откат
- Портал: `git revert` PR #1295 (или вернуть `VERSION` 1.48.2 и `loop_page.py` без блока pulse), затем `bash scripts/deploy-tgbridge.sh --portal-only --allow-same-version`; бэкап HTML — `html.bak-*` из выкладки, лог `/opt/stacks/journal/deploys.jsonl`.
- Данные прогона: `docs/recon/loop/state.json` и отчёт; при откате вернуть из git.
- Spiral UI: `git revert` #1297; клиент обновится после перезагрузки страницы без рестарта DSH.
