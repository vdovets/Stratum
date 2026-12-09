# Plane ↔ наш Telegram-бот: как связываем

> 2026-12-08. Вопрос владельца: «Plane свяжем с нашим ботом и ТГ?» Да, без платных
> интеграций — у Plane есть API, официальный MCP-сервер и вебхуки; у нас есть
> tgbridge и агент. Стенд — [task-stand.md](task-stand.md).
>
> 2026-12-09. HTTPS включён, приёмник вебхуков и дайджест написаны; остальное
> ждёт первого входа владельца (он — админ workspace).

## Коротко

| Поток | Как | Что нужно |
|---|---|---|
| TG → Plane («со слов» задача) | сообщение в тему → tgbridge → агент → Plane API | PAT, workspace slug, project id |
| Plane → TG (статусы, комментарии) | вебхук Plane (`issue.*`) → приёмник `plane-hook` → Bot API | секрет вебхука, `WEBHOOK_ALLOWED_HOSTS=plane-hook` |
| Я работаю в Plane как исполнитель | официальный `plane-mcp-server` в профиль DSH | PAT + slug, `PLANE_BASE_URL=https://plane.offlinenet.io` |
| Дайджест (без вебхука) | `scripts/plane-digest.mjs` по расписанию | PAT, тема Telegram |

Платные интеграции не нужны: в Plane CE всё это есть в self-hosted.

## Схема

```
Telegram (тема «Дела») ──сообщение──► tgbridge ──► агент DSH
                                                     │  scripts/plane-task.mjs · Plane API
                                                     ▼
                                  Plane: проект «Наши дела» → work item
                                                     │
             вебхук issue.* / issue_comment.*        │  HMAC X-Plane-Signature
                                                     ▼
              plane-hook (сеть plane_default) ── Bot API ──► тема «Дела»
```

Plane не умеет Telegram «из коробки» (в CE нет коннектора), поэтому мост — наш:
вход через tgbridge, выход через вебхук + Bot API.

## Что сделано 08–09.12 (факты)

| Узел | Состояние | Где видно |
|---|---|---|
| Домен + сертификат | `https://plane.offlinenet.io` → HTTP/2 200, серт до 08.03.2027 | NPM → SSL Certificates, id 18 |
| CLI задач агента | `scripts/plane-task.mjs` (create/list/update/comment) | запуск в терминале/сессии |
| Общий клиент API | `scripts/lib/plane-api.mjs` | используют CLI и дайджест |
| Приёмник вебхуков | `infra/plane/hook/` (код, стек, тесты, README) | Portainer → стек `plane-hook` после деплоя |
| Дайджест | `scripts/plane-digest.mjs` (утро/вечер, `--dry-run`) | сообщение в тему |
| Воркспейс | `stratum` (владелец — админ), почта Plane работает | `https://plane.offlinenet.io/stratum` |
| Проект и доска | «Наши дела» (`ND`, id `afecae1e-6732-4548-a689-8695c8dd92f0`): Бэклог / В работе / Ждёт меня / Готово | Project → Board |
| Агент | учётная запись `agent@stratum.is` — «DSH Агент», админ воркспейса и проекта | Workspace members, Project → Members |
| PAT | в `/run/secrets/plane.env` (600), проверен живым запросом | `node scripts/plane-task.mjs projects` |
| Задачи «со слов» | #1 (закрыта), #2 (в работе), #3 (ждёт меня) — все с исполнителем «DSH Агент» | Project → Board |
| Вебхук | Plane → `http://plane-hook:8080/plane`, стек `plane-hook` (id 18) | живые доставки 09.12: created, assignees, state, comment |
| Дайджесты в теме | утренний и вечерний отправлены в тему «Дела» (thread 5198) | Telegram, сообщения 5204 и 5205 |
| Расписание | 08:00 и 20:00 МСК ежедневно (две задачи `schedule_create`) | `/schedule` в боте, панель DSH |

## Шаги внедрения

0. **DNS + TLS** — ✅ 08.12: A-запись на месте, сертификат выпущен, `ssl_forced`.
1. **Первый вход владельца** — ✅ 09.12: админ инстанса через `/god-mode/`,
   workspace `stratum` создан, владелец — админ воркспейса.
2. **Агент** — ✅ 09.12: учётка `agent@stratum.is` («DSH Агент»), админ
   воркспейса и проекта. Приглашение из v1-API пришло с пустым `token`, а `join`
   требует и токен, и `accepted: true`, — без SMTP-письма другого пути нет: токен
   заполнен в базе, роль 20 выдана воркспейсу и проекту.
3. **PAT** — ✅ 09.12: проверен живым запросом (`/projects/` → 200), лежит в
   `/run/secrets/plane.env` (600); тот же файл читают скрипты и MCP.
4. **MCP** — бандл `infra/dsh-plane-mcp` (`plane-mcp-server`, 33 инструмента,
   stdio через `uvx`, версия закреплена). Токен в конфиг не попадает: процесс
   читает `/run/secrets/plane.env`. Установка — `plugin_manager install_bundle
   /workspace/infra/dsh-plane-mcp`; проверка — запрос «покажи проект».
