# Инвентарь модификаций при переносе на DSH 0.3.x (фаза 0)

Формат: модификация → зачем → тест → откат. Колонка «0.3» — риск/что проверить.

## Ядро и образ
| Модификация | Зачем | Тест | Откат | 0.3 |
|---|---|---|---|---|
| `infra/dsh/Dockerfile` (pin 0.2.2-rc.5, tesseract+rus, pnpm, uv + perplexity-web-mcp-cli) | воспроизводимый образ, OCR без vision, установщик плагинов, MCP Perplexity | `node --test infra/dsh/test/*.test.mjs` | прежний тег образа, возврат Dockerfile-коммита | новый образ `infra/dsh-next/Dockerfile` на `0.3.0-rc.4`; проверить pnpm/uv/OCR |
| `infra/dsh/docker-compose.yml` + лимиты pwm3 (mem 6g, NODE_OPTIONS 4096, memory-index 1g/3cpu) | защита от runaway, отдельный сборщик индекса | `infra/dsh/test/compose.test.mjs` | правка compose/старый стек | черновик в `infra/dsh-next/docker-compose.yml`; лимиты сохранить |
| `infra/dsh/web-entrypoint.sh` (tokenized URL → `/root/.dsh/web-token`, лог) | вход бота/тонкого клиента | smoke `/health`, pub 401, verify-stratum-live | вернуть entrypoint из репозитория | сверить аргументы 0.3 `dsh web` |
| `infra/dsh/web-extra.patch.yml` (OpenRouter, поиск MCP) | дополнительный провайдер и поиск | поиск/модели в live | убрать блок из профиля | проверить `llm-pi-ai`/MCP-конфиг в 0.3 |

## Наши плагины (`link:` из `/workspace/infra`, peer-проверкой реестра не отсекаются)
| Плагин | Зачем | Тест | Откат | 0.3 |
|---|---|---|---|---|
| `@stratum/spiral-home` 0.22.0 (Spiral UI, API v1, финансы, твики) | UI-дом, каталог API v1, финансы, гейты | `infra/spiral-home/test/*.test.mjs` | снять из профиля/рестарт | проверить `ctx.connection`, слоты, API-прокси |
| `@stratum/spiral-dispatcher` 0.2.5 | Диспетчерская: каталог/архив/очистка | `infra/dsh-spiral-dispatcher/test/*.test.mjs` | `plugin_manager`/рестарт | **`engines.dsh <0.3.0` — снять/расширить**; проверить `sessionQuery` и sqlite-сессии |
| `@stratum/session-folders` 0.1.2 | виртуальные папки сессий | `infra/dsh-session-folders/test/*.test.mjs` | 0.1.1 из бэкапа + рестарт | проверить `state.version` и открытие сессий |
| `@stratum/session-handoff` 0.2.7 | handoff-карточка/бюджет | `infra/dsh-session-handoff/test` | прежняя версия + рестарт | проверить чтение логов/контекста |
| `@stratum/genui-session` 0.1.0, `@stratum/tags` 0.1.1, `@stratum/registry` 0.1.0 | per-session GenUI, теги, окно реестра | тесты пакетов | снять/рестарт | слоты/хуки |
| `@stratum/control` 0.8.3 | подтверждения/опасные действия | `infra/dsh-control/test/*.test.mjs` | снять/рестарт | проверить хуки `agent/pre-step` и approval |
| `@stratum/spiral-notes` 0.3.0, `@stratum/spiral-bookmarks` 0.3.1 | заметки (локально) и закладки | тесты пакетов | снять/рестарт | `localStorage`-ключи не ломать |
| `@stratum/token-tweaks` 0.2.5, `@stratum/agent-diet` 0.1.0, `@stratum/deferred-tools` 0.3.1, `@stratum/no-ai-window` 0.2.2 | экономия токенов/окно | тесты пакетов | отключить твики | проверить `agent/pre-step`/`tool_search` |
| `@stratum/vision-guard` 0.1.3, `@stratum/spiral-guards` 0.1.0, `@stratum/one-gate` 0.1.2 |屏障 vision, стражи, гейт | тесты пакетов | снять/рестарт | хуки/слоты |
| `@stratum/push` 0.1.2, `@stratum/pwa-brand` 0.4.1, `@stratum/reconnect` 0.1.2 | push/вход/переподключение | smoke + тесты | снять | проверить web-слоты |
| `@stratum/dsh-laptop-mcp`, `@stratum/dsh-plane-mcp`, `@stratum/dsh-stratum-mcp`, `@stratum/memory-local` | MCP-мосты и память | smoke/тесты | снять | конфиги MCP |
| `@stratum/spiral-adapter` 0.1.0, `@stratum/spiral-finance` 0.1.0 | адаптер/финансы | тесты | снять | проверить зависимости |

## Сторонние бандлы (реестр)
- `dsh-fast` — не пустит (кап `<0.3.0`); адаптировать/заменить.
- `manage-session` — заменён нашим `spiral-dispatcher`; в новом профиле не ставить.
- `dsh-plugin-vetting`, `dsh-trust-check`, `dsh-diff-approval`, `dsh-better-edit`, `dsh-deeplink`, `dsh-command-context` — без капа, проверить загрузку.

## Итог фазы 0
Инвентарь собран; список тестов/откатов — в карточках репозитория и `docs/dsh-plugins.md`. Фаза 1 (образ, отдельный стек, миграция профиля, поддомен) — после отдельного «да»; прод не трогаем.
