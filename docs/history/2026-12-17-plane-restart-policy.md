# Plane: restart-политика `unless-stopped` (17.12.2026)

Основание: P1-долг после перезагрузки хоста; PR #974
(https://github.com/vdovets/Stratum/pull/974, merge `6b80f22a`).

## Что сделано

- В `infra/plane/docker-compose.yml` всем 13 сервисам добавлен
  `restart: unless-stopped`.
- `scripts/plane-restart-policy.mjs --apply`: бэкап `plane.json` (600) в
  `/workspace/inbox/backups/20261217T104813Z-plane-restart`, правка live-compose
  в Portainer, PUT с повторами, ожидание свежих контейнеров проекта `plane`,
  проверка политики и `GET /api/instances/`, авто-откат при ошибке.
- Живое применение: 13 сервисов обновлены; все контейнеры Plane —
  `restart=unless-stopped`, `plane.offlinenet.io` и `/api/instances/` — 200;
  `compose-secrets-scan --check` — `hits=0`. До этого пересозданные api/worker/db/mq
  имели `restart=no` (правилось после ребута вручную).
- Портал/доки: `docs/tasks/README.md`, `docs/portal/plane.md`,
  `docs/admin-scripts.md`; тест `scripts/plane-restart-policy.test.mjs` 3/3.

## Проверка / откат

```bash
node scripts/plane-restart-policy.mjs --plan
# ожидается: repo/live без политики — нет, изменится — ничего
node scripts/plane-restart-policy.mjs --rollback /workspace/inbox/backups/20261217T104813Z-plane-restart
```
