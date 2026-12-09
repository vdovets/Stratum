# Стек `tgbridge` — инфраструктура

Здесь только инфраструктура: `docker-compose.yml`, секреты и данные стека на сервере
(`/opt/stacks/tgbridge/{secrets,data}`). Код бота живёт в
[`projects/tgbridge`](../../projects/tgbridge/README.md).

Переменные окружения стека: `GEMINI_API_KEY` (голос), `DSH_HOME`, `AUTO_SYNC_AREAS` —
области авто-синхронизации через запятую; при старте они добавляются в состояние
бота, дальше их можно выключать командой `/sync auto`. Без переменной авто-синхронизация
выключена, как раньше.

Инструменты Telegram (1.20.0) — флаги `TELEGRAM_EPHEMERAL`, `TELEGRAM_REACTIONS`,
`TELEGRAM_TOPIC_ICONS`, `TELEGRAM_INLINE`, `TELEGRAM_MENU_BUTTON`(env читается при
запуске — нужен рестарт контейнера), поведение и откат —
[docs/telegram-tools.md](../../docs/telegram-tools.md).

`GROUPS` — группы по областям: `имя=chat_id[:область]` через `;` (1.19.0). Новая
тема создаётся в группе своей области, чаты из `GROUPS` допускаются автоматически.
Без переменной — одна основная группа, как раньше. Инструкция владельцу —
[docs/groups.md](../../docs/groups.md).

Деплой кода: `scripts/deploy-tgbridge.sh` (кладёт `bridge.js` и `src/` в
`/opt/stacks/tgbridge/app`, точка входа в compose — `/app/bridge.js` — не меняется).
