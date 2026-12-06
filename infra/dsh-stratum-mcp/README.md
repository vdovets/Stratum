# @stratum/dsh-stratum-mcp

Config-only бандл DSH: подключает агента к [`stratum-mcp`](../stratum-mcp/README.md)
через `@deepseek-ai/dsh-mcp-client`. Своего Host/Client-кода нет — только запись
в профиль.

| Что | Где |
|---|---|
| Патч | `cordis.patch.yml` — `insert` записи `stratum-mcp` |
| Заголовки в Plugin Manager | `locale/en.json`, `locale/ru.json` |
| Страница сведений | `docs/DETAIL.md` |
| Иконка | `icon.svg` |
| Тесты | `test/bundle.test.mjs` (`node --test`) — 5 проверок |

Токен в конфиг не попадает: `Authorization: 'Bearer ${credential:STRATUM_MCP_TOKEN}'`
раскрывается credential-провайдером DSH при `expandTemplates: true`, значения в
диагностике заменяются на `[redacted]`. Значение живёт в `~/.dsh/.credentials.yaml`
(600) или в окружении запуска — не в git и не в чате.

Установка (после деплоя сервера и NPM-маршрута):

```bash
plugin_manager install_bundle /srv/stratum/volume/infra/dsh-stratum-mcp
```

Проверка: `mcp__stratum__recent_signals` в сессии + строка `"client":"dsh"` в
аудите сервера. Откат: `plugin_manager remove_bundle @stratum/dsh-stratum-mcp`
и перезапуск DSH.
