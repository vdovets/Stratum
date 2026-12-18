# Literal-секреты в compose: скан без печати значений (17.12.2026)

P1-долг из отчёта «индустриальный стандарт»: literal-пароли в live-compose
plane/beszel. Скрипт `scripts/compose-secrets-scan.mjs` ищет такие литералы в
`environment`-подобных присваиваниях compose (repo + live Portainer) и печатает
**только имя ключа, стек и номер строки** — значения не выводятся и не
сохраняются. Секреты в отчёте/чате не появляются; для проверки формы файла —
`bash scripts/secret-shape.sh <путь>`.

## Запуск

```bash
node scripts/compose-secrets-scan.mjs --check                 # exit 1 при находках
node scripts/compose-secrets-scan.mjs --check --json          # машинный отчёт
node scripts/compose-secrets-scan.mjs --check --repo-only     # без Portainer
node scripts/compose-secrets-scan.mjs --check --stack plane
node scripts/compose-secrets-scan.mjs --check --out var/compose-secrets.json
```

Токен — `/run/secrets/portainer-token` (`PORTAINER_TOKEN_FILE`), база —
`PORTAINER_URL`, endpoint — `PORTAINER_ENDPOINT` (по умолчанию `3`).

## Что считается литералом

- Ключ похож на секрет: `password|passwd|pwd|secret|token|api_key|apikey|
  access_key|private_key|client_secret|credential|auth|_pass|_key`
  (точное `KEY` тоже — beszel), кроме безопасных суффиксов
  `_file|_path|_dir|_name|_user|_username|_enabled|_ttl|_expiry|_timeout|_url|_limit`.
- Значение не пустое, не `true/false/null`, не ссылка `${VAR}`, `$VAR`,
  `$VAR:-default`, не `/run/secrets/...` и не `secrets/...`.
- Сканируются и обычные `environment:`, и YAML-якоря `x-*-env: &anchor`
  (plane), и список `- KEY=value`.

Ложные срабатывания возможны для несекретных ключей с `KEY/PASS/AUTH` в имени —
проверять по имени ключа и назначению сервиса, значения читать только через
`secret-shape.sh`/на хосте, не в чат.

## Срез 17.12 (живой read-only прогон)

`hits=7 repo=0 live=7`:

- `beszel`: `KEY` (строка 38), `TOKEN` (строка 39).
- `plane`: `POSTGRES_PASSWORD` (5), `MINIO_ROOT_PASSWORD` (21), `AWS_ACCESS_KEY_ID`
  (25), `AWS_SECRET_ACCESS_KEY` (26), `RABBITMQ_DEFAULT_PASS` (46).

Значения не печатались и в отчёт не записывались. В репозитории литералов нет
(`repo=0`) — то есть долг ровно в live-конфигах Portainer.

## План закрытия (P1.1, ещё НЕ выполнен)

1. **Ротация**: после переноса каждый из 7 секретов заменить новым (сначала
   согласовать связность: Postgres/MinIO/RabbitMQ — пароли в сервисах plane;
   beszel KEY/TOKEN — ключ и токен агента/сервера). Старые считать
   скомпрометированными. Значения — только на хосте/в Portainer, не в git/чате.
2. **Перенос**: Docker secrets (`/run/secrets/...`, `secrets:` в compose) или
   Portainer env (`${VAR}`) — по правилу подписанных стеков; repo compose
   обновить с ссылками `${VAR}`/`secrets:` и комментариями.
3. **Выкладка**: бэкап стека (`portainer-stack.mjs export`), применение через
   Portainer, пересоздание сервисов, проверка входа Plane/Beszel, затем
   `compose-secrets-scan.mjs --check` → `hits=0`, дрейф — `compose-drift.mjs`.
4. **Журнал**: `docs/history/` после выкладки; до этого — только план.

Применение меняет прод-конфиги и требует явного «да» владельца + окна
обслуживания (перезапуск plane-сервисов/агента beszel).

## Проверки

- `node --test scripts/compose-secrets-scan.test.mjs` — 3/3 (юниты + repo-only
  CLI; проверяется отсутствие значений в stdout).
- Живой `--check` на 17.12 — 7 находок, отчёт выше.

## Перенос в Portainer Env (17.12.2026)

- Скрипт `scripts/compose-secrets-migrate.mjs`: `--plan` (только ключи/строки),
  `--apply` (бэкап 600 в `inbox/backups/<штамп>-secrets-migrate/` → замена literal на
  `${KEY}` + KEY в Portainer Env → проверка → авто-откат), `--rollback <каталог>`.
- Тесты `scripts/compose-secrets-migrate.test.mjs` — 3/3 (mock Portainer; значения не в stdout).
- Живой `--plan` 17.12: beszel — KEY@38, TOKEN@39 (env-add); plane — POSTGRES_PASSWORD@5
  (env-match) + MINIO_ROOT_PASSWORD@21, AWS_ACCESS_KEY_ID@25, AWS_SECRET_ACCESS_KEY@26,
  RABBITMQ_DEFAULT_PASS@46 (env-add). **Применено 17.12** (PR #960, merge `cfc88f5e`): beszel — 2, plane — 5;
  `compose-secrets-scan --check` → `hits=0`; бэкап `20261217T085941Z-secrets-migrate`; значения сохранены,
  ротация — следующий шаг; история — `docs/history/2026-12-17-secrets-migration.md`.

## Ротация секретов Plane (17.12.2026)

- `compose-secrets-scan` теперь ловит литеральные креды в `*_URL` и в `${VAR:-...}` (тест 4/4);
  живой скан после исправления `AMQP_URL`: hits=0.

- Скрипт `scripts/plane-secrets-rotate.mjs`: `--plan` (только имена ключей и их наличие),
  `--apply [--keys postgres,rabbitmq]` (бэкап 600 → смена пароля в живой БД/брокере через
  stdin-скрипты без значений в argv → Portainer Env `POSTGRES_PASSWORD` / `RABBITMQ_DEFAULT_PASS`
  → ожидание пересоздания контейнеров и `/api/instances/` → проверка новыми паролями через `PGHOST`
  (SCRAM, не localhost trust); при ошибке — авто-откат с повтором Portainer PUT), `--rollback <каталог>`.
- 17.12 ротированы и проверены `POSTGRES_PASSWORD` и `RABBITMQ_DEFAULT_PASS`; старые пароли
  отклоняются по SCRAM. История/инцидент с `AMQP_URL` — `docs/history/2026-12-17-plane-secret-rotation.md`.
- Тест `scripts/plane-secrets-rotate.test.mjs` — 7/7 (mock Portainer/ssh; значения не печатаются).
- 18.12 ротированы и проверены `MINIO_ROOT_USER`, `MINIO_ROOT_PASSWORD`, `AWS_ACCESS_KEY_ID`,
  `AWS_SECRET_ACCESS_KEY` (Plane, литерал `MINIO_ROOT_USER` заменён на `${MINIO_ROOT_USER}`) и
  beszel `KEY`/`TOKEN` скриптами `plane-minio-rotate.mjs` / `beszel-key-rotate.mjs` по «да» владельца;
  `--plan` после: plane — literal=false, ключи согласованы, bucket найден; beszel — token_matches=true, key_matches=true.
  проверено: 2026-12-18, планами обоих скриптов и apply; бэкапы — `/workspace/inbox/backups/20261218T171153Z-plane-minio-rotate`,
  `/workspace/inbox/backups/20261218T171342Z-beszel-key-rotate`; история — `docs/history/2026-12-18-plane-beszel-rotate.md`.
