---
topic: Мост: живой /topics.json для реестра
branch: feat/bridge-topics-endpoint-1
date: 2026-12-13
worktree: .worktrees/bridge-topics-1
guards: pending
status: влито
---
# Сессия 2026-12-13 — живой источник тем
## Цель
Реестр берёт темы из памяти моста, без копий состояния и без ssh.
**Контракт:** `GET /topics.json` → `{ok,count,topics:[{chatId,threadId,sessionId,topicName,title,status,primary}]}`; `cache-control: no-store`; stale и orphan отдаются со своим статусом; версия моста 1.23.4 → 1.24.0.
## Приёмка
приёмка: 3 вопроса, до — реестр читал копию файла; после — тестами маршрута.
## План
- [x] функция `topicsList()` и маршрут рядом с `/health`
- [x] тесты: состав, тема без сессии, отсутствие секретов
- [ ] реестр читает эндпоинт (`--bridge`) — следующий шаг
- [ ] витрины: бот, портал, PWA
## Сделано
- `src/features/approvals.js` — маршрут `GET /topics.json`, функция `topicsList()` в экспорте.
- `test/topics-endpoint.test.js` — 3 теста на реальную функцию, не на копию маршрута.
- `CHANGELOG.md`, версия 1.24.0, § в `docs/telegram-bridge.md`.
## Проверки
`node --test test/*.test.js` — **635 pass, 0 fail**; `links-check` чисто; `portal-claims` совпадает.
## Сомнения
Реестр пока не умеет `--bridge` — эндпоинт есть, потребителя нет. Порядок: подключить реестр, затем витрины.
## Публикация
нет
## Дифф
`projects/tgbridge/src/features/approvals.js`, `test/topics-endpoint.test.js` (новый), `package.json`, `CHANGELOG.md`, `docs/telegram-bridge.md`.
Простыми словами: у моста теперь есть адрес, по которому реестр спрашивает «какая сессия в какой теме» и получает ответ сразу, без выгрузок файлов.
