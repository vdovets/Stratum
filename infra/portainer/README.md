# Portainer: стек вместо `docker run`

Панель — сердце контура: без неё не обновить стеки и не посмотреть контейнеры.
Поэтому её обновление должно быть воспроизводимым, а не «я помню, с какими
ключами её запускали».

## Что здесь

`docker-compose.yml` — описание портейнера ровно в том виде, в каком он работает:
сокет, том `portainer_data`, сеть `proxy_net`, healthcheck на
`http://localhost:9000/api/system/status`. Портов наружу нет: вход идёт через
Nginx Proxy Manager по сети `proxy_net`.

## Переезд с ручного контейнера (одна сессия, тихое окно)

```sh
# 1. Проверить, что чужих ходов нет
node scripts/dsh-restart-guard.mjs

# 2. На хосте: остановить текущий контейнер, оставив его как точку отката
sudo docker stop portainer && sudo docker rename portainer portainer-pre-stack

# 3. Поднять стек из этого файла
sudo docker compose -f /opt/stacks/portainer/docker-compose.yml up -d

# 4. Проверить
curl -s https://infra.offlinenet.io/api/system/status    # Version 2.45.5
sudo docker ps --filter name=portainer --format '{{.Names}} {{.Status}}'
```

Откат: `docker compose -p portainer down`, вернуть `portainer-pre-stack` в
`portainer` и `docker start portainer`. Данные живут в томе, поэтому откат безопасен.

## Дальше

После переезда шаг 2 — Watchtower с меткой только на этом контейнере и окном
04:00 MSK (см. `docs/portainer-autoupdate.md`).
