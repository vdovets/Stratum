---
topic: tgbridge — группы по проектам (задание 4)
branch: feat/tgbridge-groups-1
worktree: .agents/worktrees/tgbridge-groups-1
pr: #307 (groups), #309 (telegram-tools, база — ветка групп)
status: ждёт ревью
date: 2026-12-09
---
# Сессия 2026-12-09 — «tgbridge: группы, Community и Telegram-инструменты»

Два блока одной рукой: **группы по областям** (задание 4 плана тем/тегов) и
**Telegram-инструменты** (задание 5) — двумя PR. Ветка `feat/tgbridge-groups-1`,
дерево `.agents/worktrees/tgbridge-groups-1`; версии: группы — **1.19.0**,
инструменты Telegram (стек сверху) — **1.20.0**.

## Блок 1 — группы (этот PR)

Сделано:

- `src/features/groups.js`: парсинг `GROUPS` (`имя=chat_id[:область];…`),
  `groupForArea` (самый длинный путь), `primaryChatId`, метки групп,
  проекция `state.groups`, чаты групп добавляются к допущенным.
- `sessions.js`: `createTopicForSession` — тема в группе области; авто-синхронизация
  и ручной `/sync` используют её; сессия с темой в любой группе второй не получает.
- `handlers.js`: кнопка «Создать темы» отвечает «Создал тем: N (основная: x, crypto: y)»;
  нехватка прав — одна строка в основную группу за жизнь процесса.
- `topics-index.js`/`commands.js`: `/topics` по всем группам, метка `[crypto]`,
  фильтр «🗂 Эта группа», строка «Группы: …»; ссылка темы — по `chatId` привязки.
- `docs/groups.md` — инструкция владельцу (группа, права, темы, Community и папки
  руками, проверка, откат); `docs/telegram-bridge.md`, `CONTEXT.md`, CHANGELOG,
  `infra/tgbridge/README.md`, портал (`guide.html`), реестр `DC-42`.
- Тесты: `test/groups.test.js` (T-214…T-219), всего **546**.

Не делали: перенос и удаление существующих тем (Telegram не умеет переносить темы),
создание Community/папок ботом, изменение Test/Test2.

## Блок 2 — Telegram-инструменты (следующий PR)

См. `docs/prompts/tgbridge-5-telegram-tools.md`: ephemeral, реакции-статусы,
иконки/цвета тем, инлайн `@bot`, решение по Mini App; требование триплекса —
теги, статусы, реакции и push в обе стороны без копий данных.

## Попутные хвосты

- ruleset `main`: инструкция владельцу сделать `links` и `versions` обязательными.
- push: кнопки действий в уведомлениях.
- теги P3: имена в `/tag_access`, чистка реестра имён, `/find` по всему индексу,
  дубли `messageUrl`/дат.
- старый долг: живая привязка Test2 (web→tg не видно в теме).
- портал: `<thead>` в таблицах и продолжение строк списка в `md.py`.

## Проверки

- `bash scripts/preflight.sh` — чисто; `npm run verify` — 546/546.
- `node scripts/check-branch.mjs` — версия 1.19.0 выше `main`, T-ID новые.
- `node scripts/links-check.mjs` — чисто.
- Деплой — только после «да»; сначала стенд `tgbridge-test`.
