---
topic: P3 — счёт ссылок в guard-facts и проверка строки 0025 в карте
branch: fix/guard-facts-links-1
worktree: .worktrees/guard-facts-links-1
pr: —
status: в работе
date: 2026-12-16
guards: логик 0, навигатор 3, методист 2
приёмка: 5 вопросов, написаны до первого коммита — inbox/acceptance/2026-12-16-guard-facts-links.md
долгов заведено: 0 / в очередь: 0
---
# Сессия 2026-12-16 — P3 guard-facts и карта знаний
## Цель и контракт
Цель: закрыть P3 (пересчёт чисел проверок после ребейза, счёт ссылок в guard-facts) и проверить строку 0025 в карте знаний. Контракт: правка guard-facts+тест+docs; без новых плагинов/схем/порогов/Аватара и plan.json.
## План
1. Проверить P3, строку 0025 и заявки — done
2. guard-facts: счёт ссылок + тест — done
3. Закрыть P3 в бэклоге; карта знаний — проверена — done
4. Проверки, стражи, карточка, PR — в работе
5. Портал: продуктовых правок нет
## Сделано
- `scripts/guard-facts.mjs` — `linksCount`: строка «ссылки (links-check)» показывает счёт файлов (например, «зелёные (N файлов)»); тест в `scripts/guard-facts.test.mjs` (4/4); описание в `docs/guard-scripts.md`.
- `docs/backlog.md` — P3 про пересчёт чисел закрыт: guard-facts печатает счёт ссылок (4/4), карточки — команда + exit 0; заявка соседа учтена заметкой.
- `docs/knowledge-map.md:229` — проверено: строка ADR 0025 всё ещё «предлагается владельцу», карта под заявкой соседней сессии; заметка отправлена, не правил; инцидент S-2026-12-0113 (слепая проверка разделов).
- `docs/portal/releases.json` — пересобран (тег portal-v1.43.3); `docs/program/plan.json` не менялся.
## Проверки
- `node --test scripts/guard-facts.test.mjs` — 4/4.
- `knowledge-map --check`, `links-check`, `check-secrets`, `portal-sync`, `maps-sync`, `sessions-index`, `inventory`, `releases` — зелёные.
- `node scripts/beacons.mjs report` — «маячков нет» (0 строк).
## Открыто
- P3 — закрыт (после записи); строка 0025 в карте ждёт соседнюю сессию.
- долгов заведено: 0 / в очередь: 0.
## Сомнения
- `docs/backlog.md`, `docs/knowledge-map.md`, `docs/sessions/active.md`, `docs/recon/`, `docs/portal/` заявлены соседними сессиями; backlog закрыт с заметкой, active/inventory/releases пересобраны механически, карту не трогали; заметки отправлены.
- приёмка: 5 вопросов, файл вне git.
## Публикация
нет
## Дифф
- scripts/guard-facts.mjs, scripts/guard-facts.test.mjs, docs/guard-scripts.md, docs/backlog.md, docs/portal/releases.json, docs/spiral/incidents/2026-12.jsonl, docs/sessions/2026-12-16-guard-facts-links.md, docs/sessions/active.md, docs/recon/inventory.*.
Простыми словами: факты стражей теперь показывают счёт ссылок, P3 закрыт; строка 0025 в карте всё ещё ждёт соседнюю сессию.
