# Инвентаризация Stratum

Снимок: 2027-01-02T21:11:22.412Z · коммит 091ed2263412
Файлов: 3045 · байт: 27215532 · модулей/PL: 43 (с кодом 34) · страниц портала: 70 · сущностей реестра: 402
Хеш проекта: 703583f2fe763bc639c1c368398c0b7e54ad10787abd6a764f61f232df0883c3

## Файлы по типам

| Тип | Файлов | Байт |
|---|---|---|
| assets | 99 | 5821151 |
| code | 618 | 7005442 |
| config | 329 | 960023 |
| data | 2 | 180967 |
| docs | 1482 | 10482714 |
| other | 39 | 231791 |
| shell | 116 | 504677 |
| tests | 360 | 2028767 |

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
| PL-10 | @stratum/pwa-brand | 0.4.1 | 26 | c14e80d3929e | ✅ установлен 06.12, владелец проверил на iPhone |
| PL-11 | @stratum/control | 0.8.3 | 19 | c3fc09332ec4 | ✅ установлен, `link:/workspace/infra/dsh-control` |
| PL-12 | @stratum/approval-telegram | 0.3.0 | 11 | 1c5bef858183 | ✅ 0.3.0 установлена и активна 07.12 |
| PL-13 | @stratum/push | 0.1.2 | 14 | 29c543f19509 | ✅ установлен 06.12, `link:/workspace/infra/dsh-push` |
| PL-14 | @stratum/question-telegram | 0.1.0 | 9 | b92d42792d78 | ✅ установлен и активен 07.12, `link:/workspace/infra/questions-plugin` |
| PL-15 | @stratum/tags | 0.1.1 | 19 | d993346004c9 | ✅ готово в `infra/dsh-tags`, установка — шаг деплоя 1.18.0 |
| PL-16 | @stratum/reconnect | 0.1.2 | 9 | af8fd4d4d0e6 | ✅ 0.1.1 выложено 10.12 (PR #360, squash f34a1e8): `link:/workspace/infra/dsh-rec |
| PL-17 | @stratum/registry | 0.1.0 | 11 | 32d453314f71 | ✅ 14.12: установлен в профиль (`application: applied`), мост 1.32.0 выложен, `GE |
| PL-18 | @stratum/spiral-home | 0.23.0 | 64 | 245581ee17d4 | 🕓 0.7.0: здоровье таблиц и телеметрия всех слоёв, «Требует внимания», спарклайн |
| PL-19 | @stratum/session-folders | 0.1.3 | 13 | 897e9743d21c | ✅ 14.12: установлен в профиль (`application: applied`), живой GUI проверен (Play |
| PL-20 | @stratum/spiral-notes | 0.4.0 | 8 | f5fe42824ca9 | 🕓 16.12: второе мнение P2/P3 (кроме threat model в доках), 6 тестов; ревьюер по |
| PL-21 | @stratum/spiral-bookmarks | 0.3.1 | 8 | f6344d95c31d | 🕓 2026-12-16: P2-пакет (визит/сессия/redaction/тесты), 9 тестов; ревьюер после  |
| PL-22 | @stratum/approval-explain | 0.1.0 | 10 | 68e50dffb5e6 | ⏸ не установлен: код `infra/approval-explain`, в профиль не возвращаем |
| PL-23 | @stratum/dsh-laptop-mcp | 0.1.0 | 2 | 6d93ca61f056 | ✅ установлен (link) по `docs/dsh-plugins.md` |
| PL-24 | @stratum/dsh-plane-mcp | 0.1.0 | 8 | 29a129cbacaa | ⏸ бандл готов, не установлен: ждёт PAT Plane |
| PL-25 | @stratum/dsh-stratum-mcp | 0.1.0 | 8 | cfe57648dd08 | ❓ установка не подтверждена; код `infra/dsh-stratum-mcp` |
| PL-26 | @stratum/ingress | 0.2.0 | 10 | 1d000b505469 | ❓ установка/деплой не подтверждены; код `infra/ingress` |
| PL-27 | @stratum/spiral-adapter | 0.1.0 | 10 | 7971056e54b2 | ❓ установка в профиль не подтверждена; код `infra/spiral-adapter` |
| PL-28 | stratum-mcp | 0.2.0 | 36 | 223ea9e38691 | ❓ установка не подтверждена; код `infra/stratum-mcp` |
| PL-29 | @stratum/spiral-finance | 0.1.0 | 9 | 3261d4cfea77 | 🕓 2026-12-16: ядро `core.mjs` (10 тестов) — сессии/токены/цены/план/субагенты/б |
| PL-30 | @stratum/no-ai-window | 0.2.2 | 9 | 156ca070e650 | ✅ 2026-12-16: live в профиле; авто-хук — после рестарта |
| PL-31 | @stratum/agent-diet | 0.1.0 | 8 | 390735dbd950 | 🕓 2026-12-16: пакет+тесты; в профиль не включён |
| PL-32 | @stratum/deferred-tools | 0.3.1 | 7 | 2dd1d95b68bf | ✅ 2026-12-16: live 12 инструментов/4316 токенов |
| PL-33 | @stratum/spiral-guards | 0.1.0 | 7 | 4d50a0ab2af4 | 🕓 2026-12-16: live-плагин; маршрут ok после синхронизации /workspace |
| PL-34 | @stratum/token-tweaks | 0.2.5 | 11 | 414b5815adf3 | 🕓 2026-12-16: пакет+тесты; live-установка после мержа |
| PL-35 | @stratum/session-handoff | 0.2.7 | 10 | f4928b0b687f | ✅ 2026-12-21: E6.16 пакет 0.2.5 + Spiral UI 0.10.6 в live (PR #1153 squash c8b5b |
| PL-36 | @stratum/one-gate | 0.1.2 | 9 | 4867ec781c84 | 🕓 2026-12-16: пакет+тесты 3/3+CLI; установка/рестарт — после мержа |
| PL-37 | @stratum/memory-local | 0.1.0 | 11 | fd0bba38ac9e | ✅ 2026-12-16: установлен 0.1.0 (`plugin_manager install_bundle link:/workspace/i |
| PL-38 | @stratum/vision-guard | 0.1.3 | 13 | ed03a2d8754f | 🕓 2026-12-17: пакет+тесты 5/5; staging в plugins-live/профиле (dump-config), ак |
| PL-39 | @stratum/genui-session | 0.1.0 | 7 | 3ec6b57c2301 | 🕓 2026-12-21: пакет+тесты; в PR #1147, установка/рестарт после мержа (scripts/d |
| PL-40 | @stratum/spiral-dispatcher | 0.2.8 | 75 | d338d1f0c474 | ✅ 2026-12-22: live (рестарт verify ok ts 00:06:26Z pub 401); state 0.12.0, catal |
| PL-41 | @stratum/ai-proxy | 0.1.0 | 6 | 1b057809bafa | — |
| PL-42 | dsh-sessions | 0.1.12 | 4 | 4801a3cb0b37 | 🕓 2026-12-22: пакет/установщик в ветке; после мержа — установка и проверка |
| PL-43 | @stratum/public-session-link | 0.1.0 | 14 | 907202758214 | ✅ 2027-01-03: установлен `plugin_manager install_bundle` в профиль web (`applica |

## Честно

- Уровень L0–L1: файлы, типы, модули/PL, версии, файловые и модульные sha256.
- Функции/публичные контракты (L2) пока не перечисляются автоматически: это следующий слой; см. docs/inventory-engine.md.
- Исключены служебные каталоги (`.git`, `.worktrees`, `node_modules`, `.cache`, `var`, `secrets`, сгенерированный html).
