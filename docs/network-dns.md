# DNS и IP-устойчивость стеков (18.12.2026)

Инцидент и хронология — `docs/history/2026-12-18-npm-dynamic-dns.md`.
Коротко: после пересоздания контейнера `dsh` сменился IP, а NPM держал
статический upstream, разрешённый при старте; до перезапуска NPM был 502.

## Механика простыми словами

- **Свою DNS-службу мы не запускали.** В Docker на пользовательских сетях
  встроен DNS-резолвер `127.0.0.11` — его обслуживает сам Docker Engine
  (внутри каждого контейнера, не отдельный контейнер). Имена сервисов
  (например, `dsh`, `tgbridge`, `api`) стабильны, а IP контейнера при
  пересоздании меняется.
- **Nginx по умолчанию запоминает IP** из upstream при загрузке конфига.
  `server name:port;` без `resolve` — это статический адрес, вычисленный один
  раз; после смены IP нужен reload/restart. С `zone ... 64k;` и
  `server name:port resolve;` Nginx переспрашивает DNS по TTL резолвера
  (`resolver 127.0.0.11 valid=10s ipv6=off;`). В open-source Nginx `resolve`
  доступен с 1.27.3; в NPM установлен `openresty/1.31.8.1`.
- **NPM по умолчанию** использует динамический `proxy_pass
  $forward_scheme://$server:$port$request_uri` — имя разрешается на запрос.
  Скрипт keepalive от 17.12 заменил его на статические upstream-группы;
  именно это и стало причиной инцидента, а не образ `pwm3` и не DNS-служба.
- **Caddy** резолвит имя сервиса при каждом dial (Go), поэтому смена IP его не
  ломает; но lb-повторы по умолчанию отключены (`lb_try_duration=0`), а Go
  transport сам повторяет только идемпотентные запросы при обрыве keepalive —
  неидемпотентный запрос/ошибка dial могут дать 502.
- **Node/Go-клиенты** разрешают имя при установлении соединения; keep-alive
  пул может держать старое соединение до его разрыва — нужны ретраи
  идемпотентных запросов.

## Что проверено по стекам и контейнерам (18.12.2026)

- **NPM (`infra` стек):** 23/23 proxy-host переведены на
  `upstream stratum_up_<id>` с `zone` + `server <имя>:<порт> resolve`,
  resolver берётся из `conf.d/include/resolvers.conf`, свой `resolver`
  не добавляется. `--check`: `total=23 patched=23 dynamic=0`; `nginx -t` +
  reload; изолированный live-тест с mock DNS (`127.0.0.1` → `127.0.0.2`)
  вернул `A`, затем `B` без reload (повтор: `sudo docker exec -i npm node
  --input-type=module - < scripts/npm-dynamic-dns-test.mjs`, ожидается
  `{"ok":true}`). Бэкап
  `inbox/backups/20261217T222614Z-npm-upstream`. Защита — PR
  https://github.com/vdovets/Stratum/pull/1048 (squash `611a7af0`).
- **Портал (`infra/portal/nginx.conf`):** 6/6 `proxy_pass` используют
  переменную `$tgbridge_upstream` и `resolver 127.0.0.11 valid=10s ipv6=off;`
  в каждом location — статического кэша нет, защита уже была.
- **Plane (`plane-proxy-1`, Caddy):** Caddyfile проксирует по именам
  (`api:8000`, `web:3000`, `live:3000`, `space:3000`, `admin:3000`,
  `plane-minio:9000`), IP-литералов нет; имя разрешается при подключении.
  Рекомендация: добавить `lb_try_duration`/`health_uri` (см. ниже).
  Логи 502 в 17:00 UTC были при старте plane-api, не из-за DNS.
- **`portal`/`stub`/`spiral-site`/`school` (nginx):** у portal — только
  динамические proxy_pass (выше); у остальных только статика, резолвить
  нечего.
- **Node/Go/Python-сервисы:** адреса в env — по именам сервисов
  (`tgbridge`, `dsh`, `plane-api`, `api`, `search`, `btc-dashboard` и т.п.);
  приватных IP в URL-переменных нет. Исключение — стабильный gateway
  Docker-сети `172.20.0.1` в `OPS_URL`, `laptop-proxy`, дефолтах
  `OLLAMA_URL`/handoff/token-tweaks и правилах ufw; адрес не прыгает при
  пересоздании контейнеров, но зависит от подсети сети (см. ниже).
