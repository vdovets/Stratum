# Помощник ритуалов сессии

Один вход для ритуалов: `node scripts/session-ritual.mjs --start` печатает чек-лист (цель → план → заявка → карточка → результат/ledger → стражи → закрытие).

`node scripts/session-ritual.mjs --check` находит карточку текущей ветки в `docs/sessions/` и запускает `check-session-card.mjs`, `sessions-index.mjs --check`, `spiral-journal-check.mjs --check`.

Это не заменяет `session-claim`, `session-close` и `spiral-event`: помощник — единая точка входа и напоминание, остальные скрипты остаются исполнителями.
