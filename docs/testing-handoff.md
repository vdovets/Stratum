# Передача: тестовый контур и следующие шаги

Состояние на 2026-12-03. Бот **1.6.5** на проде и в `main`. Прод не трогаем без «да».

## Где что лежит

| Что | Где |
|---|---|
| Прод-бот | контейнер `tgbridge`, версия **1.6.5**, 53 команды, 14 привязок |
| Портал | `core.offlinenet.io` (меню слева), карта тестов `/map.html` — **14/120** |
| План тестов | `docs/tgbridge-test-plan.md` (119 проверок, блоки T-00, A–N) |
| Стратегия тестов | `docs/testing-platform.md` (слои L1–L5) |
| Статусы карты | `docs/portal/test-status.json` |
| GitHub-токен | `/workspace/secrets/gh-token` (600) — PR, мержи, ветки |
| Тестовый бот | `@stratum_test_bot`, id `9086143230`, админ тестовой группы |
| Тестовая группа | «Stratum test», `chat.id` `-1005910090603`, супергруппа с темами |
| Секреты тестового бота | `/workspace/secrets/testbot.env` (600): токен, `TEST_CHAT_ID`, `ALLOWED_USERS`; `TG_API_ID`, `TG_API_HASH` пока пустые |
| Тестовый стек | Portainer → `tgbridge-test` (id 14), контейнер `tgbridge-test`, `/opt/stacks/tgbridge-test` |
| L5-статусы | `docs/portal/server-status.json` — 19/21, `security-status.json` — 11/23 |
| Защита main | PR + зелёный `verify`, без force-push и удаления; CI гоняется на каждый PR |

## Что уже сделано

- 1.6.4: `/org`, `/forget` в меню, `/web` убран, subagent-сессии не получают тем,
  `reconcile` снимает такую привязку (проверено на живом прогоне).
- Карта тестов: 13 пройдено, провалов нет.
- Ветки почищены, старые worktree убраны.
- Токен GitHub проверен: PR, мержи и удаление веток работают.
- **Kuma 2026-12-03:** тестовый монитор «Telegram bot (test)» (id 19) Up; удалён дубль
  прод-бота, четыре «сиротских» монитора получили владельца — подробности в
  `docs/kuma-monitor.md`.
- **1.6.5 задеплоен 2026-12-02 22:11 UTC:** `/reconcile`, авто-синхронизация из
  конфига (`AUTO_SYNC_AREAS=/workspace`), 30-минутные таймауты watcher-а не считаются
  реконнектами, `archive list: aborted` больше не шумит; 209 тестов; тег
  `tgbridge-v1.6.5`. Бэкапы и откат — `docs/tgbridge-deploy-log.md`.
- **L3 закрыт 2026-12-02:** тестовый стек `tgbridge-test` поднят в Portainer
  (отдельный бот, группа, `state.json`); `/health` — `ok:true`, `version 1.6.4`,
  в логах 52 команды и `reconcile`. Подробности — `docs/tgbridge-deploy-log.md`
  и `infra/tgbridge-test/README.md`.

## L3: что сделано

1. Владелец добавил `@stratum_test_bot` в группу «Stratum test» (темы включены,
   бот — админ с «Manage topics») и отправил `/id@stratum_test_bot`.
2. `chat.id` взят из `getUpdates`, пока стек ещё не был запущен:
   `-1005910090603`; записан в `TEST_CHAT_ID` в `/workspace/secrets/testbot.env`.
3. Стек собран и запущен `scripts/deploy-tgbridge-test.sh --apply`:
   `/opt/stacks/tgbridge-test/{app,secrets,data}`, `secrets/bridge.env` (600),
   `ALLOWED_CHATS=-1005910090603`, `ALLOWED_USERS=60148637,9110540524`
   (второй — тестовый аккаунт `@vdovets_test` для L4). Стек — Portainer id 14.
