# Промт: полная интеграция Plane CE в наш контур

Вставить первым сообщением новой сессии «Планер: интеграция 2» (продолжение).

---

## Контекст (что уже готово)

Тема: система задач. Решение владельца 2026-12-08 — **Plane CE**, Vikunja убрана.
Стенд Plane уже поднят на сервере stratum:

- Portainer: стек `plane` (id 17), 13 контейнеров running; `plane-web-1`,
  `plane-space-1`, `plane-admin-1` healthy.
- Домен `plane.offlinenet.io`, NPM host 17 → `plane-proxy-1:80`; **A-записи ещё нет**,
  TLS не выпущен. Стенд проверяется Host-заголовком.
- Compose: `infra/plane/docker-compose.yml`, README `infra/plane/README.md`.
- Документы: `docs/task-stand.md`, `docs/plane-telegram.md`,
  `docs/opensource-task-system.md`; реестр `ST-18`, `DM-16`.
- Мост Telegram ↔ агент: tgbridge (темы группы = сессии), 39 команд, STT.
- PR #231 — стенд + документы (ждёт мержа владельцем; infra-правило).

## Цель сессии

Готово, когда: `https://plane.offlinenet.io` открывается по HTTPS; я — участник
workspace с правами админа проекта; API-токен и `plane-mcp-server` подключены;
задача «со слов» из Telegram появляется в Plane с исполнителем «DSH Агент»;
смена статуса и комментарий из Plane приходят в тему Telegram; утренний дайджест
работает; всё записано в `docs/` и реестре; секреты — не в git.

## Стартовый чек-лист (по порядку)

1. `bash scripts/preflight.sh`; ветка `feat/plane-integration-2` в
   `.worktrees/plane-2` (не в `/workspace`).
2. Проверить DNS: `getent hosts plane.offlinenet.io`; если пусто — попросить
   владельца A-запись `plane` → `82.23.177.216` (одна строка, без терминала).
3. После DNS — сертификат: `node scripts/ct-exec.mjs npm 8000` →
   `node /tmp/npm-cert.mjs --domains plane.offlinenet.io --host-id 17`;
   в NPM включить `ssl_forced`.
4. Владелец: первый вход на `https://plane.offlinenet.io` (он админ workspace).
5. Пригласить агента участником (email владельца или `stratum@stratum.is`),
   права: админ проекта «Наши дела». Доска: `Бэклог / В работе / Ждёт меня / Готово`.
6. PAT: Workspace settings → API tokens; токен — в секреты профиля DSH
   (не в git, не в чат; `ask-secret.sh`, затем применить и удалить файл).
7. MCP: подключить `plane-mcp-server` (33 инструмента) с env:
   `PLANE_API_KEY`, `PLANE_WORKSPACE_SLUG`, `PLANE_BASE_URL=https://plane.offlinenet.io`.
   Проверка: запрос «покажи проект „Наши дела“» возвращает данные.
8. «Со слов»: 3 задачи из Telegram (название, описание, срок, чек-лист);
   ответ — ссылкой на work item.
9. Дайджест: `schedule_create` — утро 08:00 (в работе/просрочено/сегодня),
   вечер 20:00 (закрыто/перенос).
10. Webhook: Workspace settings → Webhooks, URL обработчика на портале/NPM,
    события `workitem.created/updated`, `workitem.comment.created`; секрет в
    секреты; HMAC `X-Plane-Signature`; короткое сообщение в тему.

## Сценарии полной интеграции (приоритет сверху вниз)

**A. Задачи «со слов»** (главное): текст/голос/форвард из Telegram → work item
(проект, срок, приоритет, чек-лист, исполнитель). Ответ ссылкой. Ошибки STT —
подтверждение перед созданием.

**B. Статусы → Telegram**: Plane webhook `workitem.updated` → фильтр по
`state_group` → сообщение «#12 → Готово» в тему. Без дублей (event_id).

**C. «Ждёт меня»**: комментарий-вопрос в задаче → сообщение в TG; задача висит
в статусе «Ждёт меня», пока не ответишь.

**D. Дайджесты**: утренний и вечерний, из API; просрочка выделяется.

**E. Планирование**: цикл = неделя, модуль = тема (сервер/портал/финансы),
эпик = крупное; автоматически в проект «Наши дела».

**F. Напоминания**: due date задачи → напоминание в TG за час/день.

**G. Отчёты**: пятничный review (закрыто/просрочено/долги) и предложение плана.

**H. Комментарии/обсуждение**: я комментирую шаги в задаче; владелец видит
историю; «шаг = комментарий» (правило).

**I. Wiki-страницы**: решения и спецификации — Pages проекта; ссылки в задачах.

**J. Мобильное**: проверить iOS/Android приложение с self-hosted URL; PWA.

**K. Безопасность**: PAT/секрет вебхука — в профиле; ротация; аудит действий.

**L. Наблюдаемость**: Kuma-монитор `plane.offlinenet.io`; алерт → P1-задача.

## Инструменты, которые нужно завести

- `plane-mcp-server` — основной канал (33 tools).
- `scripts/plane-task.mjs` (при необходимости) — CLI: create/list/update/comment
  для вызова из бота без MCP.
- Webhook-обработчик: страница/сервис на портале `core` или отдельный лёгкий
  сервис в Portainer; проверка HMAC, 2xx быстро (иначе Plane отключит после 5 неудач).
- Kuma-монитор домена + алерт в тему «Алерты».
- Страница портала «Plane» со ссылками (опционально, после MVP).

## Правила

- Секреты не в git, не в чат; токены — профиль/секреты; после утечки — ротация.
- Webhook URL публичный (localhost Plane не принимает).
- `infra/` — мерж владельцем; docs — авто-мерж после зелёного.
- Не трогать tgbridge/dsh без необходимости; не поднимать Vikunja обратно.
- Каждое изменение — запись в `docs/`, реестр (`ST-`/`DM-`), `docs/sessions/`.

## Проверки (готово, когда)

- `curl -sI https://plane.offlinenet.io` — 200/302, сертификат валиден.
- MCP: «покажи проект» — реальные данные; создание задачи из сессии.
- TG → Plane: «сделай задачу …» → work item с исполнителем «DSH Агент».
- Plane → TG: смена статуса → сообщение в теме.
- Дайджест пришёл утром и вечером.
- `node scripts/links-check.mjs`, `bash scripts/check-secrets.sh`, PR зелёный.

## Что НЕ делать на старте

- Не строить CRM и не тащить Bitrix.
- Не переносить задачи из других систем (их нет).
- Не включать платные фичи Plane AI (в CE нет).
- Не давать мне «обход прав»: только права участника/админа проекта.

## Ссылки

- Стенд: `docs/task-stand.md`; связка: `docs/plane-telegram.md`;
  отбор: `docs/opensource-task-system.md`; compose: `infra/plane/docker-compose.yml`.
- Plane: MCP server — developer docs `/dev-tools/mcp-server`; webhooks —
  `/dev-tools/intro-webhooks`; API tokens — Workspace settings.
