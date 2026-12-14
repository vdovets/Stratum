---
topic: E1.3 — классы действий dsh-tags
branch: feat/e1-tags-actions-1
worktree: .worktrees/e1-tags-actions-1
date: 2026-12-14
guards: логик 6, навигатор 8, методист 4
status: влито
---
## Цель
Добавить @stratum/tags манифест A–D и классификатор: A/B без «да» с журналом,
C/D только с ownerApproved; проверить тестом, не меняя живой профиль.
## Контракт
Меняется только пакет infra/dsh-tags и docs; мост/токен/живой профиль не трогаем.
Классификация — чистая функция; runtime-approval для E2, не подменяем.
## План
1) манифест actions.json — done; 2) классификатор/экспорт — done;
3) тесты A–D/отказ — done (18/18); 4) docs/версия/PR/стражи — в работе.
## Сделано
`actions.json` (A–D, 7 действий) + `actions.js` (`classifyAction`, `decideAction`); A/B без «да» с флагом journal=true; C/D только ownerApproved=true; версия 0.1.1 и прокси-ответ 0.1.1; README/CHANGELOG. Есть `appendJournal` (файл задаёт вызывающий) и `authorizeAction`; runtime-approval/живой писатель пути — E2.2.
## Проверки
`node --test infra/dsh-tags/test/*.test.mjs` — 20/20; `portal-sync` — продуктовых правок нет; `pr-ready`.
## Открыто
PR (draft), стражи; живой профиль не трогать; E1.3 не закрыт: runtime-approval и живой писатель журнала — E2.2.
## Сомнения
Классификатор не должен выглядеть как enforcement HTTP-записи; это контракт.
## Приёмка
приёмка: 5 вопросов, до кода — inbox/acceptance/2026-12-14-e1-tags-actions.md; после: 5/5 для контракта; журнал/runtime — E2.2
## Публикация
7ec2501
долгов заведено: 0 / в очередь: 0
## Дифф
`infra/dsh-tags/actions.json`, `actions.js`, `test/actions.test.mjs`, `index.js`, `proxy.test.mjs`, `package.json`, README/CHANGELOG, `docs/dsh-plugins.md`, `docs/program/plan.json`, карточка.
Простыми словами: учим модуль заранее объявлять, что можно делать без спроса и что только с «да».
