---
topic: Зодчий — протокол, карта spiral-ui и страница портала
branch: docs/zodchy-mechanics-1
worktree: .worktrees/zodchy-mechanics-1
session: session-cc852837-403b-4c6e-bb1c-f94c2e9d29dc
pr: —
status: в работе
date: 2026-12-15
guards: логик 5, навигатор 8, методист 4
---
# Сессия 2026-12-15 — Зодчий
## Цель и контракт
Цель: протокол «Зодчий» на портале с выгрузкой; готово, когда страница `/mechanics.html` собрана, протокол и карта лежат в docs, проверки зелёные.
Контракт: один продукт L1 — spiral-ui, модулей L2 нет; код продукта не трогаем.
## План и сделано
1. дерево от origin/main — сделано; 2. протокол, карта, карточка, промт и скилл — сделаны; 3. выгрузка и страница портала — сделаны; 4. проверки — зелёные, PR — в работе.
5. портал (последний пункт): страница `/mechanics.html` и 5 файлов выгрузки; `portal-sync --check --base origin/main` — после коммита.
## Проверки
- `node scripts/registry-check.mjs` — 61 страница, 7 групп, цел; `catalog-check` — 44 записи; `portal-map-check` — 61 страница, все на месте.
- `node scripts/knowledge-map.mjs --check` — 278 строк на 278 документов; `links-check` — чисто; `check-secrets.sh` — чисто.
- сборка и тест портала на хосте из ветки: `portal built … 61 pages, v1.39.0`, `test_portal.py` — 61 страница, ссылки живые, JS — только tags; 5 файлов выгрузки в OUT.
- `portal-sync --check --base origin/main` — после коммита; `build.py` в контейнере не запускается (python3 нет).
## Открыто
- merge и выкладка — за владельцем; `portal-sync --check --base origin/main` после коммита.
- долгов заведено: 2 / в очередь: 0.
## Сомнения
- сборка проверена на хосте; в контейнере python3 нет, CI job `portal` подтвердит после PR.
- приёмка: 0 вопросов, до/после: требования владельца в чате до правок.
## Публикация
нет
## Дифф
- `docs/architecture/*` — протокол, карта, карточка, промт; `.agents/skills/zodchy/`.
- портал: `docs/portal/build.py`, `registry.json`, `catalog.json`, `CHANGELOG.md`.
- `docs/skills.md`, `docs/knowledge-map.md`, `docs/portal-map.md`, `docs/recon/registry.md`.
Простыми словами: у проекта появился писаный порядок, куда ставить идеи, и страница с ним.
