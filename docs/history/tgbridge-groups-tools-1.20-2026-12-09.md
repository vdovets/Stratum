# tgbridge 1.20.0: группы по областям и инструменты Telegram (2026-12-09)

Два стека одной сессии, оба влиты и выложены.

## Что сделано

- **Группы по областям (1.19.0, PR #307).** Конфиг `GROUPS`
  (`имя=chat_id[:область]`), выбор целевой группы по самому длинному совпавшему
  пути (`src/features/groups.js`), `state.groups` как проекция, чаты групп
  допускаются `applyGroupsToAllowed()`. Новые темы из `/sync`, `/sync auto` и
  кнопки «Создать темы» уходят в группу области; сессия с темой в любой группе
  второй не получает. `/topics` собирает темы всех групп: метка `[crypto]`,
  строка «Группы: …», фильтр «Эта группа»; viewer видит только свой чат.
  Community и папки чатов — ручная работа владельца, инструкция в
  [docs/groups.md](../groups.md).
- **Инструменты Telegram (1.20.0, PR #309).** Ephemeral-ответы для отказов
  (fallback «(только вам)» + удаление), реакции-статусы ⏳/👀/✅/❌ на сообщении-задаче
  (эмодзи из `REACTION_*`), цвет темы по области при создании, инлайн
  `@bot <текст>` и `@bot tag:<тег>` только для `ALLOWED_USERS`, меню-кнопка
  флагом. Решение по Mini App — «позже». Спецификация —
  [docs/telegram-tools.md](../telegram-tools.md).
- Ревью двумя осями (`code-review`): исправлены второй разбор `GROUPS`,
  видимость чужих групп viewer'у, потеря отказа при транспортном сбое ephemeral,
  эмодзи реакций не из конфига, слабые тесты T-218/T-224/T-226, противоречивые
  цифры в CONTEXT/CHANGELOG, обещание «без рестарта» в infra-README.

## Где видно

- Бот: `/health` → `"version":"1.20.0"`; `/topics` в группе — строка «Группы: …».
- Портал: `core.offlinenet.io/bot.html` (67 команд), `guide.html` — разделы
  «Группы по проектам» и «Статусы: реакции…».
- Документы: `docs/groups.md`, `docs/telegram-tools.md`, `docs/telegram-bridge.md`,
  `docs/triplex.md` §8а, CHANGELOG 1.19.0/1.20.0, реестр DC-49/DC-50.

## Деплой и откат

- Стенд `tgbridge-test` → 1.20.0 (потребовался Restart контейнера: bind-mount
  `/app` на старом inode — запись в infra-README). Прод — 2026-12-09 00:14 UTC,
  журнал — [docs/tgbridge-deploy-log.md](../tgbridge-deploy-log.md).
- Бэкапы: данные `/opt/stacks/tgbridge/data.bak-20261209-001205`, код —
  `app.bak-<штамп>` (три последних).
- Откат кода: вернуть `app.bak-<штамп>` и Restart; мягкий откат инструментов —
  флаги `TELEGRAM_*` в `secrets/bridge.env` и рестарт; групп — убрать `GROUPS`.

## Уборка

Ветки `feat/tgbridge-groups-1`, `feat/tgbridge-telegram-tools-1` влиты
(squash) и удалены, деревья `.agents/worktrees/…` убраны. `GROUPS` на проде не
задан: группы включает владелец (одна тестовая группа, затем Community) —
[docs/groups.md](../groups.md).
