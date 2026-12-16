---
topic: Память Spiral — границы и пилот маячков
branch: docs/spiral-memory-1
worktree: .worktrees/spiral-memory-1
pr: —
status: в работе
date: 2026-12-16
guards: pending
приёмка: 7 вопросов, написаны до первого коммита — inbox/acceptance/2026-12-16-spiral-memory.md
долгов заведено: 0 / в очередь: 0
---
# Сессия 2026-12-16 — память Spiral: границы и пилот маячков
## Цель и контракт
Цель: закрепить границы памяти Spiral и маячков; Аватар отложен. Контракт: ADR 0025 (предложено), beacons/промты/карта обновлены, только docs; без кода, плагинов, схем, порогов и правок plan.json.
## План
1. Прочитать handoff и ТЗ, preflight, заявка путей — done
2. ADR 0025, beacons, avatar-1, index, карта — done
3. Проверки, стражи, карточка, PR — в работе
4. Портал: продуктовых правок нет
## Сделано
- `docs/decisions/0025-memory-layers-beacons-pilot.md` — «предложено владельцу»: публичная память работает, маячки — пилот (математика/пороги заморожены, «доля: н/д»), Аватар отложен, новых плагинов/экранов/схем/авто нет.
- `docs/spiral/beacons.md` — пилот предложен, ждёт «да», журнал пуст (0 строк), ограничения; `docs/prompts/avatar-1.md` и `docs/prompts/index.md` — «ОТЛОЖЕНО — не запускать без отдельного решения владельца; см. ADR 0025» (промт не тронут).
- `docs/knowledge-map.md` — через `knowledge-map.mjs --write` (+1 строка, 300/300); `docs/program/plan.json` не менялся; кода/профилей/`var/avatar/`/плагинов/схем/порогов нет.
## Проверки
- `knowledge-map --check` — 300/300; `links-check` — чисто (844 файла); `check-secrets` — чисто; `portal-sync --check --base origin/main` — продуктовых правок нет; все exit 0.
- `node scripts/beacons.mjs report` — «маячков нет» (журнал пуст, 0 строк).
## Открыто
- Решения владельцу: принять ADR 0025? запустить 2-недельный пилот маячков? возвращаться к Аватару?
- долгов заведено: 0 / в очередь: 0.
## Сомнения
- `docs/knowledge-map.md` заявлен параллельной сессией (maps-auto-refresh); взят через `--write` (+1 строка), руками не правили; соседней сессии отправлена заметка.
- приёмка: 7 вопросов, файл вне git.
## Публикация
нет
## Дифф
- docs/decisions/0025-memory-layers-beacons-pilot.md, docs/spiral/beacons.md, docs/prompts/avatar-1.md, docs/prompts/index.md, docs/knowledge-map.md, docs/sessions/2026-12-16-spiral-memory.md.
Простыми словами: границы закреплены в ADR, Аватар помечен «отложено», пилот маячков ждёт решения владельца; кода и плагинов нет.
