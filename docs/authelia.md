# Authelia: двухфакторный вход в Portainer

Зачем: у Portainer нет встроенного TOTP (см. `docs/portainer-2fa.md`). Authelia
ставится перед Portainer и спрашивает пароль + код из Google Authenticator.

Состояние: **файлы готовы, на сервер ничего не выкатывалось.** Нужен явный «да» на
шаги ниже — они трогают прод (образ, стек, маршрут и сертификат в NPM).

## Что уже лежит в репозитории

| Файл | Что |
|---|---|
| `infra/auth/docker-compose.yml` | стек `auth`: образ `authelia/authelia:4.38`, конфиг **ro** из репозитория, данные в томе `auth_data`, портов наружу нет |
| `infra/auth/config/configuration.yml` | правила: `infra.offlinenet.io` → `two_factor`, остальное `deny`; TOTP-издатель `Stratum`; cookies на `.offlinenet.io` |
| `scripts/authelia-user.mjs` | создаёт пользователя: пароль читается из `/tmp/dsh-secrets/authelia-pass`, хеш argon2id считается локально, в контейнер уходит только хеш |

Почему конфиг из репозитория: `/srv/stratum/volume` и есть `/workspace`, правки
видны в git, «сделал в консоли — следа нет» не случается.

## Шаги выката (после «да»)

1. **Образ.** Portainer → Images → Pull `authelia/authelia:4.38`.
2. **Стек.** Stacks → Add stack → имя `auth` → Web editor → вставить
   содержимое `infra/auth/docker-compose.yml` → Deploy. Проверка: контейнер `auth`
   `running`, в логах `Listening on 'tcp://0.0.0.0:9091'`.
3. **Пользователь** (пароль не в чат, одной строкой):
   `bash scripts/ask-secret.sh authelia-pass --pattern '.{12,}'`
   затем `node scripts/authelia-user.mjs --user stratum`.
   Проверка: скрипт печатает `ok: пользователь stratum записан…`.
4. **NPM: новый маршрут** `auth.offlinenet.io` → forward `auth` (сеть `proxy_net`),
   порт `9091`, схема `http`, сертификат Let's Encrypt (DNS менять не нужно:
   `*.offlinenet.io` уже смотрит на сервер).
5. **NPM: закрыть Portainer.** Proxy host `infra.offlinenet.io` → Advanced:

   ```nginx
   location / {
       auth_request /api/verify;
       error_page 401 =302 https://auth.offlinenet.io/?rd=$scheme://$host$request_uri;
       auth_request_set $auth_user $upstream_http_remote_user;
       proxy_set_header Remote-User $auth_user;
       proxy_pass $forward_scheme://$server:$port;
   }
   location = /api/verify {
       internal;
       proxy_pass http://auth:9091/api/verify?rd=https://auth.offlinenet.io/;
       proxy_pass_request_body off;
       proxy_set_header Content-Length "";
       proxy_set_header X-Original-URL $scheme://$http_host$request_uri;
       proxy_set_header X-Original-Method $request_method;
   }
   ```

6. **Первый вход.** Открыть `https://infra.offlinenet.io` → перекинет на
   `https://auth.offlinenet.io` → логин `stratum` + пароль → экран «Register
   device» → отсканировать QR в Google Authenticator → ввести 6 цифр.
   После этого Portainer просит пароль + код при каждом новом входе
   (сессия 1 час, «запомнить» — 1 месяц).

## Как проверить

- Прямой запрос без сессии: `curl -s -o /dev/null -w '%{http_code}' https://infra.offlinenet.io/`
  должен стать `302` (раньше `200` с формой логина Portainer).
- Успешный вход: в браузере после 2FA открывается Portainer, в логах `auth`
  строка `Successful 2FA authentication`.
- API-токен агента не ломается: `/api/endpoints` с `X-API-KEY` → `200`
  (forward-auth пропускает запросы с заголовком? — нет: **проверить**; если
  ломается, для `/api/` добавить `satisfy any` с `allow 172.16.0.0/12` или
  отдельный маршрут `infra-api`).

> Пункт выше — единственное место, где нужен живой прогон: агентские скрипты
> (`ct-exec`, `portainer-stack`, бэкапы) ходят в API с токеном, и forward-auth
> не должен их отрезать. Проверяем сразу после включения; при отказе — см. откат.

## Откат (30 секунд)

1. NPM → `infra.offlinenet.io` → Advanced: очистить вставленный блок → Save.
   Portainer сразу открывается как раньше (пароль Portainer).
2. Стек `auth`: Stop → Remove (том `auth_data` можно удалить позже).
3. `auth.offlinenet.io` в NPM — удалить маршрут.

Ничего в Portainer и в томах не меняется, откат безопасен.

## Что после включения

- 2FA распространяется на `infra.offlinenet.io`; тем же правилом можно закрыть
  `nginx.offlinenet.io`, `core.offlinenet.io`, `logs.offlinenet.io`, `btc.` —
  добавляя домены в `access_control.rules` (правка в репозитории + рестарт `auth`).
- Код восстановления: `authelia` сохраняет состояние 2FA в `/data/db.sqlite3`;
  перед экспериментами — снять копию тома (как с Portainer).

## Риски: что именно и чем платим (исследование 2026-12-05)

Опасения из чата проверены по документации Authelia и обсуждениям сообщества.
Ничего не выдумано — каждое с источником.

| Риск | Что реально ломается | Цена/лечение |
|---|---|---|
| **Интеграция с NPM хрупкая** | Официальные сниппеты Authelia для nginx разбиты на 3–4 файла (`proxy.conf`, `authelia-location.conf`, `authelia-authrequest.conf`, `websocket.conf`); в обсуждении [#5350](https://github.com/authelia/authelia/discussions/5350) прямо: «нельзя просто использовать вкладку Advanced». NPM хранит конфиг в шаблонах, а не во вложениях — правки живут вне git | один вечер аккуратной настройки + отладочный хост; ошибки видны как 401/502-циклы |
| **WebSocket у Portainer** | Консоль контейнера и живые обновления идут через WS; без `Upgrade`/`Connection` они отваливаются ([#11255](https://github.com/authelia/authelia/discussions/11255), [#8607](https://github.com/authelia/authelia/discussions/8607)) | в Advanced добавляются два заголовка; проверка — «Console» у контейнера |
| **Большие тела запросов** | у nginx по умолчанию `client_max_body_size 1m` → `413` при загрузке образа/большого compose через UI | поднять до 100m на этом хосте, проверить загрузкой |
| **Агентский API** | наши скрипты (`ct-exec`, бэкапы, `portainer-stack`) ходят в `/api/…` с `X-API-KEY`; forward-auth их не пустит | `satisfy any` + `allow` для docker-подсети — тогда API живёт, браузер закрыт |
| **Блокировка при потере телефона** | 2FA-устройство одно; без него в Portainer не войти | копия тома `auth_data` + CLI `authelia storage user totp delete --user <имя>` внутри контейнера; аварийный второй пользователь без 2FA — плохо, лучше копия тома |
| **Новая точка отказа** | упал `auth` — Portainer недоступен, хотя жив | `restart: unless-stopped`, откат NPM за 30 секунд, Portainer продолжает работать |

**Вывод.** Риски реальные, но все лечатся конфигом и копией тома; ни один не
трогает данные. Самый дешёвый путь, если решимся: сначала закрыть Authelia
**один некритичный сервис** (`logs.offlinenet.io`), неделю пожить, потом перенести
правило на Portainer одной строкой в `access_control.rules`.
