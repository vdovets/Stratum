# Plane по MCP

Бандл подключает агента DSH к официальному MCP-серверу Plane
([`plane-mcp-server`](https://pypi.org/project/plane-mcp-server/), 33 инструмента).
Это только конфигурация: своего Host/Client-кода у бандла нет, он вставляет
запись `@deepseek-ai/dsh-mcp-client` в профиль.

## Что появляется у агента

Инструменты видны как `mcp__plane__<имя>` и повторяют ресурсы Plane: проекты,
задачи (work items), циклы, модули, метки, комментарии, участники, страницы.
Действие выбирается параметром `action` — например
`workitem(action="create", project_id=…, name=…)`.

Права — права пользователя агента в workspace: он участник с админом проекта,
поэтому «обхода прав» тут нет по построению.

## Токен

В конфиге только путь к файлу секрета; значение читает `sh` при старте процесса:

```
set -a; . /run/secrets/plane.env; set +a; exec … plane-mcp-server stdio
```

`/run/secrets/plane.env` — файл 600 на хосте (`/opt/stacks/dsh/secrets/plane.env`),
в git не попадает и в конфигурацию профиля не копируется:

```
PLANE_BASE_URL=https://plane.offlinenet.io
PLANE_WORKSPACE_SLUG=stratum
PLANE_API_KEY=<PAT из Workspace settings → API tokens>
```

Ротация: заменить строку в файле и перезагрузить подключение (правка записи
`plane-mcp` в Plugin Manager) — конфигурацию бандла менять не нужно.

## Проверка

1. `plugin_manager list_plugins` — у бандла статус активен.
2. Запрос агенту «покажи проект „Наши дела“» → `mcp__plane__project` с реальными
   данными Plane (идентификатор, название, доска).
3. В Plane → Workspace settings → API tokens видно, что токен используется.

До подключения к DSH проверено отдельно: та же команда из `args` в оболочке даёт
ответ на `initialize` и список из **33 инструментов** (`customer`, `cycle`,
`initiative`, `intake`, `label`, `member`, `milestone`, `module`, `page`, `project`,
`workitem` и т. д.), то есть запуск и протокол рабочие — ждёт только настоящий PAT.

## Откат

`plugin_manager remove_bundle @stratum/dsh-plane-mcp` и перезапуск DSH.
Файл секрета можно оставить: без бандла он никому не читается.
