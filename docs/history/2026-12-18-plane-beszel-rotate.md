# Ротация ключей Plane MinIO и beszel — 2026-12-18

Что сделано по «да» владельца (деплой/секреты):
- Plane MinIO/AWS (`MINIO_ROOT_USER`, `MINIO_ROOT_PASSWORD`, `AWS_ACCESS_KEY_ID`,
  `AWS_SECRET_ACCESS_KEY`) — `node scripts/plane-minio-rotate.mjs --apply`, литерал
  `MINIO_ROOT_USER` в live-compose заменён на `${MINIO_ROOT_USER}`.
  Бэкап (600): `/workspace/inbox/backups/20261218T171153Z-plane-minio-rotate`.
  Откат: `node scripts/plane-minio-rotate.mjs --rollback /workspace/inbox/backups/20261218T171153Z-plane-minio-rotate`.
- beszel `KEY`/`TOKEN` — `node scripts/beszel-key-rotate.mjs --apply`; пара hub↔agent
  перевыпущена, Portainer env обновлён, WebSocket/HTTP проверены.
  Бэкап (600): `/workspace/inbox/backups/20261218T171342Z-beszel-key-rotate`.
  Откат: `node scripts/beszel-key-rotate.mjs --rollback /workspace/inbox/backups/20261218T171342Z-beszel-key-rotate`.

Проверено: 2026-12-18, после apply `plane-minio-rotate --plan` → literal=false,
ключи согласованы, bucket найден; `beszel-key-rotate --plan` → rows=1,
token_matches=true, key_matches=true; значения секретов не печатались.
Правило и записи: `docs/compose-secrets.md`; долги ledger 453/454 закрыты.
