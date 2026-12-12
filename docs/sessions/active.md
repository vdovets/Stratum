# Активные сессии

Одна строка на сессию. Свою строку правит только её сессия; при конфликте —
rebase и обе строки сохранить (`docs/parallel-sessions.md`, п. 11).
Одновременно не больше двух строк; 2026-12-07 владелец открыл ещё сессии по отдельным
промтам — строки снимаются своими сессиями после мержа.

| Тема | Ветка | Дерево | PR | Статус | Обновлено |
|---|---|---|---|---|---|
| tgbridge: группы и инструменты Telegram | `feat/tgbridge-groups-1` + `feat/tgbridge-telegram-tools-1` | `.agents/worktrees/tgbridge-groups-1`, `.agents/worktrees/feat/tgbridge-telegram-tools-1` | #307, #309 | ждёт ревью | 2026-12-09 |
| Perplexity MCP 2 — мост Stratum | `feat/inbox-slice-2-1` (слайс 2) + `docs/mcp-2-1` (аудиты, Share Sheet) | `.worktrees/inbox-2`, `.worktrees/mcp-2-docs` | #168 (слайс 2, ждёт владельца), #169 влит, #170 (аудиты, Share Sheet) | P0 закрыт фактами (стек 15, NPM 15, серт 17, health 200, аудит client=perplexity, Kuma 21); слайс 2 в PR #168, 1С снята; аудиты 4 плагинов и Share Sheet в #170; дальше P2 (портал, нагрузка, ротация, бэкап) и деплой бота 1.15.0 после «да» | 2026-12-07 |
| Open MobileUI — оценка мобильного клиента Open WebUI | `docs/open-mobileui-fix-1` (вторая версия после стражей; `docs/open-mobileui-1` влита) | `.agents/worktrees/docs/open-mobileui-fix-1` | #440 влит | вердикт «ставить можно при трёх условиях», документ исправлен после стражей; ничего не установлено | 2026-12-12 |

## Как заполнять

- Ветка — та, что создана этой сессией (`feat|fix|chore|docs/…`), не чужая.
- Дерево — `.worktrees/<тема>`; после мержа строку удалить.
- PR — номер и ссылка, как только открыт.
- Статус: `в работе`, `ждёт ревью`, `влито`, `припарковано`.

<!-- sessions:start -->
> Сгенерировано `node scripts/sessions-index.mjs` из `docs/sessions/*.md`.
> Правьте **файл своей сессии** (шапку `---`), а не этот файл: индекс перезаписывается.

