---
topic: Долг S-2026-12-0112 — guard-facts видит рабочее дерево; промт итогов пилота маячков
branch: fix/guard-facts-worktree-1
worktree: .worktrees/guard-facts-worktree-1
pr: —
status: в работе
date: 2026-12-16
guards: логик 3, навигатор 2, методист 1
приёмка: 6 вопросов, написаны до первого коммита — inbox/acceptance/2026-12-16-guard-facts-worktree.md
долгов заведено: 0 / в очередь: 0
---
# Сессия 2026-12-16 — guard-facts и промт итогов пилота
## Цель и контракт
Цель: закрыть S-2026-12-0112 и написать промт сессии итогов пилота маячков. Контракт: правка guard-facts + тест; промт/docs; без новых плагинов/схем/порогов/Аватара и plan.json.
## План
1. Проверить долг и заявки — done
2. guard-facts: рабочее дерево + untracked, тест — done
3. Промт итогов пилота + index — done
4. Инцидент fixed, карточка, проверки, стражи, PR — в работе
5. Портал: продуктовых правок нет
## Сделано
- `scripts/guard-facts.mjs` — `factsDiffStat`: коммиты ветки + рабочее дерево + untracked, без fallback `HEAD~1..HEAD`; тест в `scripts/guard-facts.test.mjs` (3/3); описание в `docs/guard-scripts.md` обновлено.
- `docs/prompts/beacons-pilot-results-1.md` — промт новой сессии «Итоги пилота маячков» (после 30.12.2026 или 20 строк; report, отчёт, решение владельцу); строка в `docs/prompts/index.md`.
- `docs/knowledge-map.md` — через `--write` (+1 строка, 301/301); `docs/backlog.md`, `docs/program/plan.json` не менялись.
- `docs/spiral/incidents/2026-12.jsonl` — S-2026-12-0112 → fixed (PR #942).
## Проверки
- `node --test scripts/guard-facts.test.mjs` — 3/3; `knowledge-map --check` — 301/301; `links-check`, `check-secrets`, `portal-sync`, `maps-sync`, `sessions-index`, `inventory`, `releases` — зелёные.
- `node scripts/beacons.mjs report` — «маячков нет» (0 строк).
## Открыто
- `docs/backlog.md:8` P3 (пересчёт чисел после ребейза) — не входил в выбранный пункт 1; остаётся открытым.
- `docs/knowledge-map.md:229` строка 0025 — устаревший заголовок; соседней сессии отправлена заметка (и про +1 строку промта).
- долгов заведено: 0 / в очередь: 0.
## Сомнения
- Соседняя сессия держит `docs/knowledge-map.md`, `docs/sessions/active.md`, `docs/recon/`, `docs/portal/`; `knowledge-map` взят через `--write` (+1 строка), active/inventory пересобраны механически, в `portal/catalog.json` добавлена обязательная запись промта; заметка отправлена.
- приёмка: 6 вопросов, файл вне git.
## Публикация
нет
## Дифф
- scripts/guard-facts.mjs, scripts/guard-facts.test.mjs, docs/guard-scripts.md, docs/prompts/beacons-pilot-results-1.md, docs/prompts/index.md, docs/knowledge-map.md, docs/portal/catalog.json, docs/spiral/incidents/2026-12.jsonl, docs/sessions/2026-12-16-guard-facts-worktree.md, docs/sessions/active.md, docs/recon/inventory.*.
Простыми словами: факты стражей теперь видят рабочее дерево, а для итогов пилота маячков готов отдельный промт.