- **Сети:** `proxy_net` = `172.20.0.0/24`, gateway `172.20.0.1`; сеть
  создана вручную (без labels), 27 контейнеров; в `/etc/docker/daemon.json`
  пул `172.20.0.0/16` нарезается на `/24`. Если сеть когда-нибудь удалить и
  создать заново без явного IPAM, Docker может выдать другой `/24` — тогда
  `172.20.0.1` в ufw/скриптах сломается. `scripts/proxy-net-ensure.sh`
  проверяет IPAM, создаёт отсутствующую сеть с явным IPAM и меткой
  `stratum.proxy-net.managed=true` и умеет удалить только помеченную пустую
  сеть; живую сеть он не меняет (`managed=false`, откат отказывает). Это
  ручная проверка по чек-листу; автозапуск (таймер/CI) — в бэклоге. Другие
  сети (`plane_default`, `ollama_default`, `btc_btc_internal`, `x-ui_xui_net`)
  на имена не влияют; статических `ipv4_address`/`extra_hosts` в compose нет.
- **Все контейнеры:** нестандартных `HostConfig.Dns`/`ExtraHosts` не
  найдено; резолвинг имён внутри пользовательских сетей — штатный
  Docker DNS.

## Защита сети `proxy_net`

`scripts/proxy-net-ensure.sh` (на хосте stratum, root; проверка по чек-листу,
автозапуск пока не подключён):

```bash
bash scripts/proxy-net-ensure.sh --check
bash scripts/proxy-net-ensure.sh --apply    # создаст сеть с явным IPAM, если её нет
bash scripts/proxy-net-ensure.sh --status
bash scripts/proxy-net-ensure.sh --rollback # удалит только пустую сеть с ожидаемым IPAM
```

- `--check` на живом сервере: `proxy_net: ok subnet=172.20.0.0/24 gateway=172.20.0.1`.
- `--apply` идемпотентен; существующую сеть с другим IPAM **не меняет**, а
  отказывает с ошибкой (автоизменение запрещено). При создании ставит метку
  `stratum.proxy-net.managed=true`.
- `--rollback` удаляет только **созданную скриптом** пустую сеть с ожидаемым
  IPAM; на живой `proxy_net` (создана вручную, `managed=false`) отказывает.
- `--status` на живом сервере: `ipam=172.20.0.0/24|172.20.0.1; managed=false
  containers=27`.
- Ошибки Docker (`docker info`/inspect) — fail-closed: не считаются
  отсутствием сети и не приводят к `--rollback`.
- Тесты: `node --test scripts/proxy-net-ensure.test.mjs` — 11/11.

## Чек-лист после изменений

1. Правки proxy-host в UI NPM → `bash scripts/npm-upstream-keepalive.sh
   --check`; если появился drift (`dynamic=1` или upstream без `resolve`) →
   `--apply` (бэкап и `nginx -t` встроены).
2. Любое пересоздание стека/сети → `bash scripts/proxy-net-ensure.sh --check`,
   затем `bash scripts/npm-upstream-keepalive.sh --smoke`; при необходимости
   `nginx -s reload` в NPM не нужен — `resolve` подхватит новый IP.
3. Проверить итоговый конфиг: `docker exec npm nginx -T | grep -E
   'resolver|resolve;|zone '`; в NPM не должно быть своего `resolver` в
   `upstreams.conf` (иначе дубль с `resolvers.conf`).
4. Для Caddy/Node/Go после пересоздания бэкенда проверить один публичный
   запрос (первый может быть 502 из-за обрыва keep-alive).

## Рекомендации (исследование + второе мнение)

Приоритеты: 1–3 закрывают повтор инцидента, 4–5 — сеть и каскадный отказ,
6–8 — снижают недоступность и ускоряют обнаружение.

1. **Версия Nginx и `resolve` (обязательно).** Держать образ NPM
   pinned и проверять `docker exec npm nginx -v` (вывод содержит версию;
   нужно ≥ 1.27.3 для open-source `resolve`); после обновления образа
   повторить `docker exec -i npm node --input-type=module - <
   scripts/npm-dynamic-dns-test.mjs` и `npm-upstream-keepalive --check`.
   Сейчас `jc21/nginx-proxy-manager:2.17.1` / `openresty/1.31.8.1`.
