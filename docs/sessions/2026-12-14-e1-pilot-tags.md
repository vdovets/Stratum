---
topic: E1.1 — пилот dsh-tags
branch: feat/e1-pilot-tags-1
worktree: .worktrees/e1-pilot-tags-1
date: 2026-12-14
guards: логик 7, навигатор 8, методист 5
status: влито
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
`@stratum/tags` уже стоит в живом профиле с 08.12; E1.1 его не менял.
`docs/e1-pilot.md`: S0/S1/S2, install/disable/rollback/reset в изолированном web, `allowWrite:false` + отсутствующий `tokenFile`; права A–D.
## Проверки
`node --test infra/dsh-tags/test/*.test.mjs` — 13/13; `knowledge-map`; `links-check`; `pr-ready`.
## Открыто
закрыто: PR #753 влит 6d5022d; E1.1 остаётся todo в плане до E0.5.4; E1.2 не начат.
## Сомнения
Пилот с токеном/мостом; запись только при токене; проверить read-only.
## Приёмка
приёмка: 5 вопросов, до кода — inbox/acceptance/2026-12-14-e1-pilot-tags.md; после: 5/5 (docs-only)
## Публикация
6d5022d
долгов заведено: 0 / в очередь: 0
## Дифф
`docs/e1-pilot.md`, `docs/recon/registry.md`, `docs/recon/matrix.md`, карточка/active.
Простыми словами: выбираем первый модуль для E1 до его включения.