| Тема | Ветка | Дерево | PR | Статус | Обновлено |
|---|---|---|---|---|---|
| <тема одной строкой> | `<type/тема-номер>` | `.worktrees/<тема>` | — | в работе | <YYYY-MM-DD> |
| Аналитика портала: восемь графиков из настоящих данных | `feat/analytics-30` | `.worktrees/analytics-30` | — | в работе | 2026-12-12 |
| Выжимка истории, приёмка до кода, карта в preflight | `feat/recall-and-gates-1` | `.worktrees/recall-and-gates-1` | #494 | в работе | 2026-12-12 |
| Долги сессии аналитики и расписание обновления снимка | `docs/session-debts-31` | `.worktrees/session-debts-31` | — | в работе | 2026-12-12 |
| Журнал выкладки портала и правило «хвастаться» | `docs/history-catalog-21` | `.worktrees/history-catalog-21` | — | в работе | 2026-12-12 |
| Закрытие долгов аналитики: реестр, карта, пагинация, свежесть | `docs/close-debts-32` | `.worktrees/close-debts-32` | — | в работе | 2026-12-12 |
| Каталог плагинов, скиллов и промтов на портале | `docs/catalog-20` | `.worktrees/catalog-20` | — | в работе | 2026-12-12 |
| Мост: адресат уведомления по имени темы | `feat/notify-target-1` | `—` | — | в работе | 2026-12-12 |
| Мост: кнопки «Разобрать/Отклонить» и решение по событию | `feat/notify-buttons-1` | `—` | — | в работе | 2026-12-12 |
| Мост: темы не переименовываются без владельца | `fix/topic-guard-1` | `—` | — | в работе | 2026-12-12 |
| Настоящий трафик портала вместо демо-данных | `recover-traffic` | `.worktrees/portal-traffic-29` | — | в работе | 2026-12-12 |
| Обход гейта в CI с причиной в теле PR | `fix/ci-guards-bypass-28` | `.worktrees/ci-guards-bypass-28` | — | в работе | 2026-12-12 |
| Пояснения на странице «Команды» | `docs/commands-notes-19` | `.worktrees/commands-notes-19` | — | в работе | 2026-12-12 |
| Приёмник внешних событий: дверь, ключи, карантин | `feat/ingress-receiver-1` | `—` | — | в работе | 2026-12-12 |
| Приёмник: границы двери (внутри сети, предел, карантин) | `feat/ingress-guard-1` | `—` | — | в работе | 2026-12-12 |
| Протокол §7 и страница «Замок публикации» про форму карточки | `docs/protocol-card-gate-24` | `.worktrees/protocol-card-gate-24` | — | в работе | 2026-12-12 |
| Скилл карты — только в проекте | `docs/km-scope-1` | `.worktrees/km-scope-1` | — | в работе | 2026-12-12 |
| Страница Spiral — блок «Замок публикации» | `docs/spiral-gate-16` | `.worktrees/spiral-gate-16` | — | в работе | 2026-12-12 |
| Страница «Команды» на портале | `docs/commands-page-18` | `.worktrees/commands-page-18` | — | в работе | 2026-12-12 |
| Тест шага «карта знаний» в preflight | `feat/preflight-map-test-1` | `.worktrees/preflight-map-test-1` | — | в работе | 2026-12-12 |
| Бренд: знак агента с ракетой, обложки и вкладка Plane | `feat/agent-icon-1` | `.worktrees/agent-icon-1` | в работе | в работе | 2026-12-09 |
| Параллельные сессии 3 — претензии, мерж, уборка | `feat/parallel-sessions-3` | `.worktrees/parallel-sessions-3` | #204, #205, #206, #208, #210, #211 | в работе | 2026-12-08 |
| Долги сессии: страница портала и носитель приёмки | `feat/memory-followups-1` | `.worktrees/memory-followups-1` | #500 | ждёт ревью | 2026-12-12 |
| Система задач: Битрикс24 или своё | `docs/bitrix24-crm-2` | `.worktrees/bitrix24-crm-1` | #226 | ждёт ревью | 2026-12-08 |
| Perplexity MCP 2 — мост Stratum | `feat/inbox-slice-2-1 + docs/mcp-2-1` | `.worktrees/inbox-2 + .worktrees/mcp-2-docs` | #168, #170 | ждёт ревью | 2026-12-07 |
| Open MobileUI — оценка клиента и выбор альтернативы | `docs/open-mobileui-fix-1` | `—` | — | ждёт мержа | 2026-12-12 |
| dsh-genui — аудит и установка карточек в чате | `docs/genui-1` | `.worktrees/genui-1` | — | установлено, ждёт мержа записи | 2026-12-12 |
| Бот как мини-компьютер — разбор исследования | `docs/bot-minicomputer-1 → docs/bot-minicomputer-2` | `.worktrees/bot-minicomputer-1 (убрано), .worktrees/bot-minicomputer-3 (убирается после мержа)` | #432 влит, #433 — карточка и правки после стражей (влит) | влито, стражи пройдены | 2026-12-12 |
| Видео про плагины DSH — сверка отчёта Perplexity | `docs/plugins-video-13 → docs/plugins-video-13b` | `.worktrees/plugins-video-13b` | #446 влит, исправления после стражей — этот PR | разбор в docs, ничего не установлено | 2026-12-12 |
| Вход внешних событий — проект решения (Б-1) | `docs/ingress-1` | `.worktrees/ingress-1` | #— (открывается этим PR) | проект решения, код не начат | 2026-12-12 |
| Вход внешних событий — промт сессии «События: приёмник 1» | `docs/ingress-plan-1` | `.worktrees/ingress-plan-1` | #— (открывается этим PR) | промт готов к передаче | 2026-12-12 |
| Плагины для DSH — разбор совета Яндекс Нейро | `docs/plugins-advice-12, docs/plugins-advice-12b, docs/plugins-advice-12c` | `.worktrees/plugins-advice-12` | #443, #444 влиты; карточки стражей — #445 | разбор в main, находки стражей записаны, ничего не установлено | 2026-12-12 |
| Проверка имён плагинов — scripts/plugin-verify.mjs | `feat/plugin-verify-14` | `.worktrees/plugin-verify-14` | — | скрипт и тесты готовы, ждёт мержа владельцем (.github) | 2026-12-12 |
| Снижение расхода токенов | `docs/token-economy-2` | `.worktrees/token-economy-1` | #419 | ждёт мержа | 2026-12-12 |
| Spiral Stratum 2 — версии страниц, цели задач и модули | `feat/spiral-stratum-2` | `.worktrees/spiral-stratum-2` | #389 | ждёт мержа | 2026-12-11 |
| Версии всех сайтов в /versions.html | `feat/versions-all-1` | `.worktrees/versions-all-1` | #392 | влито и выложено | 2026-12-11 |
| Планер: Stratum One 4 — движок, сверка, приглашения | `feat/plane-reconcile-1` | `.worktrees/plane-reconcile-1` | #411 | ждёт мержа (владелец; авто-мерж снят) | 2026-12-11 |
| Планер: Stratum One 3 — раздел «Stratum One» на портале | `feat/one-portal-1` | `.worktrees/one-portal-1` | #377 — влит squash c7bedf3 | выложено — портал 1.15.0 в проде, 48 страниц (+versions), «Мысли» удалены | 2026-12-10 |
| Триплекс 10 — хвосты после авто-реконнекта и долг DSH | `feat/triplex-10` | `— (удалено после мержа)` | #374 — влит squash e42f743 | влито и выложено — мост 1.21.1 в проде, артефакт DSH ждёт отправки | 2026-12-10 |
| Триплекс 9 — тесты и долги после авто-реконнекта | `feat/triplex-9` | `— (удалено после мержа)` | #360 — влит squash f34a1e8 | влито и выложено — 0.1.1 в графе, PWA-прогон записан | 2026-12-10 |
| Spiral Stratum: стражи, Plane-пульт и страница агента | `docs/spiral-1` | `.worktrees/spiral-1` | #344 | ждёт мержа | 2026-12-09 |
| tgbridge — группы по проектам (задание 4) | `feat/tgbridge-groups-1` | `.agents/worktrees/tgbridge-groups-1` | #307 (groups), #309 (tools) — влиты squash 2026-12-09 | влито и выложено (1.20.0) | 2026-12-09 |
| Триплекс 8 — авто-реконнект веб/PWA после рестарта dsh | `feat/tgbridge-reconnect-8` | `.worktrees/triplex-8` | #343 — влит squash 3dee3f4 | влито и выложено — плагин в профиле, живой прогон записан | 2026-12-09 |
| Триплекс — этап 6 (живой прогон S1–S11) | `docs/triplex-6-close` | `.worktrees/triplex-6-close` | #194, #195, #197, #198, #200, #201, #202, #203, #212 — влиты | прогон закрыт 09.12 (хвост проверен в сессии «Триплекс 7») | 2026-12-08 |
<!-- sessions:end -->