5. **«Со слов»** — ✅ 09.12: три задачи созданы CLI и видны на доске с
   исполнителем «DSH Агент»; из Telegram это тот же вызов из сессии.
6. **Webhook** — ✅ 09.12: стек `plane-hook` (id 18) поднят, вебхук создан в
   базе (app API требует сессию, PAT там не работает), подпись сходится
   (вариант `raw`), доставка в тему идёт: `received`, `accepted` и `delivered`
   растут в `/health`, дубли отсекаются (`skipped`).
7. **Дайджест** — ✅ 09.12: оба текста отправлены в тему (сообщения 5204 и 5205);
   расписание заведено двумя задачами `schedule_create`, target `new_once` —
   08:00 и 20:00 МСК ежедневно (`schedule-4a77a33c…` и `schedule-e4ad2e29…`).

## Приёмник вебхуков

Отдельный стек `plane-hook` (один контейнер `node:22-alpine`) в сети `plane_default`.
Plane ходит к нему по имени `plane-hook`, без DNS и сертификата: единственная
настройка в стеке `plane` — `WEBHOOK_ALLOWED_HOSTS=plane-hook` (обход SSRF-защиты
для приватного адреса). Подробности, деплой и откат —
[infra/plane/hook/README.md](../infra/plane/hook/README.md).

Что приходит в тему (короткие строки, без истории задачи целиком):

| Событие Plane | Сообщение |
|---|---|
| `issue` `created` | `➕ Plane: #12 Перевести стенд на HTTPS · Бэклог` + ссылка |
| `issue` `updated`, поле `state` | `✅ Plane: #12 … → Готово` + ссылка |
| `issue` `updated`, поле `target_date`/`assignees`/`priority` | `✏️ Plane: #12 … — срок: 2026-12-15` |
| `issue_comment` `created` | `💬 Plane · Владелец: текст` + ссылка |
| прочие поля и объекты (проект, цикл, модуль) | тишина, чтобы тема не стала эхом |

Подпись: Plane присылает `X-Plane-Signature` (HMAC-SHA256). На живом стенде
совпадает вариант **raw** — тело ровно в том виде, в каком отправлено; теоретически
возможен и питоновский дамп, поэтому приёмник проверяет несколько канонизаций
(см. `hook.js`). Если бы он ошибался, первый же вебхук дал бы 401 и после пяти
попыток Plane отключил бы вебхук сам.

Грабли, найденные живым прогоном 09.12: смена статуса приходит в `activity.field`
как `state`, а не `state_id` — без нормализации такие события молча уходили в
«нет текста для темы»; теперь есть нормализация и тест на неё.

## Дайджесты

```bash
node scripts/plane-digest.mjs --dry-run            # утренний, только напечатать
node scripts/plane-digest.mjs evening --dry-run    # вечерний
node scripts/plane-digest.mjs                      # отправить в тему «Дела»
```

Тема берётся из `infra/plane/hook/notify.json` (`chat`, `thread`), токен бота —
`/run/secrets/tgbridge.env`. Источник правды — файл в репозитории: его правит агент
(или владелец в PR), а `scripts/deploy-plane-hook.sh` переносит копию в стек
`plane-hook`. Поэтому один и тот же `thread` видят и приёмник (хост), и дайджест
(дерево); если править только копию в `/opt/stacks/plane-hook/app`, дайджест
останется без темы.

Расписание — две регламентные задачи DSH (`schedule_create`, target `new_once`):
08:00 утренняя, 20:00 вечерняя; сессия запускает скрипт и показывает, что ушло.
Задачи заводятся только после того, как есть PAT и тема: без них проверка
«дайджест пришёл» невыполнима, а пустые прогоны будут падать в лог.

## Скрипты для задач

```bash
node scripts/plane-task.mjs projects
node scripts/plane-task.mjs create --title «…» --desc «…» --due 2026-12-15 \
  --priority high --assignee «DSH Агент» --checklist «шаг;шаг»
node scripts/plane-task.mjs list --state «В работе»
node scripts/plane-task.mjs update «#12» --state «Готово»
node scripts/plane-task.mjs comment «#12» --text «сделал, проверь»
```
Разовый запуск после первого входа владельца — проект и доска одной командой:

```bash
node scripts/plane-bootstrap.mjs --dry-run   # показать план
node scripts/plane-bootstrap.mjs            # создать «Наши дела» и четыре статуса
```

Идемпотентно: проект ищется по имени или идентификатору, статусы — по имени;
повторный запуск не создаёт дублей (проверено тестом `scripts/plane-bootstrap.test.mjs`).

Исполнитель по умолчанию для `create` — «DSH Агент» (переопределяется `--assignee`
или `PLANE_ASSIGNEE`): именно этого требует сценарий «со слов». Если такого
участника в проекте нет, задача создаётся без исполнителя и скрипт говорит об
этом вслух, а не молчит.

