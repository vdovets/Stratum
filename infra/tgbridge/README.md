# Стек `tgbridge` — инфраструктура

Здесь только инфраструктура: `docker-compose.yml`, секреты и данные стека на сервере
(`/opt/stacks/tgbridge/{secrets,data}`). Код бота живёт в
[`projects/tgbridge`](../../projects/tgbridge/README.md).

Переменные окружения стека: `GEMINI_API_KEY` (голос), `DSH_HOME`, `AUTO_SYNC_AREAS` —
области авто-синхронизации через запятую; при старте они добавляются в состояние
бота, дальше их можно выключать командой `/sync auto`. Без переменной авто-синхронизация
выключена, как раньше.

Деплой кода: `scripts/deploy-tgbridge.sh` (кладёт `bridge.js` и `src/` в
`/opt/stacks/tgbridge/app`, точка входа в compose — `/app/bridge.js` — не меняется).
