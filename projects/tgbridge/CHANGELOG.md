# Changelog

Формат: [Keep a Changelog](https://keepachangelog.com/ru/1.1.0/),
версии — [SemVer](https://semver.org/lang/ru/). Даты в UTC.

## [Unreleased]

### Added

- Метрики доставки зеркала и очередь/занятость агента (этап 2, в работе).

## [1.3.0] — 2026-12-01

### Added

- Ежедневный отчёт о бэкапах в выделенную тему: `/backup watch` / `/backup off`.
- Версия моста в `/health` (для поддержки и мониторинга).

### Fixed

- Деплой копирует `package.json` в `/app` и проверяет `/health` после рестарта:
  первый прогон 1.3.0 уходил в crash-loop без `package.json`.

## [1.2.0] — 2026-12-01

### Added

- Зеркало ответов ассистента из веба в тему (`🤖 (веб) …`): ход, начатый в вебе,
  виден в теме целиком.
- Подавление зеркала на время хода из Telegram — ответы не дублируются с `tasks.js`.
- Догон `assistant/message` после реконнекта; дедупликация по `seq`.

## [1.1.0] — 2026-12-01

### Added

- Модель привязок `state.bindings` со статусами `pending/active/stale/orphan`,
  инвариант одной primary-темы на сессию, миграция со старого `state.threads`
  и совместимая проекция для отката.
- `reconcile()`: сверка с `session/list` и архивом при старте, после `/open`,
  перед `/sync` и раз в 5 минут; проверка живости темы и авто-снятие привязки.
- Watcher: один на сессию, несколько целей (`--alias`), backoff 3 с → 30 с → 5 мин,
  догон пропущенных сообщений по курсору на реконнекте.
- Команды `/rebind`, `/unbind`, `/bindings`; `/open` с флагами `--alias`/`--move`
  и выбором из списка при неоднозначном названии.
- Ошибки доставки зеркала больше не глотаются: лог, счётчик, уведомление в General.

### Fixed

- B1–B12: привязка сразу поднимает watcher, вторая тема не молчит, мёртвые темы
  и сессии очищаются, `/sync` не считает stale привязанным, General снимается,
  `TOPIC_NOT_MODIFIED` не считается ошибкой, `checkedAt` обновляется.
- `store.save()` создаёт каталог состояния, а не жёстко `/data`.

## [1.0.0] — 2026-12-01

### Added

- Разбиение `infra/tgbridge/bridge.js` на 25 модулей в `projects/tgbridge/src/`.
- Тесты `node:test` без сети, проверка шапок `@file/@role`, деплой каталогом
  с бэкапами и smoke-тестом API.
- Страница кода на портале из исходников.

[Unreleased]: https://github.com/vdovets/Stratum/compare/tgbridge-v1.3.0...HEAD
[1.3.0]: https://github.com/vdovets/Stratum/releases/tag/tgbridge-v1.3.0
[1.2.0]: https://github.com/vdovets/Stratum/releases/tag/tgbridge-v1.2.0
[1.1.0]: https://github.com/vdovets/Stratum/releases/tag/tgbridge-v1.1.0
[1.0.0]: https://github.com/vdovets/Stratum/releases/tag/tgbridge-v1.0.0
