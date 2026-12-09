---
topic: tgbridge — группы по проектам (задание 4)
branch: feat/tgbridge-groups-1
worktree: .agents/worktrees/tgbridge-groups-1
pr: #307 (groups), #309 (tools) — влиты squash 2026-12-09
status: влито и выложено (1.20.0)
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

## Блок 2 — Telegram-инструменты (1.20.0, второй PR)

Ветка `feat/tgbridge-telegram-tools-1` (от ветки групп, PR поверх #307).
Сделано:

- `src/features/telegram-tools.js`: ephemeral-ответы (ошибки доступа, закрытая
  тема, «только владельцу» — с fallback «(только вам)» и удалением через 60 с),
  реакции-статусы ⏳/👀/✅/❌ на сообщениях-задачах, цвета тем по областям при
  создании (с повтором без `icon_color`), меню-кнопка (флаг, по умолчанию выкл).
- `src/features/inline.js` + `poll.js`: `@bot <текст>` — темы ссылками
  `t.me`, сессии без темы — `?session=`; только для `ALLOWED_USERS`.
- `tasks.js`/`queue.js`: сообщение-задача несёт `msgId`, реакции ставятся на
  него; неудача реакции — лог, ход не ломается.
- Флаги `TELEGRAM_EPHEMERAL/REACTIONS/TOPIC_ICONS/INLINE/MENU_BUTTON`;
  Mini App — решение «позже». Документы: `docs/telegram-tools.md` (новый),
  `docs/telegram-bridge.md`, `docs/triplex.md` §8а, портал, реестр `DC-43`.
- Тесты: `test/telegram-tools.test.js`, `test/inline.test.js` (T-220…T-228),
  всего **567** (группы — 548, инструменты — 19 дополнительных).

## Попутные хвосты

Записаны строками в `docs/backlog.md`, раздел «Долги сессии 2026-12-09»:
ruleset `main` (точная инструкция владельцу), push-кнопки действий, живая
привязка Test2, портальный срез (`<thead>`, продолжение строк списка); теги P3
уже стояли в «Долги тем и тегов, задание 3».

## Проверки

- `bash scripts/preflight.sh` — чисто; `npm run verify` — 546/546.
- `node scripts/check-branch.mjs` — 1.19.0 (группы) и 1.20.0 (инструменты)
  выше `main`; числа команд и реестр сходятся.
- `node scripts/links-check.mjs` — чисто.
- Деплой — только после «да»; сначала стенд `tgbridge-test`.
