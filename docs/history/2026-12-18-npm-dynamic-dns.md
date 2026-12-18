# Инцидент 18.12.2026: смена IP контейнера и 502 в NPM — разбор и защита

## Что случилось

Ночью 18.12 около 00:37–01:18 МСК (17.12 21:37–22:18 UTC) после обновления
образа `dsh` до `pwm3` (стек пересоздан в Portainer) сайт
`https://agents.offlinenet.io` стал отдавать 502. Контейнер `dsh` был жив:
образ `pwm3` поднялся, `tesseract 5.3.0` работал, профиль/пресеты сходились.
Но Nginx Proxy Manager (NPM) продолжал ходить на старый IP `172.20.0.2:3080`
— этот адрес после пересоздания достался `spiral-gateway`, где порт 3080
закрыт (`connect() failed, 111: Connection refused`). Лечилось только
перезапуском `npm` в 22:18:04 UTC.

## Таймлайн (UTC)

- 21:37:30 — Portainer обновил стек `dsh`; контейнеры пересозданы, `dsh`
  получил `172.20.0.5` (раньше `.2`).
- 21:37:49 — первые 502 в логах NPM: upstream `172.20.0.2:3080`.
- 21:37:58 / 21:42:22 — скрипт проверки видел 502 через публичный URL и
  откатывал на `pwm2` (21:38:09 и 21:42:34). Откат не помог: NPM всё ещё
  указывал на `.2`.
- 22:18:04 — перезапуск `npm`; Nginx заново разрешил `dsh` в `.5`, доступ
  восстановился.

## Причина и связь с нашими доработками

- **Своей DNS-службы мы не запускали.** В пользовательских сетях Docker
  работает встроенный DNS `127.0.0.11` (его обслуживает сам Docker Engine);
  имена сервисов стабильны, IP контейнера при пересоздании меняется.
- **Причина — наша оптимизация keepalive от 17.12:** скрипт
  `npm-upstream-keepalive.sh` заменил динамический
  `proxy_pass $forward_scheme://$server:$port` на статические
  `upstream stratum_up_<id> { server dsh:3080; keepalive 32; }`. Nginx
  разрешает имя такого upstream один раз при загрузке конфига и держит IP.
  Раньше NPM с переменной в `proxy_pass` разрешал имя на запрос.
- Не причина: образ `pwm3` сам по себе (он работал), DNS-служба (её нет),
  сам по себе факт пересоздания стека (он лишь сменил IP).
- Исправление: PR https://github.com/vdovets/Stratum/pull/1048 влит squash
  `611a7af0`: `zone stratum_up_<id> 64k; server <имя>:<порт> resolve;` +
  resolver NPM `127.0.0.11 ipv6=off valid=10s`; свой `resolver` не
  добавляется (первая попытка откатилась на дубле `resolver`, бэкап
  `20261217T222553Z-npm-upstream`). Успешный бэкап
  `20261217T222614Z-npm-upstream`.

## Механика защиты

