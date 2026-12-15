# Инвентаризация Stratum

Снимок: 2026-12-15T22:12:07.541Z · коммит be15f18
Файлов: 1646 · байт: 17438522 · модулей/PL: 29 (с кодом 20) · страниц портала: 63 · сущностей реестра: 344
Хеш проекта: 0a87824cc9f41f3550aec638c810c8d3d973eb6217c57959df7060ea55113e17

## Файлы по типам

| Тип | Файлов | Байт |
|---|---|---|
| assets | 88 | 5811730 |
| code | 326 | 3066296 |
| config | 187 | 416216 |
| data | 2 | 148223 |
| docs | 735 | 6273532 |
| other | 32 | 207375 |
| shell | 67 | 231914 |
| tests | 209 | 1283236 |

## Модули

| ID | Модуль | Версия | Файлов | Хеш | Статус |
|---|---|---|---|---|---|
| PL-01 | @deepseek-ai/dsh-experimental-plugin-market-bundle | 0.2.2-rc.5 | 0 |  | ✅ вкладка есть, индекс не добавлен |
| PL-02 | @deepseek-ai/dsh-experimental-session-search | 0.2.2-rc.5 | 0 |  | ✅ инструменты выданы |
| PL-03 | @deepseek-ai/dsh-experimental-terminal-bundle | 0.2.2-rc.5 | 0 |  | ✅ |
| PL-04 | @deepseek-ai/dsh-experimental-tool-worktree | 0.2.2-rc.5 | 0 |  | ✅ |
| PL-05 | dsh-deeplink | 0.7.0 | 0 |  | ✅ |
| PL-06 | dsh-command-context | 0.4.6 | 0 |  | ✅ |
| PL-07 | dsh-better-edit | 1.4.0 | 0 |  | ✅ на контроле |
| PL-08 | dsh-plugin-vetting | 0.5.6 | 0 |  | ⚠️ установлен, `plugin_vet` падает на своей схеме (`noteZh` при `additionalPrope |
| PL-09 | dsh-session-manager | 0.7.13 | 0 |  | ⏸ не ставим: нет `dsh-client-ui-slots`, move через перезапись `cwd` |
| PL-10 | @stratum/pwa-brand | 0.3.0 | 24 | 5fb8e28658ad | ✅ установлен 06.12, владелец проверил на iPhone |
| PL-11 | @stratum/control | 0.7.3 | 18 | 173873d30469 | ✅ установлен, `link:/workspace/infra/dsh-control` |
| PL-12 | @stratum/approval-telegram | 0.3.0 | 11 | 1c5bef858183 | ✅ 0.3.0 установлена и активна 07.12 |
| PL-13 | @stratum/push | 0.1.1 | 14 | d68bcee8e8f8 | ✅ установлен 06.12, `link:/workspace/infra/dsh-push` |
| PL-14 | @stratum/question-telegram | 0.1.0 | 9 | b92d42792d78 | ✅ установлен и активен 07.12, `link:/workspace/infra/questions-plugin` |
| PL-15 | @stratum/tags | 0.1.1 | 17 | 1b183cd2a5ed | ✅ готово в `infra/dsh-tags`, установка — шаг деплоя 1.18.0 |
| PL-16 | @stratum/reconnect | 0.1.1 | 9 | 218abf56c4c8 | ✅ 0.1.1 выложено 10.12 (PR #360, squash f34a1e8): `link:/workspace/infra/dsh-rec |
| PL-17 | @stratum/registry | 0.1.0 | 9 | 18112041f270 | ✅ 14.12: установлен в профиль (`application: applied`), мост 1.32.0 выложен, `GE |
| PL-18 | @stratum/spiral-home | 0.3.0 | 11 | 358f152073a8 | ✅ 0.3.0 — код в PR #814 (draft), не установлен; 12 тестов; в профиле 0.2.0 из PR |
| PL-19 | @stratum/session-folders | 0.1.0 | 10 | 0d27f3181a77 | ✅ 14.12: установлен в профиль (`application: applied`), живой GUI проверен (Play |
| PL-20 | @stratum/spiral-notes | 0.2.0 | 8 | 5bb102ca90d1 | ✅ код в PR #814 (draft), не установлен; 6 тестов |
| PL-21 | @stratum/spiral-bookmarks | 0.3.0 | 8 | bda64f8b288b | ✅ код в PR #814 (draft), не установлен; 7 тестов |
| PL-22 | @stratum/approval-explain | 0.1.0 | 10 | 68e50dffb5e6 | ⏸ не установлен: код `infra/approval-explain`, в профиль не возвращаем |
| PL-23 | @stratum/dsh-laptop-mcp | 0.1.0 | 2 | 6d93ca61f056 | ✅ установлен (link) по `docs/dsh-plugins.md` |
| PL-24 | @stratum/dsh-plane-mcp | 0.1.0 | 8 | 29a129cbacaa | ⏸ бандл готов, не установлен: ждёт PAT Plane |
| PL-25 | @stratum/dsh-stratum-mcp | 0.1.0 | 8 | cfe57648dd08 | ❓ установка не подтверждена; код `infra/dsh-stratum-mcp` |
| PL-26 | @stratum/ingress | 0.2.0 | 10 | 1d000b505469 | ❓ установка/деплой не подтверждены; код `infra/ingress` |
| PL-27 | @stratum/spiral-adapter | 0.1.0 | 10 | 7971056e54b2 | ❓ установка в профиль не подтверждена; код `infra/spiral-adapter` |
| PL-28 | stratum-mcp | 0.2.0 | 36 | e40e64259190 | ❓ установка не подтверждена; код `infra/stratum-mcp` |
| PL-29 | @stratum/spiral-finance | 0.1.0 | 6 | 0102c6fff6a9 | 🕓 2026-12-16: ядро `core.mjs` (8 тестов) — сессии/токены/цены/план/субагенты/ба |

## Честно

- Уровень L0–L1: файлы, типы, модули/PL, версии, файловые и модульные sha256.
- Функции/публичные контракты (L2) пока не перечисляются автоматически: это следующий слой; см. docs/inventory-engine.md.
- Исключены служебные каталоги (`.git`, `.worktrees`, `node_modules`, `.cache`, `var`, `secrets`, сгенерированный html).
