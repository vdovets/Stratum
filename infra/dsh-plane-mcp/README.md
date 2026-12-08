# @stratum/dsh-plane-mcp

Config-only бандл DSH: подключает агента к официальному MCP-серверу Plane CE
(`plane-mcp-server`, 33 инструмента) через `@deepseek-ai/dsh-mcp-client`.
Своего Host/Client-кода нет — только запись в профиль.

| Что | Где |
|---|---|
| Патч | `cordis.patch.yml` — `insert` записи `plane-mcp` (stdio) |
| Заголовки в Plugin Manager | `locale/en.json`, `locale/ru.json` |
| Страница сведений | `docs/DETAIL.md` |
| Иконка | `icon.svg` |
| Тесты | `test/bundle.test.mjs` (`node --test`) — 5 проверок |

Токен в конфиг не попадает: `sh` читает его из `/run/secrets/plane.env`
(`/opt/stacks/dsh/secrets/plane.env`, 600, вне git) и передаёт в окружение
процесса сервера. Ротация — замена строки в файле, без правки конфигурации.

Установка (после того как PAT есть в файле секрета):

```bash
plugin_manager install_bundle /workspace/infra/dsh-plane-mcp
```

Проверка: `plugin_manager list_plugins` — бандл активен; запрос агенту
«покажи проект „Наши дела“» возвращает реальные данные Plane.
Откат: `plugin_manager remove_bundle @stratum/dsh-plane-mcp` и перезапуск DSH.
