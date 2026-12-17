# Plane: ротация postgres/rabbitmq и восстановление после `AMQP_URL` (17.12.2026)

Основание: P1.1 (ротация секретов); PR #972
(https://github.com/vdovets/Stratum/pull/972, merge `9cda7aaa`), исправления —
PR #973 (https://github.com/vdovets/Stratum/pull/973, merge `6d3c58e0`). Бэкап перед ротацией:
`/workspace/inbox/backups/20261217T103246Z-plane-rotate/plane.json` (600).

## Что сделано

- `scripts/plane-secrets-rotate.mjs --apply` (17.12 ~10:32 UTC): ротированы
  `POSTGRES_PASSWORD` и `RABBITMQ_DEFAULT_PASS` (значения не печатались);
  Portainer Env обновлён, стек пересоздан. Новые пароли проверены через
  `psql -h "$PGHOST"` и `rabbitmqctl authenticate_user`, старые отклоняются
  (SCRAM/брокер). `compose-secrets-scan --check` после правки: `hits=0`.
- **Инцидент/исправление:** в live-compose Plane строка `AMQP_URL` была
  `${RABBITMQ_USER:-plane:<старый пароль>@plane-mq:5672/plane}` (литерал в
  default-значении, старый сканер его не видел). После ротации API/worker
  получили 403 AMQP и перезапускались; исправлена строка на
  `amqp://${RABBITMQ_USER:-plane}:${RABBITMQ_DEFAULT_PASS}@plane-mq:5672/plane`,
  стек обновлён (бэкап `20261217T103948Z-plane-amqp-fix`; значения не выводились).
  API/worker поднялись; `plane.offlinenet.io/` и `/api/instances/` — 200.
- Скрипт ротации усилен: ждёт свежие `db/mq/api/worker` + `/api/instances/`,
  проверка БД через `PGHOST` (не localhost trust), Portainer PUT с повторами;
  сканер ловит креды в `*_URL` и `${VAR:-...}` (`docs/compose-secrets.md`).

## Что учесть

- Авто-откат первого запуска не сработал из-за ранней проверки (веб-прокси
  отдавал 200, пока Portainer ещё пересоздавал контейнеры) — теперь ожидание
  исправлено; при сбое проверки после обновления — авто-откат и ручной
  `--rollback <бэкап>`.
- **Остались не ротированы:** `MINIO_ROOT_PASSWORD`/`AWS_ACCESS_KEY_ID`/
  `AWS_SECRET_ACCESS_KEY` (связаны с root-пользователем MinIO/Silo и
  литералом `MINIO_ROOT_USER` в live-compose) и beszel `KEY`/`TOKEN`
  (пара hub↔agent, нужен UI/перевыпуск агента). Плановый следующий шаг.

## Проверка / откат

```bash
node scripts/plane-secrets-rotate.mjs --plan
node scripts/plane-secrets-rotate.mjs --rollback /workspace/inbox/backups/20261217T103246Z-plane-rotate
```