Настройка — файл секрета `/run/secrets/plane.env` (на хосте —
`/opt/stacks/dsh/secrets/plane.env`, 600, вне git): `PLANE_BASE_URL`,
`PLANE_WORKSPACE_SLUG`, `PLANE_API_KEY`. Ставится двумя командами:
`bash scripts/ask-secret.sh plane-pat --pattern '^plane_api_[a-f0-9]{32}$'` —
ввод без эха, потом `bash scripts/plane-secret-install.sh` — проверка PAT живым
запросом и запись файла (значение не печатается). Переменные окружения с теми же
именами главнее файла.

## Где живёт PAT и почему в двух местах

Секрет — `/opt/stacks/dsh/secrets/plane.env` (600), внутри контейнера `dsh` виден как
`/run/secrets/plane.env`: его читают CLI и MCP-процесс. Но сценарий «со слов» идёт
из **бота**: tgbridge монтирует в `/run/secrets` свой каталог
`/opt/stacks/tgbridge/secrets`, а не каталог `dsh`. Поэтому тот же файл положен
и туда (`install -m 600`), иначе бот-сессия видит инструменты MCP, но не может
прочитать токен и получает 401 — это проверено вызовом из контейнера `tgbridge`
(`/projects/` → 200). Обновлять оба файла — одна команда:
`sudo install -m 600 /opt/stacks/dsh/secrets/plane.env /opt/stacks/tgbridge/secrets/plane.env`.

## Приглашение агента без SMTP

На стенде нет SMTP: письма Plane пишет в лог контейнера `plane-api`
(`EMAIL_BACKEND = console`). Поэтому порядок такой:

1. Владелец: Workspace settings → Members → Invite, адрес агента, роль **Admin**.
2. Ссылка-приглашение оседает в логе: `node scripts/portainer-stack.mjs logs plane-api-1 200` —
   в строке есть `invitation_id`, `token`, `slug`.
3. Агент регистрируется тем же адресом (`/sign-up/`, пароль — в секреты) и принимает
   приглашение с токеном (`POST /api/workspaces/<slug>/invitations/<id>/join/`).
   Пока приглашение не принято, воркспейс доступа не даёт: `WorkspaceMember`
   появляется именно в момент `join`.
4. Права админа проекта — вторым шагом: Project → Members → агент → Admin.

Когда в стеке `plane` появится SMTP (`EMAIL_HOST`/`EMAIL_PORT`), шаги 1–2 делаются
обычной почтой, и из логов ничего доставать не нужно.

## Ограничения, которые надо знать

- **Вебхук — внутренний адрес.** Plane не принимает `localhost`/`127.0.0.1`, а
  приватные адреса пропускает только при `WEBHOOK_ALLOWED_HOSTS`; поэтому
  `http://plane-hook:8080/plane`, а не публичный домен. Публичный вариант
  (NPM + серт) остаётся запасным для случая «Plane вне этой сети».
- После **5 неудачных доставок** Plane сам отключает вебхук и пишет создателю;
  поэтому приёмник отвечает 2xx сразу, а в Telegram отправляет уже после ответа.
- Секрет вебхука показывается **один раз** (CSV при создании) — сохранить сразу.
- Комментарии Plane — это не «чат»: живой чат остаётся в теме Telegram, а карточка
  хранит обсуждение и историю.
- MCP у Plane работает **от имени пользователя агента**; права = права участника
  (поэтому админ проекта, а не «бот с обходом прав»).
- Telegram-коннектора в CE нет: любые «уведомления в TG» — это наш код, а не
  галочка в Plane.
- Профиль DSH целиком не читаем (там живые токены): MCP добавляется точечно,
  проверка — `plugin_manager list_plugins` и запрос «покажи проект».

## Проверки

- Домен: `curl -sI https://plane.offlinenet.io` → 200, сертификат валиден.
- API: `node scripts/plane-task.mjs projects` → список проектов, а не 401.
- MCP: запрос «покажи проект „Наши дела“» возвращает реальные данные Plane.
- TG → Plane: message → work item с исполнителем «DSH Агент», ответ со ссылкой.
- Plane → TG: смена статуса → строка в теме в течение секунд;
  `/health` приёмника: `counters.delivered` растёт.
- Дайджест: `--dry-run` печатает текст; в 08:00/20:00 сообщение приходит в тему.

## MVP на неделю

| День | Что | Проверка |
|---|---|---|
| 1 | PAT, приглашение агента, MCP в профиле | я вижу проект Plane из сессии |
| 2 | «Со слов» из TG: 3 задачи | work items в Plane, ссылки в TG |
| 3 | Дайджест утром/вечером | сообщения в теме |
| 4 | Webhook → TG (статус/комментарий) | меняю статус — приходит сообщение |
| 5 | Итог: что удобно, что докрутить | запись в `docs/backlog.md` |

## Vikunja: убрана

Владелец 08.12 решил оставить только Plane; Vikunja-стенд зачищен
(стек, NPM-хост, volumes, документы). Сравнение оставлено в истории —
[opensource-task-system.md](opensource-task-system.md); рабочая связка теперь
только с Plane по схеме выше.
