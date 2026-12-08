# Стек `portal` — исходники в репозитории

До 06.12.2026 стек жил только в Portainer (web editor), в git его не было: обновить
`nginx.conf` значило «сделать в консоли, и следа не осталось». Теперь источник —
этот каталог.

## Что внутри

| Файл | Что |
|---|---|
| `docker-compose.yml` | стек: `nginx:1.27-alpine`, том `/opt/stacks/portal/html` (страницы), конфиг `nginx.conf` |
| `nginx.conf` | server-блок: HTML отдаётся с `Cache-Control: no-store`, ассеты — с `no-cache` |

Страницы собирает `docs/portal/build.py` (см. `docs/portal/README.md`); здесь только
то, как они раздаются.

## Зачем `Cache-Control`

Без заголовка браузер держит HTML по эвристике кэша: после пересборки портала
меню могло остаться вчерашним — на странице не было новых пунктов, хотя они есть
по прямой ссылке. Именно это владелец увидел 06.12. `no-store` выключает и кэш,
и bfcache: каждая загрузка — свежий HTML, страницы маленькие, цена нулевая.

## Обновление (одна команда на каждый шаг)

1. положить конфиг на хост: `sudo install -m 644 infra/portal/nginx.conf /opt/stacks/portal/nginx.conf`
2. обновить стек: `node scripts/portainer-stack.mjs deploy portal infra/portal/docker-compose.yml`.
   Если контейнер не пересоздался (Portainer обновляет только определения), применяем
   конфиг вручную: `sudo install -m 644 infra/portal/nginx.conf /opt/stacks/portal/nginx.conf`
   **и пересоздать контейнер** — `install` меняет inode файла, а bind-mount смотрит
   на старый: `cd /opt/stacks/portal && sudo docker compose up -d --force-recreate`
   (то же в Portainer: Recreate). `nginx -s reload` не поможет: внутри контейнера
   старый файл. Так сделано 2026-12-08 при выкладке маршрута `/tags/export`.
3. проверить: `curl -sI -H 'Host: core.offlinenet.io' http://<ip-контейнера>/index.html | grep -i cache-control`

Проверка через NPM: `curl -sI https://core.offlinenet.io/` без логина отдаёт 401,
поэтому заголовок смотрим на самом контейнере (или в браузере: DevTools → Network).

## Откат

Стек без конфига — прежний вид:

```bash
sudo git -C /srv/stratum/volume show HEAD~1:infra/portal/docker-compose.yml > /tmp/portal-old.yml
node scripts/portainer-stack.mjs deploy portal /tmp/portal-old.yml
```

Страницы от этого не меняются: `html/` живёт отдельным томом, его откат —
`/opt/stacks/portal/html.bak-<штамп>` (их хранит `scripts/deploy-tgbridge.sh`).

## Правило

Новый сервис в стеке — новая строка в `docs/inventory.md` (раздел «Стеки») и
`docs/recon/registry.md` (`ST-…`). Объект без номера не существует.
