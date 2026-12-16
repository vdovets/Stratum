---
topic: вкладка «Скрипты», каталог всех скриптов и выключатели
branch: feat/scripts-catalog-switches-1216
worktree: .worktrees/scripts-catalog-switches-1216
pr: —
status: в работе
date: 2026-12-16
guards: логик 1, навигатор 1, методист 1
---
# Сессия 2026-12-16 — вкладка скриптов и выключатели
## Цель и контракт
Цель: вкладка всех скриптов с реальными вкл/выкл для операционных + глобальное правило OCR/JS/read_image.
Контракт: каталог всех файлов scripts/; выключатели таймеров/админ-операций/уведомлений; тесты/стражи всегда включены; правило — docs/AGENTS/global AGENTS/снимок, страж обновлён.
## План
1. изучить портал/скрипты, DSH-плагины и способ пересборки образа — done
2. вкладка «Все скрипты» + реестр + 24 выключателя + API/nginx — done
3. глобальное правило OCR/JS/read_image — done (global AGENTS, snapshot, docs, guard)
4. runtime-барьер vision и пересборка образа DSH с OCR — в работе (следующий PR)
5. точка сборки: карты, снимки, история, карточка, ledger, проверки — в работе
6. портал core: PR/ревью, выкладка, live-проверка, уборка — в работе
## Сделано
- `docs/scripts/registry.json` (321 скрипт, 24 выключателя), `docs/scripts/switches.json`, `scripts/scripts-catalog.mjs` + тест, `maps-sync` 4/4.
- `scripts/lib/script-switch.mjs` + тест; `run.sh` проверяет `timer:<id>`; deploy/install-ocr/recon-tg/recon-mail проверяют выключатели.
- Страница `/scripts.html` (`docs/portal/scripts_page.py`), API `scripts-api.js`, маршруты nginx, `test_portal` JS_PAGES.
- Глобальный AGENTS обновлён (бэкап `AGENTS.md.bak-20261216-vision-rule`), снимок/док R-26 и страж — `read_image`/`tesseract`.
- Портал 1.44.0, инструментов 21, операций 26, страниц 66; карты/снимки/DC-120.
## Проверки
- node scripts/maps-sync.mjs --check → 4/4; тесты scripts-catalog/switch/maps/software — 9/9; tgbridge scripts-api — 2/2; сборка портала на хосте + test_portal — зелёные; one-gate/pr-ready/check-secrets/links — после снимков.
## Открыто
- PR/merge; выкладка портала 1.44.0 + API моста + nginx (пересоздать portal); ревью.
- PR2: `@stratum/vision-guard` и образ `stratum/dsh` с tesseract (активация — тихое окно).
- долгов заведено: 1 / в очередь: 1.
## Сомнения
- runtime-барьер vision ещё не в этом PR: правило и страж уже обновлены, плагин — следующий PR.
- приёмка: 0 вопросов; носители inbox/acceptance/2026-12-16-scripts-catalog-switches-1216.md и vision-guard-image-1216.md (до кода).
## Публикация
нет
## Дифф
- scripts/scripts-catalog.*, scripts/scripts-switch.*, scripts/lib/script-switch.mjs, scripts/maps-sync.*, scripts/install-ocr.sh, scripts/deploy-tgbridge.sh, scripts/recon-tg.mjs, scripts/recon-mail.mjs, infra/reglament/run.sh, infra/portal/nginx.conf, projects/tgbridge/src/features/scripts-api.js, approvals.js, test scripts-api, docs/scripts/, docs/portal/, docs/no-ai-first.md, AGENTS.md, docs/agents-global.md, docs/admin-scripts.md, docs/tools/registry.json, docs/history, docs/sessions, docs/recon.
Простыми словами: скрипты теперь видны все на одной вкладке, операционные можно включать и выключать из портала, а правило «сначала софт» стало громче.
