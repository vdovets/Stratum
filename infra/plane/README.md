# Plane CE — стенд системы задач

Стенд для выбора open-source-системы. Поднят 2026-12-08 в Portainer (стек `plane`,
id 17) на `plane.offlinenet.io`, пока без TLS (ждёт DNS).

## Что внутри

Официальный compose Plane Community Edition (10 сервисов): `web`, `api`, `worker`,
`beat-worker`, `migrator`, `space`, `admin`, `live`, `proxy` (Caddy), `plane-db`
(postgres:15.7), `plane-redis` (valkey), `plane-mq` (rabbitmq), `plane-minio` (S3).
Образы — `${APP_RELEASE:-stable}` = `makeplane/plane-*:stable`.

Отличия от официального compose (наши правки):

- убран `proxy`-публикаци: порты 80/443 не публикуются, NPM проксирует на
  `plane-proxy-1:80` (Caddy внутри делает маршруты `/api`, `/spaces`, `/god-mode`, `/live`);
- убраны `deploy:`-блоки (standalone compose в Portainer их не исполняет);
- `plane-proxy-1` подключён к `plane_default` и внешней `proxy_net`;
- секреты — через Env стека (см. ниже).

## Env стека (Portainer)

`SECRET_KEY`, `LIVE_SERVER_SECRET_KEY`, `POSTGRES_PASSWORD`, `RABBITMQ_PASSWORD`,
`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `WEB_URL=https://plane.offlinenet.io`,
`APP_DOMAIN=plane.offlinenet.io`, `CORS_ALLOWED_ORIGINS=https://plane.offlinenet.io`,
`SITE_ADDRESS=:80`, `USE_MINIO=1`, `APP_RELEASE=stable`.

## Проверка

- Portainer → Stacks → `plane`: 13 контейнеров running; `plane-web-1`, `plane-space-1`,
  `plane-admin-1` — healthy; `plane-api-1` — Up.
- `curl -H "Host: plane.offlinenet.io" http://82.23.177.216/` → HTML Plane.
- NPM host id 17: `plane.offlinenet.io` → `plane-proxy-1:80`.

## После DNS

A `plane` → `82.23.177.216`, затем `node /tmp/npm-cert.mjs --domains plane.offlinenet.io --host-id 17`.
Регистрация: первый пользователь (владелец) — админ workspace; агент приглашается
как участник с правами админа проекта + официальный `plane-mcp-server`.

## Откат

Portainer → Stacks → `plane` → Delete (volumes удаляются); NPM host 17 удалить;
DNS `plane` удалить.