`resolve` говорит Nginx переразрешать имя при изменении DNS и обновлять
список серверов в общей памяти (`zone`) без reload; для этого в http-контексте
нужен `resolver`. В open-source Nginx `resolve` появился в 1.27.3 (до этого
был только в commercial); в NPM установлен `openresty/1.31.8.1` — поддерживает.
Проверено изолированным тестом в контейнере `npm`: временный nginx + mock DNS,
ответ `A` менялся с `127.0.0.1` на `127.0.0.2`; результат
`{"a":"A","b":"B","ok":true}` без reload. Повтор:
`sudo docker exec -i npm node --input-type=module - <
scripts/npm-dynamic-dns-test.mjs` (ожидается `{"ok":true}`). Прод-конфиг в
этом тесте не менялся. Полный end-to-end со сменой IP контейнера `dsh` будет проверен на
повторе `pwm3` (сейчас в контейнере `pwm2`, повтор ждёт «да»). **Обновлено 18.12:** pwm3 применён 16:10:22Z (рестарт DSH 16:10:37Z; см. `docs/history/2026-12-18-prod-actions.md`, PR #1065 https://github.com/vdovets/Stratum/pull/1065); полный end-to-end смены IP ждёт повтора после «да».

## Аудит всех стеков и контейнеров (18.12.2026)

Подробная таблица, механика и рекомендации — `docs/network-dns.md`.

- **NPM (`infra`):** 23/23 proxy-host переведены на `upstream` с
  `zone + resolve`; `--check`: `total=23 patched=23 dynamic=0`; `nginx -t` +
  reload; `--smoke`: HTTP=401 0.0205s, SSE_BYTES=38636; публичный и прямой
  health — 401.
- **Портал (`infra/portal/nginx.conf`):** 6/6 `proxy_pass` через переменную
  `$tgbridge_upstream` + `resolver 127.0.0.11 valid=10s ipv6=off;` — защита
  уже была.
- **Plane (`plane-proxy-1`, Caddy):** Caddyfile проксирует по именам
  (`api`, `web`, `live`, `space`, `admin`, `plane-minio`), IP-литералов нет;
  Go резолвит имя при подключении. 502 в логах 17:00 UTC — старт plane-api,
  не DNS. Рекомендация: `lb_try_duration`/`health_uri` (в бэклог).
- **`stub`/`spiral-site`/`school`:** только статика, резолвить нечего.
- **Node/Go/Python:** env-адреса по именам сервисов, приватных IP в URL нет;
  исключение — gateway `172.20.0.1` в `OPS_URL`, `laptop-proxy`, дефолтах
  OLLAMA/handoff/token-tweaks и ufw.
- **Сети:** `proxy_net` вручную создана без labels: `172.20.0.0/24`,
  gateway `.1`, 27 контейнеров; `/etc/docker/daemon.json` — пул
  `172.20.0.0/16` на `/24`. При пересоздании сети без явного IPAM шлюз может
  смениться. Защита: новый `scripts/proxy-net-ensure.sh` (`--check` ok;
  `--apply` создаёт сеть с явным IPAM и меткой владения, существующую чужую
  не меняет; `--rollback` удаляет только созданную скриптом пустую сеть
  (живая ручная `proxy_net` — `managed=false`, откат отказывает); тесты 11/11;
  проверка ручная, автозапуск в бэклоге).
- **Все контейнеры:** нестандартных `HostConfig.Dns`/`ExtraHosts` нет;
  статических `ipv4_address` в compose нет.

## Исследование и второе мнение

Изучены официальные доки Nginx (resolve/zone/resolver), Docker
(embedded DNS, user-defined networks, network create/subnet), Caddy
(reverse_proxy, dynamic upstreams, lb_try_duration), issue NPM #3970,
StackOverflow про keepalive и DNS re-resolution; второе мнение получено через
Perplexity (сенсор `laptop`, sanitized-вопрос без внутренних адресов,
`verified:false`, сохранено в `inbox/second-opinion-2026-12-18-dns.md`).

Ключевые рекомендации (полностью — `docs/network-dns.md`):
1. Держать pinned версию Nginx/NPM и проверять поддержку `resolve`
   (open-source ≥1.27.3); после обновления образа повторять тест смены DNS.
2. Единый источник истины и запрет регресса: `--check` уже ловит статический
   upstream без `resolve`/`zone` и `resolver` в `upstreams.conf`; добавить в
   CI/таймер проверку `nginx -T` на запрещённые паттерны.
3. Проверять `nginx -T` на перекрытие resolver; задать `resolver_timeout 2s`
   (сейчас дефолт 30 с) — в бэклог.
4. Сеть: `bash scripts/proxy-net-ensure.sh --check` (ручная проверка,
   автозапуск в бэклоге). Жёсткие `172.20.0.1` / `host-gateway` / ufw /
   `DOCKER-USER` — только отдельным PR и тихим окном с «да» владельца,
   staging, бэкапом правил и планом отката: на Linux `host-gateway` обычно
   ведёт на default bridge, а не на `proxy_net`, и можно отрезать доступ.
5. Старт при недоступном бэкенде: тест «остановить бэкенд → перезапустить
   NPM» — только в тихом окне с «да» владельца, staging и планом отката
   (на проде это затронет все сайты); `depends_on` только где нужно; restart
   unless-stopped.
6. Caddy: `lb_try_duration 5s`, `lb_try_interval 250ms`, health-checks
   (по умолчанию lb-повторы выключены).
7. Node/Go: keep-alive пулы/таймауты и ретраи идемпотентных запросов.
8. Наблюдаемость: синтетический тест публичных хостов после container
   start, алерты на долю 502/504, журнал изменений конфигов NPM, регулярный
   `bash scripts/proxy-net-ensure.sh --check`.

## Проверка и откат

- NPM: `bash scripts/npm-upstream-keepalive.sh --check` (23/23),
  `--smoke`, `--rollback <бэкап>` (сам восстанавливает `proxy_host`,
  `http_top.conf`, `upstreams.conf` из бэкапа и делает `nginx -t`+reload).
- Сеть: `bash scripts/proxy-net-ensure.sh --check` (ok); `--rollback` удаляет
  только созданную скриптом (метка `stratum.proxy-net.managed=true`) пустую
  сеть; живую ручную `proxy_net` не удаляет.
- После мержа PR синхронизировать live `/workspace` (скрипт/тесты/доки);
  на момент записи прод-конфиг применён из worktree-скрипта.

## Открыто

- Полный end-to-end смены IP `dsh` — на повторе `pwm3` (после «да»).
- `pwm3` в живом контейнере не активен (сейчас `pwm2`). **Обновлено 18.12:** pwm3 применён 16:10:22Z (рестарт 16:10:37Z; образ `stratum/dsh:0.2.2-rc.5-pwm3`, см. `docs/history/2026-12-18-prod-actions.md`, PR #1065 https://github.com/vdovets/Stratum/pull/1065).
- Бэклог: `resolver_timeout 2s`, Caddy retries/health, Node/Go retries,
  синтетический мониторинг 502 и периодический аудит дрейфа.
