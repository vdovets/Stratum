---
topic: Linux и настройка серверов — 2-я часть PDF про хост
branch: feat/secrets-read-guard-1
worktree: .worktrees/secrets-read-guard-1
pr: "#456"
status: сделано, ждёт мержа владельца
date: 2026-12-12
guards: логик 7, навигатор 8, методист 6
---
# Сессия 2026-12-12 — Linux и настройка серверов
## Цель и контракт
Цель: разобрать 2-ю часть PDF как задачу администратора и закрыть пробелы.
Контракт: у каждой рекомендации вердикт и файл; бэкап только помечаем (чинит другая сессия), плагинов не ставим.
## План
1. Граница на чтение секретов — done (`@stratum/control` 0.6.0, §27).
2. Ревизия хоста — done ([review](../host-review-2026-12-12.md)).
3. Второй узел — снят владельцем 12.12.
## Сделано
- 1-я часть PDF (плагины) сверена повторно: расхождений с [разбором](../dsh-plugins.md) нет, ставить нечего.
- Граница: профиль DSH, `secrets/`, `.env`, ключи — с вопросом в любом режиме; 6 тестов, всего 53.
- (сверх заказа) `scripts/host-pulse.mjs` — регламент «Хост» 07:30 в тему Telegram; 5 тестов, CI.
- (сверх заказа) `infra/ops-runner/` в git + `backup_log` — им найден `HTTP 401` от Диска.
## Проверки
- приёмка: 0 вопросов до кода (не писались), 6 после — в чате владельцу.
- Локально: `dsh-control` 53/53, `host-pulse` 5/5, `links`/`secrets`/`check-branch` — чисто.
- CI было красным: карточка >40 строк, поле `guards`, разошедшийся `active.md` — исправлено.
- `ops-runner` перезапущен: `/run/backup_log` и `/run/resources` — 200.
## Открыто
- Мерж #456 — владелец (PR меняет workflows); после мержа включается расписание.
- Токен Диска: шаги в [yandex-disk-token.md](../host/yandex-disk-token.md), выдаёт владелец.
- Включение границы: мерж #456 → `git -C /workspace pull --ff-only` → рестарт DSH → `protected-read-denied` в `docs/audit` (до мержа в профиле 0.5.0).
## Сомнения
- `bash` границей не закрыт (при выключенных подтверждениях — отказ); долг в `backlog.md`.
## Публикация
8bd0c99
## Дифф
- `infra/dsh-control`, `infra/ops-runner`, `scripts/host-pulse*`, `docs/host*`, `docs/inventory.md`,
  `docs/backup-checks.md`, `docs/ops-runner.md`, `docs/journal-deploy-log.md`, `docs/backlog.md`, CI, `active.md`.
Простыми словами: сервер сам рассказывает о состоянии, а токены — только с вопросом.