2. **Единый источник истины и запрет регресса (обязательно).** Не смешивать
   UI-генерацию NPM и шаблонизацию upstream; `--check` уже ловит статический
   upstream без `resolve`/`zone`, `resolver` в `upstreams.conf` и
   динамический proxy-pass после UI. Рекомендуется добавить в CI/таймер
   проверку запрещённых паттернов в итоговом `nginx -T` (статический
   upstream без `resolve`, IP-литерал в `proxy_pass`).
3. **Resolver и перекрытия (обязательно).** В NPM резолвер уже
   `127.0.0.11 valid=10s ipv6=off`; `resolver_timeout 2s` включён live 18.12.2026
   (`--apply`, бэкап `20261218T181501Z-npm-upstream`; `--check` зелёный) и проверяется
   `nginx -T`, что
   нигде в `server`/`location`/`upstream` резолвер не перекрыт на внешний
   DNS. В портале 6 location уже используют Docker DNS.
4. **Сеть и gateway IP (обязательно сейчас — только проверка/создание
   сети).** `bash scripts/proxy-net-ensure.sh --check` — ручная проверка по
   чек-листу (автозапуск — в бэклоге). **Не** менять сейчас жёсткие
   `172.20.0.1` на `host.docker.internal`/`extra_hosts: host-gateway` и не
   трогать ufw/DOCKER-USER без отдельного PR и тихого окна с «да» владельца:
   на Linux `host-gateway` обычно указывает на шлюз default bridge, а не на
   gateway `proxy_net`; сервисы хоста слушают `172.20.0.1`, ufw открыт под
   `172.20.0.0/16` — миграция без staging/бэкапа правил/отката может
   отрезать доступ. Это отдельный бэклог-пункт.
5. **Старт и недоступный бэкенд (проверка — в тихое окно).** С `resolve`+`zone`
   Nginx не должен падать, если имя бэкенда временно не резолвится; тест
   «остановить бэкенд → перезапустить NPM» выполнять только в отдельном тихом
   окне с «да» владельца, после staging и с планом отката (на проде это
   затронет все сайты). `depends_on` с `service_healthy` — только там, где
   реально нужно; `restart: unless-stopped` у сервисов.
6. **Caddy (желательно).** По умолчанию lb-повторы отключены
   (`lb_try_duration=0`); Go transport повторяет только идемпотентные
   запросы при обрыве keepalive, поэтому при пересоздании бэкенда возможен
   502 для неидемпотентных/ошибки dial. Добавить в Caddyfile
   `lb_try_duration 5s`, `lb_try_interval 250ms`, `health_uri`/пассивные
   проверки; для `dynamic a/srv` помнить: refresh по умолчанию 1 мин,
   активные health-check с ними не работают.
7. **Node/Go (желательно).** Проверить keep-alive пулы и таймауты
   (`IdleConnTimeout`, `DialContext` в Go; `http.Agent`/`dns.lookup` в Node) и
   добавить ретраи идемпотентных запросов — первый запрос после пересоздания
   может упасть на старом соединении.
8. **Наблюдаемость (желательно).** Сквозной синтетический тест публичных
   хостов после `container start`/деплоя, алерты на долю 502/504 в NPM,
   журнал/бэкап изменений конфигов NPM, периодическая проверка subnet/gateway
   (`bash scripts/proxy-net-ensure.sh --check`).
## План полного e2e смены IP dsh (19.12.2026, долг 5)

