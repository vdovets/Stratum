---
topic: Память Spiral — «да» владельца: пилот маячков и Аватар отдельной сессией
branch: docs/spiral-memory-owner-yes-1
worktree: .worktrees/spiral-memory-owner-yes-1
pr: —
status: в работе
date: 2026-12-16
guards: логик 3, навигатор 5, методист 2
приёмка: 6 вопросов, написаны до первого коммита — inbox/acceptance/2026-12-16-spiral-memory-owner-yes.md
долгов заведено: 1 / в очередь: 1
---
# Сессия 2026-12-16 — память Spiral: решение владельца
## Цель и контракт
Цель: записать «да» владельца — ADR 0025 принят, пилот маячков запущен, Аватар отдельной сессией. Контракт: только docs; без кода/плагинов/схем/порогов/projects/avatar/var/avatar и без правок plan.json.
## План
1. Проверить ADR/beacons/промт и заявки — done
2. ADR 0025: статус «принято», пилот запущен, Аватар отдельной сессией — done
3. beacons.md, avatar-1.md, index.md — done; `knowledge-map --check` — ок (карта не менялась)
4. Проверки, стражи, карточка, PR — в работе
5. Портал: продуктовых правок нет
## Сделано
- `docs/decisions/0025-memory-layers-beacons-pilot.md` — статус «принято» (решение владельца 2026-12-16); пилот запущен с 16.12.2026 до 20 строк или 2 недель (до 30.12.2026); Аватар — отдельной сессией по промту.
- `docs/spiral/beacons.md` — статус «пилот идёт»; записей в журнале нет (0 строк); математика/пороги заморожены до итогов.
- `docs/prompts/avatar-1.md` и `docs/prompts/index.md` — «Разрешено отдельной сессией — решение владельца 2026-12-16; см. ADR 0025»; текст промта не переписан.
- `docs/knowledge-map.md` не менялась (`--check` 300/300); новая карточка карту не затронула; `docs/program/plan.json` не менялся.
## Проверки
- `node scripts/knowledge-map.mjs --check`; `links-check`; `check-secrets`; `portal-sync --check --base origin/main`; `maps-sync --check`; `sessions-index --check`; `inventory --check`; `releases --check` — зелёные.
- `node scripts/beacons.mjs report` — «маячков нет» (0 строк).
## Открыто
- Аватар — отдельная сессия по `docs/prompts/avatar-1.md`; в этой сессии не запускать.
- Пилот маячков: итог 2026-12-30 или 20 строк — решение «продолжать/закрыть».
- долгов заведено: 1 / в очередь: 1 (S-2026-12-0112).
## Сомнения
- Соседняя сессия держит `docs/knowledge-map.md`, `docs/sessions/active.md`, `docs/recon/`; генерируемые active/inventory пересобраны механически, отправлена заметка; строка 0025 в карте устарела — передано ей.
- приёмка: 6 вопросов, файл вне git.
## Публикация
нет
## Дифф
- docs/decisions/0025-memory-layers-beacons-pilot.md, docs/spiral/beacons.md, docs/prompts/avatar-1.md, docs/prompts/index.md, docs/sessions/2026-12-16-spiral-memory-owner-yes.md, docs/sessions/active.md, docs/recon/inventory.*, docs/spiral/incidents/2026-12.jsonl.
Простыми словами: решения владельца записаны: пилот маячков пошёл, Аватар ждёт отдельной сессии; кода и плагинов нет.
