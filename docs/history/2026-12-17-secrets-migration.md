# Literal-секреты → Portainer Env — выкладка 17.12.2026

Основание: handoff 17.12 (P1.1), одобрено владельцем; PR #960
(https://github.com/vdovets/Stratum/pull/960, merge `cfc88f5e`).

## Что сделано

- `node scripts/compose-secrets-migrate.mjs --apply` перенёс literal-секреты
  из live-compose в Portainer Env (`${KEY}`), значения не печатались:
  - `beszel`: KEY, TOKEN (поля 38, 39) — добавлены в Env (2);
  - `plane`: POSTGRES_PASSWORD (совпал с существующим Env), MINIO_ROOT_PASSWORD,
    AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, RABBITMQ_DEFAULT_PASS — добавлены
    в Env (итого 18 переменных).
- Бэкап прежних compose/env (права 600, не в git):
  `/workspace/inbox/backups/20261217T085941Z-secrets-migrate/`.
- После обновления стеков Portainer перезапустил затронутые сервисы; `plane-migrator`
  отработал («No migrations to apply», «Database available!»).

## Где видно / проверка

- `node scripts/compose-secrets-scan.mjs --check` → `hits=0 repo=0 live=0`.
- `docker ps`: контейнеры `plane-*` и `beszel*` Up; `plane-web/space/admin/live`
  healthy; `plane.offlinenet.io` и `beszel.offlinenet.io` отвечают `200`.
- В Portainer Env: `plane` — 18 имён (включая 5 перенесённых), `beszel` — `KEY`,
  `TOKEN`.

## Что НЕ сделано (важно)

- Значения **не ротированы** — перенос сохранил прежние; старые значения считать
  действующими до ротации. Ротация plane (Postgres/MinIO/RabbitMQ связаны с
  сервисами) и beszel (KEY/TOKEN) — отдельным планом/окном.

## Как откатить

```bash
node scripts/compose-secrets-migrate.mjs --rollback /workspace/inbox/backups/20261217T085941Z-secrets-migrate
```
Вернёт прежние compose и env в Portainer (literal-секреты вернутся в compose).
