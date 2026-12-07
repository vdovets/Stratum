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

### Дополнение 2026-12-07: бандл DSH и версия протокола

- Бандл `@stratum/dsh-stratum-mcp` 0.1.0 установлен через `plugin_manager`
  (`include:stratum-mcp`), токен — из credential-хранилища DSH (`STRATUM_MCP_TOKEN`),
  в конфиге только ссылка на credential.
- Первая активация упала: `Server's protocol version is not supported: 2026-07-28` —
  сервер диктовал версию вместо согласования. Исправлено в PR #153: сервер отвечает
  версией, предложенной клиентом (из известного набора); контейнер перезапущен,
  бандл переактивирован (`set_plugin include:stratum-mcp enabled false` → `true`).
- Kuma: монитор id 21 «stratum-mcp» на https://mcp.offlinenet.io/healthz (код 2FA — от владельца).
- Проверено живыми вызовами: `mcp__stratum__market_snapshot` вернул цену, фандинг, OI
  и доминацию (`updated_at` свежий); `mcp__stratum__recent_signals` — пустой журнал
  (сигналов сейчас нет), ошибок нет.

Откат: Portainer → Stacks → `stratum-mcp` → Remove (без Prune); NPM → удалить
host 15 и сертификат 17; данные и аудит в `/opt/stacks/stratum-mcp/data` сохранить.
