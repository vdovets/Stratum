---
topic: Ротация секретов Plane — postgres и rabbitmq
branch: feat/plane-rotate-1
worktree: .worktrees/plane-rotate-1
pr: —
status: в работе
date: 2026-12-17
guards: логик 1, навигатор 1, методист 1
---
# Сессия 2026-12-17 — ротация секретов Plane
## Цель и контракт
Цель: безопасно ротировать `POSTGRES_PASSWORD` и `RABBITMQ_DEFAULT_PASS` Plane (Portainer Env + живая БД/брокер) без печати значений.
Контракт: `--plan` только имена; `--apply` — бэкап 600, смена паролей через stdin, обновление Env, проверка HTTP/новыми паролями, авто-откат при ошибке; `--rollback`; тесты.
## Сделано
- `scripts/plane-secrets-rotate.mjs` + `scripts/plane-secrets-rotate.test.mjs` (7/7): `buildPostgresChangeScript`/`buildRabbitChangeScript` (пароли не в argv, shQuote/SQL-экранирование), `rotatePlane`, `rollbackBackup`, CLI `--plan/--apply/--rollback`.
- Документация: `docs/admin-scripts.md` (строка), `docs/compose-secrets.md` (раздел; MinIO/AWS и beszel явно вне текущего шага).
## Проверки
- `node --test scripts/plane-secrets-rotate.test.mjs` — 7/7; `node --check`; живой `--plan` и `--apply` — после мержа PR (бэкап + проверка HTTP 200/новых паролей).
## Открыто
- Живая ротация postgres/rabbitmq и история — после мержа; затем MinIO/AWS-ключи и beszel KEY/TOKEN отдельным планом.
- долгов заведено: 1 / в очередь: 1.
## Сомнения
- Смена паролей до обновления стека даёт короткое окно, когда старые env не подходят для новых соединений; Portainer сразу перезапускает стек, при сбое — авто-откат. MinIO/AWS/beszel не трогаем в этом шаге из-за связанности и риска.
- приёмка: 0 вопросов, до кода; носитель /root/.dsh/attachments/v1/files/a1/a16e28369ed632c03769ad6e6091bc5ed2389f9107ac417cfc8d70f25ce65388/2026-12-17-server-industrial-standard.md (handoff 17.12).
## Публикация
нет
## Дифф
- `scripts/plane-secrets-rotate.{mjs,test.mjs}`, `docs/admin-scripts.md`, `docs/compose-secrets.md`, карточка.
Простыми словами: скрипт меняет пароли базы и очереди Plane, обновляет их в Portainer, проверяет и умеет вернуть всё назад; на печать значения не попадают.
