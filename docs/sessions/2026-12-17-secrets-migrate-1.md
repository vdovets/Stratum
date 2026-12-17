---
topic: Literal-секреты live-compose → Portainer Env (P1.1)
branch: feat/secrets-migrate-1
worktree: .worktrees/secrets-migrate-1
pr: —
status: в работе
date: 2026-12-17
guards: логик 1, навигатор 1, методист 1
---
# Сессия 2026-12-17 — перенос literal-секретов
## Цель и контракт
Цель: убрать literal-секреты из live-compose Portainer, перенеся их в Env (`${KEY}`), без печати значений.
Контракт: `--plan` показывает только ключи/строки; `--apply` делает бэкап 600, обновляет compose/env, проверяет, при ошибке авто-откат; `--rollback` возвращает прежние compose/env; при env-конфликте — отказ.
## Сделано
- `scripts/compose-secrets-migrate.mjs` + `scripts/compose-secrets-migrate.test.mjs` (3/3; mock Portainer, значения не в stdout).
- Живой `--plan`: beszel KEY@38, TOKEN@39 (env-add); plane POSTGRES_PASSWORD@5 (env-match), MINIO_ROOT_PASSWORD@21, AWS_ACCESS_KEY_ID@25, AWS_SECRET_ACCESS_KEY@26, RABBITMQ_DEFAULT_PASS@46 (env-add).
- `docs/compose-secrets.md`, `docs/admin-scripts.md`.
## Проверки
- `node --test scripts/compose-secrets-migrate.test.mjs` — 3/3; `node --check`; живой `--plan` (только имена ключей).
## Сомнения
- Ротация значений — следующий шаг (plane-сервисы связаны: Postgres/MinIO/RabbitMQ; beszel KEY/TOKEN — агент/хаб); перенос сохраняет значения.
- приёмка: 0 вопросов, до кода; носитель /root/.dsh/attachments/v1/files/a1/a16e28369ed632c03769ad6e6091bc5ed2389f9107ac417cfc8d70f25ce65388/2026-12-17-server-industrial-standard.md (handoff 17.12).
## Публикация
нет
## Открыто
- Применение `--apply` после мержа PR; откат — `--rollback <бэкап>`.
- долгов заведено: 0 / в очередь: 0.
## Дифф
- `scripts/compose-secrets-migrate.{mjs,test.mjs}`, `docs/compose-secrets.md`, `docs/admin-scripts.md`, карточка.
Простыми словами: пароли из живых compose переезжают в переменные Portainer окружения, сам файл больше не содержит значений.
