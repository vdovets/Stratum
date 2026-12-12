---
topic: Linux и настройка серверов — 2-я часть PDF про хост
branch: feat/secrets-read-guard-1
worktree: .worktrees/secrets-read-guard-1
pr: "#456"
status: сделано, ждёт мержа владельца
date: 2026-12-12
guards: pending
---
# Сессия 2026-12-12 — Linux и настройка серверов
## Цель и контракт
Цель: разобрать 2-ю часть PDF как задачу администратора и закрыть пробелы.
Контракт: у каждой рекомендации вердикт и файл; бэкап не трогаем, плагинов не ставим.
## План
1. Граница на чтение секретов — done (`@stratum/control` 0.6.0, §27).
2. Ревизия хоста — done ([review](../host-review-2026-12-12.md)).
3. Второй узел — снят владельцем 12.12.
## Сделано
- Чтение профиля DSH, `secrets/`, `.env` и ключей спрашивает подтверждение в любом
  режиме; 6 тестов, всего 53.
- `scripts/host-pulse.mjs` — регламент «Хост» 07:30, тема Telegram «Хост»; 5 тестов,
  CI, [правила](../host/README.md).
- `infra/ops-runner/` в git + `backup_log`; факты «только с хоста» — [inventory](../inventory.md).
- Бэкап: `HTTP 401` от Диска (протух токен); пометка в [backup-checks](../backup-checks.md).
## Проверки
- `dsh-control` 53/53, `host-pulse` 5/5, `links`/`secrets`/`check-branch` — чисто.
- `ops-runner` перезапущен: `/run/backup_log` и `/run/resources` — 200.
## Открыто
- Мерж #456 — владелец (PR меняет workflows), потом включается расписание.
- Перезапуск DSH для границы; токен Диска — установка за агентом.
## Сомнения
- Первый вывод «SSH к хосту нет» был ошибкой; `bash` не закрыт (риск в §27).
## Публикация
нет
## Дифф
- `infra/dsh-control`, `infra/ops-runner`, `scripts/host-pulse*`, `docs/host*`,
  `docs/inventory.md`, `docs/backup-checks.md`, `docs/control-and-safety.md`, CI.
Простыми словами: сервер сам рассказывает о состоянии, а токены — только с вопросом.
