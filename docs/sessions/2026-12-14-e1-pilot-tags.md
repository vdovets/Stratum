---
topic: E1.1 — пилот dsh-tags
branch: feat/e1-pilot-tags-1
worktree: .worktrees/e1-pilot-tags-1
date: 2026-12-14
guards: не запускались
status: в работе
---
## Цель
Выбрать и описать пилотный модуль для E1: dsh-tags; без установки в живой профиль.
## Контракт
E1.1 — выбор и описание, не реализация E1.2. Живой профиль не меняется.
E0.5.4 ждёт первый ночной canary; его не выдаём за закрытый.
## План
1) осмотреть dsh-tags и тесты — done (13/13); 2) критерии install/disable/rollback/reset — done;
3) док `docs/e1-pilot.md` и карточка — done; 4) PR, стражи, портал — в работе.
## Сделано
`@stratum/tags` 0.1.0 выбран: 13 тестов, host-прокси `/api/stratum-tags/*`, client-слот; без токена read-only.
`docs/e1-pilot.md`: шаги install/disable/rollback/reset, права A–D, границы; E1.2 ждёт E0.5.4 и «да».
## Проверки
`node --test infra/dsh-tags/test/*.test.mjs` — 13/13; `knowledge-map`; `links-check`; `pr-ready`.
## Открыто
E1.2 install/disable/rollback/reset — после E0.5.4; живой профиль не трогать.
## Сомнения
Пилот с токеном/мостом; запись только при токене; проверить read-only.
## Приёмка
приёмка: 5 вопросов, до кода — inbox/acceptance/2026-12-14-e1-pilot-tags.md
## Публикация
нет
долгов заведено: 0 / в очередь: 0
## Дифф
`docs/e1-pilot.md`, `docs/program/plan.json`, карточка/active.
Простыми словами: выбираем первый модуль для E1 до его включения.