Динамический resolve проверен изолированно: mock DNS `127.0.0.1` → `127.0.0.2` без reload, `{"ok":true}` (`scripts/npm-dynamic-dns-test.mjs`, PR #1048 https://github.com/vdovets/Stratum/pull/1048). Попытка пересоздать стек тем же compose вернула тот же IP (`docs/history/2026-12-19-dsh-e2e-ip.md`); смена IP без рестарта ломает bind процесса. Безопасный способ — `scripts/dsh-ip-e2e.sh`: `network disconnect/connect --ip` + `docker restart dsh` (entrypoint заново берёт `hostname -i`), проверка прямого и публичного 401 без reload NPM, затем возврат прежнего IP; сеть прода без отдельного «да» не меняем. План при «да»:

1. Тихое окно (мост 0/0, чужих сессий нет), проверка до запуска: `bash scripts/npm-upstream-keepalive.sh --check` (23/23, `resolve`/`zone` без дрейфа), `node scripts/portainer-stack.mjs export dsh <dir>` (compose-бэкап; сам скрипт compose не меняет), `bash scripts/dsh-ip-e2e.sh --check`; свой бэкап `inbox/backups/<штамп>-dsh-ip-e2e-XXXXXX/` (old-ip + inspect.json + rollback.sh, права 600/700) делает скрипт.
2. Запустить на хосте detached (рестарт обрывает текущую сессию): `nohup bash scripts/dsh-ip-e2e.sh --apply --sid <id> --prompt "…" --delay 180 >/dev/null 2>&1 &`; скрипт зовёт `dsh-restart-guard.mjs` (fail-closed), меняет IP на `172.20.0.50`, ждёт прямой 401 и публичный 401 (≤ TTL resolver), затем возвращает прежний IP; `--keep-new-ip` оставляет новый.
3. При сбое скрипт сам возвращает прежний IP и перезапускает dsh; ручной откат — `bash scripts/dsh-ip-e2e.sh --rollback <бэкап>` или `<бэкап>/rollback.sh`.
4. Факт — в `.cache/dsh-e2e-ip-status.json`, `.cache/dsh-e2e-ip.log`, `docs/history/` и ledger (дописать к строке 475); `resolver_timeout 2s` уже live (18.12.2026), остальные хвосты 475 (Caddy/Node, мониторинг, gateway) — отдельно.

**Результат 18.12.2026:** e2e выполнен по «да» в тихое окно — `172.20.0.5 → 172.20.0.50` (прямой 401 через ~23 с, публичный 401 без reload NPM), затем автоматический возврат на `172.20.0.5` (прямой 401, публичный 401), промт в сессию дослан; статус `.cache/dsh-e2e-ip-status.json` → `ok:true`, `ipChanged:true`, `reverted:true`, `promptSent:true`; бэкап `inbox/backups/20261218T185232Z-dsh-ip-e2e-wkXtrV/`; факт — `docs/history/2026-12-18-dsh-ip-e2e-live.md`.

## Источники

- Nginx upstream module, `resolve`/`zone`/`resolver`:
  https://nginx.org/en/docs/http/ngx_http_upstream_module.html
- Docker networking (embedded DNS `127.0.0.11`, user-defined networks):
  https://docs.docker.com/engine/network/
- Docker network create (явные subnet/gateway):
  https://docs.docker.com/reference/cli/docker/network/create/
- Caddy reverse_proxy (имена, dynamic upstreams, lb_try_duration):
  https://caddyserver.com/docs/caddyfile/directives/reverse_proxy
- NPM: unreachable upstream prevents start:
  https://github.com/NginxProxyManager/nginx-proxy-manager/issues/3970
- StackOverflow: keepalive and DNS re-resolution в nginx:
  https://stackoverflow.com/questions/62703337
- Второе мнение Perplexity (sanitized, `verified:false`):
  `inbox/second-opinion-2026-12-18-dns.md`; краткие выводы включены выше.

## Статус 26.12.2026: L475 закрыт по решению владельца

- Владелец 26.12 решил: закрыть L475; остаток — принятый риск/отдельный бэклог по §4 (`жёсткий gateway IP/ufw/DOCKER-USER` не мигрировать; `Node/Go retries` — Caddy/Go покрыт `lb_try`, Node-клиенты — штатный keepalive; синтетический мониторинг 502 — Kuma 24 публичных монитора, включая Plane CE/Portal/NPM).
- Сделано: NPM `--check` 23/23 `dynamic=0` (2 динамических `proxy_host` исправлены 26.12, бэкап `inbox/backups/20261226T000852Z-npm-upstream`); `resolver_timeout 2s`; Caddy `lb_try_duration 5s`/`lb_try_interval 250ms` в `infra/plane/Caddyfile` (PR #1322); ежедневный сетевой drift-аудит в `backup-drift` (`proxy-net-ensure.sh --check` + `npm-upstream-keepalive.sh --check`, PR #1324); Kuma 24 монитора; `proxy_net` закреплена/проверяется ежедневно; повтор pwm3 e2e — строка 449 закрыта.
