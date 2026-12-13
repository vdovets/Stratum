---
topic: Реестр тем: витрина /registry в боте
branch: feat/registry-showcase-1
worktree: .worktrees/registry-showcase-1
date: 2026-12-13
guards: логик 5, навигатор 4, методист 5
pr: "#601 — влит 0d5282b"
status: влито
---
# Сессия 2026-12-13 — витрина реестра в боте
## Цель
`/registry` показывает реестр из снимка `inbox/registry/registry.json`: папки → темы → номера задач → сессии, флаги расхождений; каталог `/topics` работает как раньше.
**Контракт:** отдельная команда и модуль `src/features/registry-index.js`; только чтение; без снимка и со старым снимком — честный текст; версия 1.26.0; `/topics` отвечает отдельно.
## Приёмка
приёмка: 8 вопросов, до — носитель `inbox/acceptance/2026-12-13-registry-showcase.md` (в нём ожидалась 1.24.1; фактическую версию сдвинул branch-guard — причина в «Сомнениях»).
## План
- [x] прочитать контракт реестра, /topics и §/topics.json
- [x] ветка, приёмка до кода
- [x] модуль витрины, команда, кнопка в каталоге, /help, BOT_COMMANDS
- [x] тесты: unit + полигон, весь пакет
- [x] версия 1.26.0, portal-claims, числа BT/матрица/доки
- [ ] PR, мерж владельцем, деплой штатным скриптом
## Сделано
- `src/features/registry-index.js` — снимок, сводка по папкам, строка «тема — номер · поток · сессия», флаги, страницы по 10, поиск, `rg:*`.
- `src/commands.js` — `/registry`; `handlers.js` — callbacks `rg:*` и кнопка `tp:registry`; кнопка «📋 Реестр» в меню `/topics`.
- `ui.js` (BOT_COMMANDS и `/help`), `config.js` (viewer), CHANGELOG 1.26.0, `telegram-bridge.md`, `topics-registry.md`, портал («Бот»), реестр/матрица кросс-теста.
## Проверки
`node --test test/*.test.js` — 652 pass, 0 fail (в т.ч. 15 новых `test/registry.test.js` и полигон с `/registry`); `tools/check.js` — 62 файла ok; `check-branch` — 68 команд сходятся; `portal-sync --check` зелёный.
## Сомнения
Снимок обновляется раз в 5 минут — витрина показывает прошлый факт, это осознанно и видно по возрасту. Портал: отдельной страницы реестра нет — только строка на «Боте»; выкладка и деплой ждут «да» владельца. 1.24.1–1.24.4 и 1.25.0 заняты чужими ветками — по branch-guard новая возможность идёт как MINOR 1.26.0.
## Публикация
0d5282b
## Дифф
`projects/tgbridge/{src,test}/**`, `docs/telegram-bridge.md`, `docs/topics-registry.md`, `docs/portal/{bot-features.md,claims.json}`, `docs/recon/{registry,matrix}.md`, карточка сессии.
Простыми словами: бот теперь показывает реестр тем одной командой — где тема, какая задача и где расходятся — и каталог тем остался прежним.
