---
topic: Мост: служебная тема не превращается в сессию
branch: fix/service-topics-1
date: 2026-12-12
guards: pending
---
# Сессия 2026-12-12 — «Входящие» остаётся служебной темой
## Цель
Служебную тему (в первую очередь «Входящие») нельзя превратить в сессию и переименовать;
обычные темы по-прежнему заводят сессию с первого сообщения.
**Контракт:** служебная тема — точное имя из `PROTECTED_NAMES` или поток из `TOPIC_ALIASES`;
задача в ней не начинает ход, `/open`/`/rebind` отказывают; версия 1.23.2.
## Приёмка

приёмка: 4 вопроса, до кода (вне репозитория, `/tmp/tgbridge-acceptance/service-topics-2026-12-12.md`):
«Hi» в «Входящие» → подсказка без сессии; обычная тема → сессия; `/open` в «Входящие» → отказ;
после деплоя `/health` 1.22.x+ и тема цела. В коде — `test/service-topic.test.js`, `test/topics.test.js`.
## Что было не так
1.23.1 защищала только переименование: сообщение в служебную тему начинало ход в `tasks.execute`
и привязывало тему к новой сессии. Вторая, невидимая причина — `aliasThreads` разбирал
`TOPIC_ALIASES` через `Object.values`, а конфиг отдаёт `Map`: защита по адресату в бою не
срабатывала вовсе, её подтверждали только тесты с обычным объектом.
## Сделано
- `lib/topics.js` — `aliasThreads` понимает `Map`; `isProtectedThread`; тексты подсказок.
- `tasks.js` — `schedule` в служебной теме не начинает ход: подсказка `SERVICE_TOPIC_HINT`.
- `commands.js` — `bindSessionToTopic` и ветка `/open`/`/rebind` отказывают; `/retitle` и
  `reconcile.js` проверяют и `TOPIC_ALIASES`.
- `handlers.js` — кнопки `pick:`/`to:` отвечают отказом, а не «ошибкой привязки».
- `test/service-topic.test.js` (новый, 7 тестов), `test/topics.test.js` (+3).
## Проверки
`npm run verify` в `projects/tgbridge` — **627 pass, 0 fail** (было 617); `check` чистый.
## Открыто
Выкладка 1.23.2 — после «да» владельца (`scripts/deploy-tgbridge.sh`, бэкап, `/health`).
## Сомнения
Ход, уже стоящий в очереди, после обновления доработает в служебной теме: очередь читается
снимком, а не заново. Гонка возможна только на границе выкладки.
## Публикация
PR `fix/service-topics-1`, мерж за владельцем.
## Дифф
`lib/topics.js`, `tasks.js`, `commands.js`, `handlers.js`, `features/reconcile.js`,
`test/service-topic.test.js` (новый), `test/topics.test.js`, `package.json`, `CHANGELOG.md`,
`docs/telegram-bridge.md`, `docs/backlog.md`, `docs/portal/claims.json`.
Простыми словами: в служебной теме больше нельзя случайно завести сессию — бот объясняет, что тема служебная, и предлагает создать обычную.
