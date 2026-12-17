# NPM dynamic DNS — защита от смены IP контейнеров (18.12.2026)

Основание: инцидент 18.12 около 00:37–01:18 МСК (17.12 21:37–22:18 UTC) и
запрос владельца «давай сначала защиту от таких ошибок». После пересоздания
стека `dsh` для pwm3 контейнер `dsh` получил новый IP `172.20.0.5` (старый
`172.20.0.2` достался `spiral-gateway`). NPM держал закэшированный в Nginx
статический upstream `172.20.0.2:3080` и отдавал 502 до перезапуска `npm`
в 22:18:04 UTC, хотя имя `dsh` в Docker DNS уже разрешалось в `.5`. Сам DSH
на pwm3 был жив (`tesseract 5.3.0`, профиль/пресеты сходились), но 21:42:34
UTC проверка по публичному URL откатила его на pwm2; сейчас работает pwm2,
повтор pwm3 ждёт «да» владельца.

## Что изменено

- `scripts/npm-upstream-keepalive.sh`: upstream-группы теперь
  `zone stratum_up_<id> 64k; server <host>:<port> resolve; keepalive 32;`
  — Nginx переразрешает имя через resolver NPM
  (`conf.d/include/resolvers.conf`: `resolver 127.0.0.11 ipv6=off valid=10s;`)
  без reload/перезапуска NPM. Свой `resolver` не добавляется (иначе
  `duplicate`; первая попытка откатилась автоматически, бэкап
  `20261217T222553Z-npm-upstream`).
- `--check` ловит upstream без `resolve`/`zone` (старое поведение) и `resolver`
  в `upstreams.conf` (дубль с resolver NPM).
- `scripts/npm-upstream-keepalive.test.mjs`: +5 тестов, 13/13;
  `docs/npm-upstream-keepalive.md` и `docs/admin-scripts.md` обновлены.

## Где видно / проверка

- Живое применение: `--apply`, бэкап
  `/srv/stratum/volume/inbox/backups/20261217T222614Z-npm-upstream`;
  `--check` → `total=23 patched=23 dynamic=0`, `nginx -t` + reload ok.
- В `/data/nginx/custom/upstreams.conf` — `zone` + `resolve` у всех 23 групп;
  публичный `https://agents.offlinenet.io/` → 401; прямой
  `http://172.20.0.5:3080/` → 401; `--smoke`: HTTP=401 0.0205s, SSE_BYTES=38636.
- Изолированный live-тест в контейнере `npm` (временный nginx на 127.0.0.1:18080
  + mock DNS, ответ A менялся 127.0.0.1 → 127.0.0.2; прод-конфиг не трогался):
  `{"a":"A","b":"B","ok":true}` — динамическое переразрешение без reload работает.
- Полный end-to-end (смена IP контейнера при пересоздании) — на повторе pwm3:
  NPM должен сам перейти на новый IP без перезапуска; до этого не считать
  end-to-end проверенным.
- Откат: `bash scripts/npm-upstream-keepalive.sh --rollback
  /srv/stratum/volume/inbox/backups/20261217T222614Z-npm-upstream`
  (или `<бэкап>/rollback.sh`); скрипт сам восстанавливает `proxy_host`,
  `http_top.conf`, `upstreams.conf` (если был в бэкапе) и делает `nginx -t`+reload.
- После мержа PR синхронизировать live `/workspace` (скрипт/тесты/доки), чтобы
  старый `--apply` на хосте не вернул статический upstream; на момент записи
  прод-конфиг применён из worktree-скрипта.
- После правок хостов в UI NPM — снова `--check` / `--apply`.
