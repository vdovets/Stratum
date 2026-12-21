# E6.3 — Сервисные кнопки и быстрое меню (2026-12-21)

## Что сделано
- Spiral UI 0.11.1: в шапке сервисные кнопки «Память/Финансы/Проверки» (`data-spiral-service-buttons`, role=group, aria-label «Сервисные кнопки», aria-current, title); левое быстрое меню «Обзор/Задачи/Портал/Журнал/Твики» (`data-spiral-quick-menu`, nav aria-label «Быстрое меню», className `spiral-quick-menu`, float-left, скрытие ≤980px, focus-visible). Кнопки и меню не дублируют цели; только существующий `setTab`, без новых fetch/запросов.
- Доступность/фокус: нативные button, aria-label/aria-current, focus-visible outline (CSS в `stratum-only-spiral-menu`), title-подсказки; статическая проверка тестами.
- Тесты: `infra/spiral-home/test/spiral-home.test.mjs` — новая проверка service buttons/quick menu (ARIA, focus-visible, aria-current, fetch-счётчик 11 не вырос); Spiral UI 105/105, finance core 10/10, scripts 8/8 — всего 123/123; версия 0.11.1 в тестах finance/memory/noai/state.
- Документы: `docs/portal/plugins.md` (секция E6.3, 0.11.1 в PR), `docs/dsh-plugins.md` (0.11.1 в PR), `docs/spiral-ui-plan.md` (E6.3 в PR), `docs/program/plan.json` (E6.3 doing; current E6.3, next E6.4), карточка `docs/sessions/2026-12-21-service-buttons.md`; каталоги/active/инвентарь.

## Как проверить
`node --test infra/spiral-home/test/*.test.mjs` (105/105); `node --test infra/spiral-finance/test/finance.test.mjs scripts/finance-prices-update.test.mjs scripts/finance-export.test.mjs` (18/18); grep токенов в `infra/spiral-home/client.js`; live после рестарта 0.11.1: `.cache/dsh-restart-0111-status.json` ok, verify-spiral-0111 ok, GET /state 200, токены `data-spiral-service-buttons`/`data-spiral-quick-menu` есть в client.

## Откат
Код/UI — revert PR + бэкап Spiral UI 0.11.0 (`.cache/backups/20261221-spiral-home-0111/spiral-home`) и рестарт DSH; профиль/расписание/ключи не менялись; новых запросов/маршрутов нет.

## Сомнения
Левое меню — float-left, не жёсткая grid-перестройка; на ≤980px скрыто (верхние сервисные кнопки остаются); ARIA/focus проверены статически тестами, без браузерного скриншота; верхние кнопки и меню не дублируют цели между собой (верх: Память/Финансы/Проверки; меню: Обзор/Задачи/Портал/Журнал/Твики), но обе группы — навигационные ярлыки к существующим вкладкам; новых запросов нет (только setTab).

## Выложено 21.12
- PR https://github.com/vdovets/Stratum/pull/1168 влит: squash `868a5c93`; Spiral UI 0.11.1 в live; бэкап 0.11.0 — `.cache/backups/20261221-spiral-home-0111/spiral-home`; рестарт DSH: `.cache/dsh-restart-0111-status.json` → `{"ok":true,"ts":"2026-12-21T17:34:45Z","version":"0.11.1","pub":"401"}`; `.cache/dsh-restart-0111.log` — verify ok; verify-spiral-0111 ok (токены data-spiral-service-buttons, data-spiral-quick-menu, «Быстрое меню», «Сервисные кнопки»); GET /api/stratum-spiral-home/state 200: version 0.11.1, ok true; в живом client — 4 совпадения токенов; тесты Spiral 105/105 + finance 10/10 + scripts 8/8 = 123/123.
- Откат: восстановить Spiral UI 0.11.0 из `.cache/backups/20261221-spiral-home-0111/spiral-home` и рестарт DSH; новых маршрутов/запросов/секретов нет; профиль не менялся.
