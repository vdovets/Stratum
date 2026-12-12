# Движок Plane по таймеру (режим A, SES-5)

Решение 12.12: движок «сессия DSH ↔ задача Plane» бежит **хост-таймером каждые
5 минут**, а не расписанием DSH — окно склейки ровно 5 минут, нет расхода модели,
прогон не зависит от живых сессий. Правила движка — [docs/plane-engine.md](../../../docs/plane-engine.md).

## Что здесь лежит

| Файл | Куда ставится | Зачем |
|---|---|---|
| `plane-engine.timer` | `/etc/systemd/system/` | каждые 5 минут (`OnBootSec=2min`, `AccuracySec=30s`) |
| `plane-engine.service` | `/etc/systemd/system/` | один прогон, `Type=oneshot`, `Nice=10` |
| `plane-engine-run.sh` | `/usr/local/sbin/plane-engine-run` | прогон в контейнере, лог, `flock` от перекрытия |
| `plane-engine.logrotate` | `/etc/logrotate.d/plane-engine` | лог не растёт бесконечно |
| `install.sh` / `uninstall.sh` | — | установка и снятие одной командой |

## Почему `docker exec dsh`, а не «node на хосте»

Секрет Plane (`/run/secrets/plane.env`) и доступ к API DSH, которым движок читает
сессии, живут **в контейнере `dsh`**. Копировать их на хост — вторая точка утечки и
вторая правда о слаге воркспейса. Поэтому таймер лишь запускает прогон внутри
контейнера, где ровно те же условия, что у ручного `node scripts/plane-engine.mjs`.

## Установка (после мержа PR и «да» владельца)

Порядок важен: файлы таймера и флаг `--alert-on-error` должны быть в `main`.
Дерево на хосте `/srv/stratum/volume` — это `main`, поэтому `install.sh` берётся
оттуда, а не из ветки; таймер без мержа запустит старый движок и будет падать
каждые 5 минут без алерта.

```
sudo /srv/stratum/volume/infra/plane/engine/install.sh
systemctl --no-pager list-timers plane-engine.timer
tail -20 /var/log/plane-engine.log
sudo systemctl start plane-engine.service   # ручной прогон вне расписания
```

Идемпотентно: повторный запуск обновляет файлы и перезапускает таймер.

## Как понять, что работает

- `systemctl list-timers plane-engine.timer` — `NEXT` каждые 5 минут.
- `/var/log/plane-engine.log` — строка `exit=0` каждые 5 минут и отчёт движка.
- Ошибка прогона → тема «Планер · алерты» (7450), не чаще раза в час на один и тот же
  сбой (`--alert-on-error`); если лёг сам контейнер `dsh`, алерта не будет — смотреть
  `journalctl -u plane-engine.service` и лог.
- Отчёт «сколько задач завёл / сколько меток поставил» — в логе: `✚`, `🏷`, `✔`, `·`.

## Откат

```
sudo /srv/stratum/volume/infra/plane/engine/uninstall.sh
```

Таймер и скрипт снимаются; лог и `inbox/planner/engine-state.json` остаются.
Задачи, созданные движком, этим не откатываются — их видно по `createdTaskId` в
состоянии и удаляют руками в Plane.