4. Проверки: логи — `tgbridge: started`, `alerts endpoint on :8098`, 52 команды,
   `reconcile: проверено 0`; `/health` изнутри контейнера — `ok:true`,
   `version 1.6.4`; `state.json` — offset ушёл на `565991019`, то есть `/id`
   из очереди бот забрал; **владелец подтвердил ответ `/id` в группе 2026-12-03**.
5. Прод не пересекается: другой токен, другой чат, другой `state.json`.
   DSH-процесс общий — тестовые сессии видны в вебе, это нормально.

## L2: полигон команд — сделано 2026-12-03, 209 тестов после 1.6.5

- `projects/tgbridge/test/polygon.test.js` (PR #35): все 52 команды из
  `BOT_COMMANDS` проходят через `handleCommand` с фейковыми Telegram, DSH,
  ops-runner и TLS. Для каждой — ответ ушёл, текст по шаблону, тот же чат/тема,
  и viewer-сценарий: 17 команд чтения отвечают, 34 — отказ, ход агента не
  запускается.
- Задачи агенту (`/mail`, `/org`, `/publish`, …) проверяются по постановке
  в очередь и тексту задачи; `/file` и `/export` — по `sendDocument`.
- `npm run verify`: 198 тестов, 0 провалов (было 92). Отчёт «команда → статус»
  печатается в выводе теста.
- `/id` проверяется через `handleMessage`: в боте он обрабатывается до ролей.

## Портал «Тесты» — сделано 2026-12-03

- Меню «Тесты»: карта бота, **тесты сервера**, **тесты безопасности**, журнал,
  находки. Страницы задеплоены (`scripts/deploy-tgbridge.sh --portal-only`).
- Формат общий: шапка прогресса, чипы по блокам, чек-лист «ID · шаги · ожидаемо»,
  финальная галка при 100 %.
- Планы: `docs/server-test-plan.md` (S-01…S-21), `docs/security-test-plan.md`
  (SEC-01…SEC-23); статусы — `docs/portal/server-status.json` и
  `security-status.json`.
- После прогона 2026-12-03: сервер **19/21**, безопасность **11/23**.
  Закрыты бэкапы (снимок, офсайт, восстановление файла), сертификаты, домены,
  мониторинг (нет шторма), инвентарь, ротация логов, inbox и шифрование restic.
  S-17 (тестовый алерт) закрыт: уведомление канала «Алерты» отправлено.
  Остались S-12 (Beszel в UI), S-16 (неделя наблюдения) и SEC-01…SEC-05,
  SEC-11, SEC-12, SEC-19…SEC-21 — им нужен живой Telegram-пользователь (L4)
  или ручной прогон.

## L4: E2E

Подготовка и готовый промт для новой сессии — [l4-start.md](l4-start.md);
ручной чек-лист без Telethon — [l4-manual-checks.md](l4-manual-checks.md).

- `api_id`/`api_hash` для `@vdovets_test` — Telegram временно не даёт создать
  приложение («Too many attempts»); подождать и получить на my.telegram.org.
- Положить в `testbot.env` (`TG_API_ID`, `TG_API_HASH`) — без чата.
- Скрипт на Telethon: вход под тестовым аккаунтом, сценарии плана, сверка
  ответов, ночной прогон. Только тестовый бот, никогда прод.

## Долги и хотелки

1. `api_id`/`api_hash` — после снятия лимита Telegram (L4).
2. Остаток L5: S-12, S-16, S-17 и SEC-01…SEC-05, SEC-11, SEC-12,
   SEC-19…SEC-21 — после L4 или по согласованию.
3. Старые ветки на GitHub (`feat/portal-fullwidth`, `feat/tgbridge-bot-map`,
   прежние `feat/tgbridge-*`) содержат уже влитое; можно удалить.
4. `CONTEXT.md` и план поддерживать в актуальном состоянии после каждого релиза.

## Правила

Ветки `fix/`/`chore/`, PR, деплой только после «да», Test/Test2 не трогать,
в main не пушить (защищено), секреты не выводить, один баг — одна ветка,
не ходить по кругу.
