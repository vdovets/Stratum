# Журнал деплоя `stratum-mcp`

Одна запись на выкладку. Версии, факты, проверки, откат — как в
[tgbridge-deploy-log.md](tgbridge-deploy-log.md).

## 2026-12-07 — stratum-mcp 0.1.0 (первая выкладка)

- Источник: PR #130 (squash `e8a4861`), ветка `feat/stratum-mcp-7` влита в `main`.
- Стек: `stratum-mcp` (Portainer id 15, endpoint 3), образ `node:24-alpine`,
  исходники монтируются из `/srv/stratum/volume/infra/stratum-mcp` (он же
  `/workspace/infra/stratum-mcp`), данные — `/opt/stacks/stratum-mcp/data`,
  секреты — `/opt/stacks/stratum-mcp/secrets` (только `tokens.json`, 600).
- Модули: `btc@0.1.0` (env `MODULES=btc`); клиенты токенов: `dsh` (allow `*`),
  `perplexity` (`recent_signals,market_snapshot`). Плейнтекст — только
  `/opt/stacks/stratum-mcp/secrets/{dsh,perplexity}.token` (600, владелец), контейнеру
  не монтируется.
- NPM: proxy-host id 15 `mcp.offlinenet.io` → `http://stratum-mcp:8090` (без Access
  List — доступ закрыт Bearer-токеном), сертификат Let's Encrypt id 17, ssl forced,
  http2. Скрипты: `scripts/npm-host.cjs`, `scripts/npm-cert.mjs`.
- Проверки: `https://mcp.offlinenet.io/healthz` → `200
  {"ok":true,"service":"stratum-mcp","version":"0.1.0"}` без данных; `POST /mcp` без
  токена → `401`; с токеном `dsh` → `200`; аудит пишет отказы (`auth_missing`).
- Не сделано на этот момент: монитор Kuma, установка DSH-бандла (нужен рестарт DSH),
  коннектор Perplexity в UI владельца. Долги — `docs/backlog.md`.

Откат: Portainer → Stacks → `stratum-mcp` → Remove (без Prune); NPM → удалить
host 15 и сертификат 17; данные и аудит в `/opt/stacks/stratum-mcp/data` сохранить.
