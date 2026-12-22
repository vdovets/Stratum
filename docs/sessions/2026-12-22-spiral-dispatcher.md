---
topic: Диспетчерская: скелет менеджера сессий, вкладка вместо кнопки, чистка и бренд
branch: docs/e6-23-close-24
worktree: .worktrees/e6-23-close
pr: #1175
status: выложено
state: archived
last-touched: 2026-12-22
date: 2026-12-22
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — E6.23 закрыт: «Диспетчерская» в live, старый менеджер удалён, Spiral UI 0.12.0
долгов заведено: 0 / в очереди: 0
---
# Диспетчерская — 2026-12-22
## Цель и контракт
«Диспетчерская» — отдельная вкладка DSH на скелете менеджера сессий: очередь работ
(квоты, PR, заявки, вопросы, страж) + консоль сессий; `dsh-manage-session` удалён после live,
автопилот отключён; Spiral UI почищен от дублей и получил бренд «Математика внутри».
## Сделано
- `infra/dsh-spiral-dispatcher` 0.1.0 — форк `dsh-manage-session` 2.1.4 (MIT): весь хост/клиент скелета (архив, избранное, очистка, осмотр, перенос/переименование, настройки), личность `spiral-dispatcher`, панель «Диспетчерская», вкладка «Очередь» (read-only `/api/stratum-spiral-home/dispatcher`, «Обновить», фильтры, «Открыть сессию»).
- Spiral UI 0.12.0: кнопка «Диспетчерская» убрана из шапки; планетный знак и слоган «Математика внутри»; убраны пиктограммы-спирали, сервисные кнопки/быстрое меню, вкладки map/noai и каталог скиллов из «Твиков»; вкладок 22.
- `scripts/session-dispatcher.mjs`: автопилот `--run` отключён (код 2), код headless/запуска удалён; очередь/советы/долги/вопросы/триггеры сохранены.
- PR #1175 (squash 924d15db), #1176 (238c3fc1, изоляция API), #1177 (e9460ebd, автопилот off).
## Проверки
`node --test infra/dsh-spiral-dispatcher/test/*.test.mjs infra/spiral-home/test/*.test.mjs scripts/session-dispatcher.test.mjs` — 128/128 (6+110+12); live verify 22.12 00:06:26Z pub 401.
## Сомнения
Скелет сохранён как есть (очистка/удаление через корзину и tombstone, двухшаговое удаление); старые пути данных и namespace `manage-session` сохранены; соседние плагины скрыты CSS, их регистрации — отдельный слой.
## Live
- `GET /api/stratum-spiral-home/state` 200, version 0.12.0; `/i18n?lang=en` nav 22, Memory, Mathematics Inside; `/dispatcher` 200 ok true, works 5.
- `POST /spiral-dispatcher/api/session-catalog` 200 ok true, items 1203; favorites-list 200; health-status 200; старый `/manage-session/api/session-catalog` 405 (не 200).
- Профиль web: `@stratum/spiral-dispatcher` → `link:/root/.dsh/plugins-live/dsh-spiral-dispatcher`, bundle есть; `dsh-manage-session` удалён из зависимостей/bundles, каталог пакета убран; данные `manage-session` не тронуты.
- Бэкапы: Spiral UI 0.11.3 `.cache/backups/20261222-spiral-home-0120/spiral-home`; профиль `/root/.dsh/profile-backups/20261222-spiral-dispatcher-010`. Неудачные попытки выкладки откатывались автоматически; инцидент verify-скрипта записан в `inbox/duty/ledger.md` и истории.
## Публикация
924d15db
## Дифф
infra/dsh-spiral-dispatcher/*; infra/spiral-home/*; scripts/session-dispatcher.mjs(+test); docs/{history/2026-12-22-spiral-dispatcher.md,sessions/2026-12-22-spiral-dispatcher.md,portal/plugins.md,dsh-plugins.md,spiral-ui-plan.md,program/plan.json,recon/registry.md,recon/matrix.md,sessions/active.md,recon/inventory*}; inbox/duty/ledger.md.
## Долги
- нет; проверено: агент 2026-12-22, тесты 128/128, live verify ok (state 0.12.0, catalog 1203, old 405).
Простыми словами: старый менеджер сессий стал отдельной вкладкой «Диспетчерская» с очередью работ и консолью сессий; в Spiral UI больше нет кнопки в шапке, лишних кнопок и дублирующих вкладок, зато есть планета и «Математика внутри»; автопилот отключён, всё опасное — вручную.
Без ИИ: копирование скелета, патчи, тесты, выкладка и live-проверка — скриптами (0 токенов модели); ИИ — на анализ и решения о чистке/бренде.
