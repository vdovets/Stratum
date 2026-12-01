# Стек `tgbridge` — инфраструктура

Здесь только инфраструктура: `docker-compose.yml`, секреты и данные стека на сервере
(`/opt/stacks/tgbridge/{secrets,data}`). Код бота живёт в
[`projects/tgbridge`](../../projects/tgbridge/README.md).

Деплой кода: `scripts/deploy-tgbridge.sh` (кладёт `bridge.js` и `src/` в
`/opt/stacks/tgbridge/app`, точка входа в compose — `/app/bridge.js` — не меняется).
