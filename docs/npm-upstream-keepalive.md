# NPM upstream keepalive (17.12.2026)

Зачем: 23 proxy-host конфига Nginx Proxy Manager используют динамический
`proxy_pass $forward_scheme://$server:$port$request_uri` — Nginx не применяет
upstream keepalive, каждый запрос открывает новое соединение к бэкенду.
Скрипт `scripts/npm-upstream-keepalive.sh` переводит proxy_host на статические
upstream-группы с `keepalive 32` (детерминированно, 0 токенов ИИ).

## Что делает механизм

- Читает `/opt/stacks/infra/npm/data/nginx/proxy_host/*.conf` (путь берётся из
  mount `npm:/data`, можно переопределить `NPM_DATA_DIR`).
- Пишет `/data/nginx/custom/upstreams.conf`: `map $http_upgrade
  $stratum_connection_upgrade` + по группе `upstream stratum_up_<номер> {
  server <host>:<port>; keepalive 32; }` на каждый хост.
- В каждом локатионе заменяет `include conf.d/include/proxy.conf;` на те же
  заголовки (`Host`, `X-Forwarded-*`, `X-Served-By`) и `Connection
  $stratum_connection_upgrade` (websocket upgrade сохраняется, обычные запросы
  остаются пустыми — keepalive переиспользует соединение; `proxy_http_version 1.1`
  уже задан NPM в локатионе — дубль не добавляется, если его нет — дописывается) и
  статический `proxy_pass http://stratum_up_<номер>$request_uri;`
  (для `https`-хоста — `https://...`).
- Добавляет в `custom/http_top.conf` строку
  `include /data/nginx/custom/upstreams.conf;` (http-контекст, до server-блоков).

## Предохранители

- Перед изменением — `nginx -t` baseline; кривой конфиг отклоняется до записи.
- Бэкап: `inbox/backups/<штамп>-npm-upstream/` (`proxy_host/`, `http_top.conf`,
  `upstreams.conf` если был, `rollback.sh`).
- После записи — `nginx -t`; при ошибке авто-откат файлов и выход с ошибкой;
  при ошибке `nginx -s reload` — откат и повторный reload.
- `--check` ловит дрейф: если NPM перегенерировал хост в динамический
  `proxy.conf` (правка в UI), проверка краснеет; лечится повторным `--apply`.
- Перед установкой снимок `nginx -t` в контейнере npm на временном конфиге
  (сгенерированный upstreams + один локатион) — успешно (`syntax is ok`,
  `test is successful`).

## Запуск (хост stratum, root)

```bash
# на хосте из /srv/stratum/volume
bash scripts/npm-upstream-keepalive.sh --status
bash scripts/npm-upstream-keepalive.sh --check
bash scripts/npm-upstream-keepalive.sh --apply --keepalive 32
bash scripts/npm-upstream-keepalive.sh --smoke
bash scripts/npm-upstream-keepalive.sh --rollback            # последний бэкап
bash scripts/npm-upstream-keepalive.sh --rollback <backup-dir>
```

Из контейнера dsh (аргументы — первым, затем скрипт читает stdin как bash):

```bash
ssh -i /run/secrets/ssh/id_ed25519_stratum -p 2222 agent@82.23.177.216 \
  'sudo -n bash -s -- --apply' < scripts/npm-upstream-keepalive.sh
# другие режимы: --status, --check, --smoke, --rollback [<бэкап>]
```

## Проверка и откат

- `--status` печатает `nginx_test`, число `upstreams=`, `total= patched= dynamic=`.
- `--check`: код 0, если все proxy_host статические, upstreams-группы на месте,
  `http_top.conf` включает upstreams; иначе `drift:` и код 1.
- `--smoke`: `HTTP=<код> <секунды>` и `SSE_BYTES` для
  `https://agents.offlinenet.io/` (SSE — `/plugins/events`, 5 с).
- Между «до» и «после» снять `--smoke` и сравнить латентность/SSE_BYTES.
- Откат: `--rollback` или `<бэкап>/rollback.sh` (восстанавливает `proxy_host`,
  `http_top.conf`, удаляет `upstreams.conf`, затем `nginx -t` + reload).

## Ограничения и что дальше

- **Live-применение 17.12.2026 выполнено** (да владельца): 23/23 proxy_host статических,
  `total=23 patched=23 dynamic=0`; `nginx -t` + reload ok; бэкап
  `20261217T085020Z-npm-upstream`; smoke до `HTTP=401 0.013s`, `SSE_BYTES=38406`,
  после `HTTP=401 0.054s`, `SSE_BYTES=38406` (SSE цел; одна выборка).
  Первая попытка упала на `proxy_http_version is duplicate` и откатилась автоматически;
  фикс — PR #958 (merge `dd1ffa10`). История/откат — `docs/history/2026-12-17-npm-keepalive.md`.
- После ручных правок хостов в UI NPM конфиг снова станет динамическим —
  запускать `--check`/`--apply` (или добавить таймер позже, отдельной задачей).
- Статический upstream резолвит имя бэкенда при загрузке конфига (как и в
  nginx-документации); пересоздание контейнера с новым IP требует reload.
- Тесты: `node --test scripts/npm-upstream-keepalive.test.mjs` (8/8).
