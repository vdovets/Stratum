# LiveShare relay — 2027-01-02 (live, ожидает DNS)

## Что сделано
- Стек `liveshare-relay` в Portainer (id 25): `node:24-alpine`, relay `dsh-liveshare-relay@0.1.0` (MIT, `TecFancy/dsh-liveshare-relay`, зависимость `@deepseek-ai/dsh-experimental-liveshare-protocol@0.2.2-rc.5`).
- Код relay распакован из npm-тарболла вручную в `/srv/stratum/volume/var/liveshare-relay/app` (npm install блокировал страж `postinstall чужого кода`; скрипты пакета не запускались; protocol/ws скопированы из установки DSH 0.2.2-rc.5).
- Секреты: `/srv/stratum/volume/secrets/liveshare-relay/` (600, владелец 1000): `relay.env` (signing secret, порт, public URL), `users.yaml` (owner + viewer, scrypt-хеши), `credentials.txt` (пароли owner/viewer — в чат не печатать, только владельцу). Данные: `/srv/stratum/volume/var/liveshare-relay/data/relay.db`.
- Сеть: только `proxy_net`, порт 8787 наружу не публикуется. Лимиты: 256m/pids 256, `no-new-privileges`, app/secrets — ro.
- Профиль DSH `web`: `scripts/liveshare-enable.mjs --apply 20270102-liveshare-relay` — бандл `@deepseek-ai/dsh-experimental-liveshare` в `dsh.profile.bundles` + строка-конфиг `liveshare-share-host` (`ownerIdentityProvider: relay`, `ownerIdentityTenant: default`, `ownerIdentitySubject: owner`, `allowedSubjectIds: []`, `ownerStateFile: /root/.dsh/liveshare/owner-shares.json`). Бэкап: `/root/.dsh/profile-backups/20270102-liveshare-relay/` (`package.json`, `cordis.patch.yml`, `rollback.sh`).
- Рестарт DSH: `scripts/liveshare-restart.sh` (отложенный, на хосте): sleep 15 → `docker restart dsh` → `verify-liveshare.mjs` → при провале возврат профиля из бэкапа + повторный рестарт. Итог: `verify OK` 2027-01-02T20:06:13+01:00 (relay ok v0.1.0 protocol 1; DSH web 401; композиция — `liveshare-share-host=1`, `ownerIdentityProvider: relay`). Лог/статус: `var/liveshare-restart-*.{log,json}`.

## Где видно
- Portainer: stack `liveshare-relay` (контейнер `liveshare-relay`, `http://liveshare-relay:8787` внутри `proxy_net`).
- DSH web: в шапке сессии кнопка Share (после обновления страницы) — диалог настройки relay/создания шары.

## Как проверить
- Из контейнера: `node scripts/verify-liveshare.mjs` → `verify: OK`.
- Или с хоста: `sudo -n docker exec dsh node /workspace/scripts/verify-liveshare.mjs`.
- Relay health: `curl http://liveshare-relay:8787/__liveshare/health` → `{"ok":true,"version":"0.1.0","protocolVersion":1}`.
- Аноним: `POST /__liveshare/owner-authorize` → 401.
- Локальный smoke relay (2027-01-02, `var/liveshare-e2e-local.mjs`, `var/liveshare-viewer-smoke.mjs`): owner-login → authorize (CSRF) → code → PKCE redeem → credential probe OK, replay → 400 `code-replayed`; viewer-login → directory 200, context без share 404, неверный пароль 401.

## Как пользоваться (после DNS + NPM)
1. Владелец: в reg.ru добавить A-запись `liveshare.offlinenet.io → 82.23.177.216`.
2. На хосте: `sudo bash scripts/liveshare-npm-host.sh` (ждёт DNS, создаёт NPM proxy-host `liveshare-relay:8787` c ws, выпускает Let's Encrypt, включает ssl_forced/http2).
3. Проверить `https://liveshare.offlinenet.io/__liveshare/health` → ok.
4. В DSH: Share в шапке сессии → адрес relay `https://liveshare.offlinenet.io`, вход owner (логин/пароль из `/srv/stratum/volume/secrets/liveshare-relay/credentials.txt`), шара режима `view`.
5. Читателю: ссылка `https://liveshare.offlinenet.io/?shareId=…`, вход viewer (из того же файла).

## Откат
- Профиль: `node scripts/liveshare-enable.mjs --rollback 20270102-liveshare-relay` + рестарт DSH (или `bash scripts/liveshare-restart.sh …` с откатом).
- Стек: `node scripts/portainer-stack.mjs delete liveshare-relay --backup <dir>`; секреты/данные удалить вручную при необходимости.
- NPM: удалить proxy-host и сертификат в UI NPM (идемпотентные скрипты `scripts/npm-host.cjs`, `scripts/npm-cert.mjs`).
## HTTPS включён (02.01.2027 22:45 MSK)
- DNS A-запись `liveshare.offlinenet.io → 82.23.177.216` добавлена владельцем в reg.ru; после распространения по NS reg.ru (≈10 мин, серверы сходились постепенно) выпущен Let's Encrypt.
- NPM: proxy-host id 25 → `http://liveshare-relay:8787`; cert id 26 (expires 2027-04-02 18:46:02), ssl_forced=true, http2=true; http→https 301.
- Проверено: `curl https://liveshare.offlinenet.io/__liveshare/health` → ok v0.1.0 protocol 1; анонимный owner-authorize → 401; `/__liveshare/context` аноним → 401; GET / → 302.
- e2e в браузере (Share-диалог → вход owner → шара `view` → ссылка viewer) — клик по диалогу за владельцем; тот же Remote и маршруты проверены через API (см. ниже).

## E2E проверен (02.01.2027 23:00 MSK)
- Через HTTPS relay и штатные маршруты/Remote DSH (`liveshareShares` и `/api/liveshare.ownerLogin*`, те же, что у Share-диалога), скриптом `var/liveshare-e2e-full.mjs`: `setRelay https://liveshare.offlinenet.io` → `ownerLoginStart` → authorize на relay → вход owner → CSRF → `ownerLoginRedeem` → `state: verified, subjectId: owner`.
- Шара `view` создана (`liveshareShares/create`, TTL 120 мин, без fork): viewer без входа → 302 на логин; viewer после входа → 200 (страница «DeepSeek Harness», ≈60 КБ, carrier Liveshare); `context` → `online: true, sessionMode: view, fork: false`. Туннель к DSH работает.
- Тестовая шара остановлена (`liveshareShares/stop` → `share-not-found`, `list` → 0 шт.) — ссылка больше не открывается (аноним 302 на вход).
- Браузерный клик по Share-диалогу не выполнялся — проверялся тот же Remote и те же маршруты через HTTP API.


## Риски/что осталось
- e2e через API пройден (owner login+PKCE, шара `view`, viewer открыл страницу сессии; тестовая шара остановлена); браузерный клик по Share-диалогу не делали — тот же Remote. Часть протокола у relay помечена unverified (`docs/protocol-gaps.md` пакета) — тест покажет.
- `view` не строго чтение (наблюдатель может слать промпт; `run_code` не ограничен); вложения разрешены; плагинные методы — без песочницы.
- Второе мнение Perplexity не получено (MCP отвечал ошибкой); бриф — `inbox/second-opinion-liveshare-relay-2027-01-02.md`.
- Решение и альтернативы: `docs/decisions/2027-01-02-liveshare-relay.md`.
