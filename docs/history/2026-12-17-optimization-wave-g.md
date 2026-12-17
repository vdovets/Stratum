# Волна G — упрощение runtime-таймера после переноса лимитов (2026-12-17)

После волны F (лимиты в compose/Portainer) таймер `stratum-opt-runtime` больше не должен «сторожить» 40 контейнеров — источник истины теперь compose. Скрипт: `scripts/tune-wave-g-trim-timer.mjs` (`--status|--apply|--rollback`).

## Что изменено
- `/usr/local/bin/stratum-opt-runtime.sh`: из списка LIMITS оставлен только `portainer 536870912 805306368` (standalone, вне стека). Остальные 39 контейнеров — в compose (волна F).
- Сохранены runtime-настройки: Valkey (`maxmemory 209715200`, `allkeys-lru`) и RabbitMQ (`watermark absolute 600MiB`, status `0.6291 gb`) — они не выражаются текущим compose; таймер возвращает их после пересоздания `plane` в пределах 5 минут.
- `stratum-opt-runtime.timer` перезапущен и активен; сервис запускался вручную — сразу восстановил Valkey/RabbitMQ после пересоздания plane.
- Проверено: timer active, portainer mem 536870912 / swap 805306368, valkey maxmemory 209715200 / policy allkeys-lru, rabbit 0.6291 gb, 42 running / 0 restarting / 0 unhealthy, `nginx -t` OK.
- Откат протестирован (старый 40-строчный скрипт возвращён, затем финально применён новый).
- Бэкап: `/root/stratum-opt-backup/wave-g-2026-12-17T0653/stratum-opt-runtime.sh.before`; отчёт `.tmp/optimization/wave-g-wave-g-2026-12-17T0653.json`; состояние `.tmp/optimization/wave-g-state.json`.

## Откат
`node scripts/tune-wave-g-trim-timer.mjs --rollback` — вернуть прежний скрипт из бэкапа, перезапустить таймер и сервис.
