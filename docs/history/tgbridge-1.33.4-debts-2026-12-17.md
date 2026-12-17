# tgbridge 1.33.4: закрытие долгов сессии 09.12 (2026-12-17)

Тема 09.12 (группы по областям + инструменты Telegram) закрыта; ниже — что
сделано по её шести долгам в этой итерации (PR ветки `feat/tgbridge-debts-1`).

## Сделано (1.33.4)

- **Инлайн для viewer.** `src/features/inline.js`: для viewer темы фильтруются по
  членству в чате (`getChatMember`, кэш 10 минут на пару пользователь+чат, ошибка
  = «не состоит», fail closed); владелец видит все. Тест `test/inline.test.js`.
- **429 vs права.** `syncFailureText()` в `src/handlers.js`: кнопка «Создать темы»
  различает лимит Telegram (429/retry_after), отсутствие прав и прочее. Тест
  `test/handlers.test.js`.
- **Теги.** `tags.refreshNames()` — ленивое обновление `state.tagNames` в
  `/tag_access` (TTL 10 минут на id); `tags.pruneRegistry()` после `/untag`
  удаляет из `state.tagRegistry` темы с `count 0`. Тест `test/tags.test.js`.
- **Цвета готовых тем** — закрыто как ограничение Bot API: `editForumTopic` не
  меняет `icon_color` (только `icon_custom_emoji_id`); см. `docs/telegram-tools.md` §3.

## Вторая часть (1.33.5, PR ветки `fix/tgbridge-debts-2`)

- **Push: кнопка «Открыть сессию»** (`@stratum/push` 0.1.2) — Web Push `actions` в
  уведомлениях хода, подтверждения, вопроса, фонового задания и ошибки инструмента
  + `notificationclick` в service worker; iOS действия не показывает (тап работает).
  «Отменить» из уведомления сознательно не делается (нужен защищённый endpoint;
  отмена есть в вебе/боте). Тесты `infra/dsh-push/test/messages.test.mjs` (36/36).
- **Теги — остаток:** `tag-index.entries()` и один проход `/find` по памяти вместо
  10 страниц `list()`; `lib/format.js` (`stamp`, `messageUrl`), копии в пяти
  файлах убраны. Тест `test/format.test.js`, `npm run verify` — 692/692.
- **Цвета готовых тем** — ограничение Bot API (закрыто в 1.33.4).

## Осталось открытым (в `docs/backlog.md`)

- P2 Живая привязка Test2: web→tg не видно в теме (17.12: привязка активна,
  зеркало веба у других сессий работает; в логах одна транзиентная ошибка
  WebSocket у Test2; нужен один реальный ответ из веба в Test2).

## Проверки

`npm run verify` — 692/692; `check-branch` — 1.33.5 без ошибок (тег поставит
деплой); `links-check`, `portal-claims`, `inventory`, `releases`, `sessions-index` —
зелёные. Деплой — после «да» владельца; полигон `tgbridge-test` — в той же выкладке.

## Связь с цепочкой (найдено 17.12)

- **ТЗ имён в Telegram:** `docs/prompts/bot-workspaces-1.md` (рабочее пространство = группа,
  сессия = тема, имя `<WorkSpace> · <задача>`, `/ws`, `/ws_new`, архив с окном 5 минут) и
  `docs/sessions/2026-12-14-session-folders.md` (папка DSH = проект Plane, тема TG =
  `workspace · папка · имя`, имя сессии = имя задачи). Правила — `docs/planedhs.md` §3.5.
- **Plane-синхронизация:** `scripts/plane-engine.mjs` + `scripts/plane-reconcile.mjs`
  (группа ↔ WorkSpace, тема ↔ задача, архив ↔ статус, окно 5 минут).
- **Окно вопросов/подтверждений:** `docs/questions.md` (`@stratum/question-telegram`) и
  `docs/approvals.md` (`@stratum/approval-telegram` 0.3.0) — карточка в вебе/PWA и в теме
  Telegram одновременно, отвечает первый, второй канал гаснет («⚠️ Ответ дан в вебе» /
  «⚠️ Решение принято в вебе»), ход продолжается штатно; `/health` → `approvals.open`,
  `questions.open`.
- **Открытая сессия тестового полигона:** `docs/sessions/2026-12-16-l4-live.md` (L4 живой
  прогон `tgbridge-test`, 74 PASS; остались AI-чаты, вложения, биндинги/архив, меню тем).

## Выложено (2026-12-17)

- Прод — **1.33.5** в 15:14 UTC (`app.bak-20261217-151350`, тег `tgbridge-v1.33.5`);
  полигон `tgbridge-test` — 1.33.5; портал **1.45.9** (68 страниц, `html.bak-20261217-151350`,
  тег `portal-v1.45.9`). Проверка: `/health` → `"version":"1.33.5"`. Запись — в
  [docs/tgbridge-deploy-log.md](../tgbridge-deploy-log.md).
