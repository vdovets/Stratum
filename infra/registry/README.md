# Реестр тем: снимок по таймеру

Зачем: витринам (бот, портал, PWA) нужна одна и та же строка состояния, а ходить
в DSH и Plane из каждой витрины нельзя — секреты и доступ живут только в `dsh`.

Схема: `registry.timer` → `registry.service` → `/usr/local/sbin/registry-run` →
`docker exec dsh node /workspace/scripts/topics-registry.mjs --bridge http://tgbridge:8098 --json` →
`/workspace/inbox/registry/registry.json`.

- **Раз в 5 минут**, окно как у движка Plane (`infra/plane/engine/`).
- **Запись внутри контейнера**: `docker exec` создаёт каталог и пишет `tmp` + `mv`
  внутри `dsh` (на хосте каталога `/workspace` нет — это том ).
  При ошибке старый снимок остаётся: витрины показывают прошлый факт, а не пустоту.
- **Замок** `/run/registry.lock`: два прогона одновременно не пишут один файл.
- **Мост не нагружается**: реестр не ходит в Telegram, он читает состояние моста
  из файла (`scripts/fetch-bridge-state.sh`) и API DSH/Plane.

## Установка (на хосте, под root)

```
sudo /srv/stratum/volume/infra/registry/install.sh
```

Проверка:

```
systemctl --no-pager list-timers registry.timer
systemctl start registry.service
cat /srv/stratum/volume/inbox/registry/registry.json | head -5
```

Откат: `sudo /srv/stratum/volume/infra/registry/uninstall.sh`.

## Что читает реестр

| Источник | Откуда | Зачем |
|---|---|---|
| Сессии DSH | API `dsh` | имя, каталог, цель, архив |
| Задачи Plane | API Plane (slug `workspace`, `crypto-project`) | номер, состояние, метки |
| Темы Telegram | `inbox/bridge/state.json` | имя темы и номер потока |
| Состояние движка | `inbox/planner/engine-state.json` | номер, заведённый движком |

Только чтение: ни DSH, ни Plane реестр не меняет — это записано и в коде.
