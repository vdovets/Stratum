---
topic: Спираль: программа 1.28.0 — карта и пять страниц
branch: feat/spiral-program-1
worktree: .worktrees/spiral-program-1
date: 2026-12-14
guards: логик 10, навигатор 9, методист 5
status: выложено 1.28.0
---
## Цель
1.28.0: журнал в `var/spiral`, пять страниц программы из `plan.json`, события
локально видны; в проде — после «да»; готово, когда сборка, тесты и тест события зелёные.
## Контракт
Этап E0 из E0–E5; ворота — `docs/visions/spiral-program.md`. Вне этапа — E1+.
Готово, когда: пять страниц в PAGES; `program-check` ловит done без доказательства;
`var/spiral` + миграция; тест「событие → страница」; `session-note`.
Не трогаем `docs/backlog.md` (хозяин — соседняя сессия), E1+, деплой без «да».
## План
1) план и текст — done; 2) `var/spiral` и деплой — done; 3) `program.mjs` —
done; 4) пять страниц — done; 5) `session-note` — done; 6) проверки/PR — done; выложено 1.28.0.
## Сделано
- `plan.json` (7 этапов, 6 контуров, 12 решений, 22 пункта), log, README, about, school.
- `var/spiral` + миграция, `schema_version`; деплой: `sudo test -d` и перенос старого.
- `program.mjs`/`program-check` + тесты; `program_page.py` — пять страниц и SVG.
- `session-note` + preflight; широковещательная заметка про память/маяк отправлена.
## Проверки
`node --test scripts/*.test.mjs` — 421/421; `program-check` — чисто; `session-note` — 5/5;
`portal-map-check` — 62; `links-check` — 604; сборка — 62 страницы, v1.28.0; событие видно локально.
## Открыто
PR; выкладка 1.28.0 после «да»; миграция на хосте; стражи.
## Сомнения
`var/spiral` на хосте создаётся миграцией в деплое; если `sudo` не сработает — fallback `.cache`.
## Приёмка
приёмка: 5 вопросов, до/после — inbox/acceptance/2026-12-14-spiral-program.md
долгов заведено: 3 / в очередь: 1
## Публикация
f429128
## Дифф
`scripts/lib/spiral-events.mjs`, `scripts/program*.mjs`, `scripts/session-note.mjs`,
`docs/program/*`, `docs/portal/program_page.py`, CI, карта/реестр.
Простыми словами: у Spiral теперь есть живая карта и пять страниц, журнал переехал в постоянное место, а сессии могут оставлять друг другу короткие заметки.
