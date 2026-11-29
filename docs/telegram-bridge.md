# Мост Telegram ↔ агент

## Зачем

Дать доступ к серверному агенту из Telegram: быстрые вопросы в личке и
проектные линии в группе, где каждая тема — отдельная сессия с контекстом.

## Как устроено

```
Telegram (группа «Stratum chat ai», темы включены)
        │  сообщение + message_thread_id
        ▼
tgbridge (контейнер, один поллер)         — /opt/stacks/tgbridge
        │  dsh headless --json [--session-id …] "текст"
        ▼
агент DSH (контейнер dsh, сессии в /opt/stacks/dsh/home)
        │  финальный текст
        ▼
ответ в ту же тему
```

Один процесс опрашивает бота — этим исключён конфликт `409 Conflict`,
который возникал у MCP-пакета (он запускал два поллера).

## Соответствие чатов и сессий

| Место | Поведение |
|---|---|
| Личка с ботом | одна постоянная сессия «дежурный чат» |
| Тема в группе | своя сессия на тему, контекст сохраняется |
| Новая тема | новая сессия; создаётся при первом сообщении |
| `/new <имя>` | бот сам создаёт тему в группе |

Соответствие хранится в `/opt/stacks/tgbridge/data/state.json`
(ключ `chat_id:thread_id` → `sessionId`).

## Команды

```
/status  — аптайм, диск, доступность сервисов
/new     — создать тему и сессию
/stop    — прервать текущую задачу
/link    — ссылка на mini app
/logs    — Dozzle
/deploy  — Portainer
/help    — справка
```

## Файлы

| Что | Где |
|---|---|
| код | `/opt/stacks/tgbridge/app/bridge.js` |
| compose | `/opt/stacks/tgbridge/docker-compose.yml` |
| состояние | `/opt/stacks/tgbridge/data/state.json` |
| токен бота и allowlist | `/opt/stacks/tgbridge/secrets/bridge.env` (600) → в контейнере `/run/secrets/` |
| ключ DeepSeek для headless | `/opt/stacks/dsh/secrets/deepseek.env` (600) → `/run/secrets-deepseek/` |

Секреты читаются скриптом из файлов, а не через `env_file`: Portainer запускает
compose внутри своего контейнера, где хостовых путей нет, и `env_file`
с абсолютным путём ломает деплой.

## Ограничения

- `dsh headless` запускает отдельный процесс на сообщение: ответ не мгновенный.
- Файлы и картинки пока не передаются — только текст.
- Длинные ответы режутся на части по 3800 символов.

## Как менять

- Токен бота — править `secrets/bridge.env`, затем `docker compose -p tgbridge up -d`.
- Список разрешённых чатов — там же, `ALLOWED_CHATS` через запятую.
- Новые команды — в `bridge.js`, функция `handleCommand`.
