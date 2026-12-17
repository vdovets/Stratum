# Ротация MinIO/AWS Plane и beszel KEY/TOKEN (17.12.2026)

Основание: владелец — «делаем» по списку долгов; PR
[#1024](https://github.com/vdovets/Stratum/pull/1024) (merge `d0316fa5`).

## Plane: MinIO/AWS-ключи и литерал `MINIO_ROOT_USER`

- `scripts/plane-minio-rotate.mjs --apply` (17.12 ~19:58 МСК): в live-compose
  Plane `MINIO_ROOT_USER` был литералом (совпадал с `AWS_ACCESS_KEY_ID`);
  заменён на `${MINIO_ROOT_USER}`; Portainer env обновлён:
  `MINIO_ROOT_USER`, `MINIO_ROOT_PASSWORD`, `AWS_ACCESS_KEY_ID`,
  `AWS_SECRET_ACCESS_KEY`. Значения не печатались.
- Бэкап: `/workspace/inbox/backups/20261217T165834Z-plane-minio-rotate/plane.json`
  (600).
- Проверки: `--check` → `literal=false`, ключи согласованы; S3 через
  `mc ls local/<bucket>` внутри MinIO — ок; `plane.offlinenet.io/` и
  `/api/instances/` — **200**; старые ключи MinIO — **OLD_REJECTED**;
  `compose-secrets-scan --check` → `hits=0 repo=0 live=0`; контейнеры
  minio/api/worker running.
- Первый запуск выявил ошибку проводки `updateStack` (до изменения прода,
  API остался 200, literal не изменился) — исправлено и повторено; авто-откат
  при ошибке предусмотрен.
- Откат: `node scripts/plane-minio-rotate.mjs --rollback /workspace/inbox/backups/20261217T165834Z-plane-minio-rotate`.

## Beszel: KEY/TOKEN (hub↔agent)

- `scripts/beszel-key-rotate.mjs --apply` (17.12 ~20:09 МСК): сгенерирован
  новый SSH-ключ хаба (`/opt/stacks/beszel/data/id_ed25519`), обновлён
  `fingerprints.token` в `data.db`, Portainer env `KEY`/`TOKEN`, перезапущены
  `beszel` и `beszel-agent`. Значения не печатались.
- Бэкап: `/workspace/inbox/backups/20261217T170925Z-beszel-key-rotate/`
  (`beszel.json` 600 + хост-копии `id_ed25519.before`, `data.db.before`).
- Проверки после: `--plan` → `rows=1 token_matches=true key_matches=true`;
  `https://beszel.offlinenet.io/` — **200**; в логе агента
  `WebSocket connected host=beszel.offlinenet.io`; контейнеры running.
- Откат: `node scripts/beszel-key-rotate.mjs --rollback /workspace/inbox/backups/20261217T170925Z-beszel-key-rotate`.

## Документы и проверки

- `docs/admin-scripts.md`, `docs/tasks/README.md` дополнены операциями;
  тесты `plane-minio-rotate.test.mjs` 3/3, `beszel-key-rotate.test.mjs` 2/2;
  `check-secrets`, `links-check`, `releases --check`, `inventory --check`,
  `portal-sync --check` — зелёные.

## Осталось

Trivy `fixable=2613` — разбор/обновление образов (отдельно); 8443 — ручное
решение владельца (TCP открыт, TLS `www.microsoft.com`, ufw ALLOW нет; не
менялось).
