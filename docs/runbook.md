# Runbook: типовые операции

## Добавить новый сервис (7 шагов)

1. Определи домен: свободное имя в `*.offlinenet.io` (см. inventory).
2. Создай каталог: `/opt/stacks/<имя>/` с `docker-compose.yml`, `.env`, `README.md`.
3. В compose: `restart: unless-stopped`, `logging` 10 МБ × 3, `security_opt: no-new-privileges`,
   `networks: [proxy_net]`, **без `ports:`**.
4. Portainer → Stacks → Add stack → вставить compose → Deploy.
5. NPM → Proxy Host: домен, схема `http`, имя контейнера, внутренний порт;
   Websockets (если нужно), Block Common Exploits, сертификат Let's Encrypt, Force SSL.
6. Kuma → Add monitor (HTTP, при необходимости accepted 401), тег `infra`.
7. Записать в `docs/inventory.md` и закоммитить.

## Обновить образ

1. Зафиксировать текущий тег в inventory.
2. Изменить тег в compose → Portainer → Update the stack (без Prune).
3. Проверить: `docker ps`, страница сервиса, логи в Dozzle.
4. При проблеме — вернуть прежний тег и обновить стек снова.

## Откат сервиса

- NPM: сертификаты и хосты живут в томе `/opt/stacks/infra/npm` — снапшот тома = откат прокси.
- Kuma: база `kuma.db` в `/opt/stacks/monitor/kuma`.
- Portainer: том `portainer_data`.
- Всё остальное — бэкап restic.

## Восстановление из бэкапа

```sh
export RESTIC_PASSWORD_FILE=/root/.restic-pass
export RESTIC_REPOSITORY=/opt/backups/restic
restic snapshots
restic restore latest --target /tmp/restore
```

Дальше скопировать нужные файлы из `/tmp/restore/opt/stacks/...` на место.
Регламент проверок бэкапа — [backup-checks.md](backup-checks.md).

## Обновление GeoIP для счётчика

Таймер `geoip-update.timer` запускается 1-го числа месяца и обновляет
`/opt/stacks/counter/data/geoip.csv` (и city-кеш). Если данные изменились,
скрипт перезапускает контейнер `counter`.

```sh
systemctl list-timers geoip-update.timer
sudo systemctl start geoip-update.service      # прогнать вручную
journalctl -u geoip-update.service -n 30 --no-pager
ls -lh /opt/stacks/counter/data/geoip*.csv
```

Если таймер пропал после пересборки хоста: `sudo systemctl enable --now geoip-update.timer`.
Скрипт — `/opt/stacks/counter/update-geoip.sh`, копия в `infra/counter/`.

## Сборка и выкладка портала

В контейнере `dsh` нет `python3`, поэтому портал собирается на хосте:

```sh
cd /srv/stratum/volume
PORTAL_OUT=/tmp/portal-out python3 docs/portal/build.py
ls /tmp/portal-out/*.html
```

Выкладка (после «да» владельца) — только нужные страницы, не весь каталог:

```sh
sudo install -m 644 /tmp/portal-out/recon.html /opt/stacks/portal/html/recon.html
```

Перед выкладкой можно сохранить текущую версию:
`sudo cp /opt/stacks/portal/html/recon.html /tmp/recon.html.bak-$(date +%Y%m%d-%H%M%S)`.
Проверка — `sudo docker exec portal grep -c "recon" /usr/share/nginx/html/recon.html`.

## Ротация ключа Gemini

Ключ хранится не в файле, а в переменных окружения стеков `dsh` и `tgbridge`
(в compose — `${GEMINI_API_KEY}`, значение задаётся в Portainer). Поэтому ротация —
через Portainer, без записи ключа в чат и в git.

1. Google AI Studio → API keys → удалить старый ключ, создать новый.
2. Portainer → Stacks → `tgbridge` → **Edit** (карандаш справа вверху; в режиме
   просмотра поля только для чтения) → вкладка **Environment variables** →
   `GEMINI_API_KEY` → вставить новый ключ → **Update the stack**. Мост перезапустится,
   агент — нет.
3. Portainer → Stacks → `dsh` → **Edit** → **Environment variables** → то же самое →
   **Update the stack**.
   **Внимание:** контейнер `dsh` перезапустится, текущая сессия агента оборвётся;
   после рестарта зайти снова на `agents.offlinenet.io`.
4. Проверить, что ключ задан (значение не печатать, только длину):

```sh
ssh -p 2222 -i ~/.ssh/id_ed25519_hostkey_de agent@82.23.177.216 \
  'sudo docker exec tgbridge sh -c "echo ${#GEMINI_API_KEY}"'
ssh -p 2222 -i ~/.ssh/id_ed25519_hostkey_de agent@82.23.177.216 \
  'sudo docker exec dsh sh -c "echo ${#GEMINI_API_KEY}"'
```

5. Проверить мост и модель:

```sh
ssh -p 2222 -i ~/.ssh/id_ed25519_hostkey_de agent@82.23.177.216 \
  'sudo docker exec tgbridge node -e "fetch(\"http://127.0.0.1:8098/health\").then(r=>r.text()).then(console.log)"'
```

6. В новой сессии попросить Gemini ответить одним словом; ошибка 401/403 в логах —
   ключ не подхватился.

Если ключ попал в лог или чат — он считается скомпрометированным, п. 1 обязателен.

## Диагностика

```sh
docker ps -a                      # состояние контейнеров
docker logs <имя> --tail 50       # логи
sudo ufw status                   # файрвол
sudo fail2ban-client status       # баны
systemctl list-timers             # таймеры (бэкап)
df -h; free -h                    # диск и память
```

## Сертификат Let's Encrypt для домена (NPM)

1. Убедиться, что A-записи домена и `www` смотрят на `82.23.177.216`:
   `getent ahostsv4 domain.tld`.
2. NPM → Hosts → Proxy Hosts → нужный хост → Edit → вкладка SSL:
   «Request a new SSL Certificate», Let's Encrypt, Agree, Force SSL, Save.
3. Проверить снаружи: `curl -sI https://domain.tld` → `200`, HTTP → `301`.
4. Записать домен и срок в `docs/inventory.md`.

Без UI (если есть доступ к контейнеру `npm`): API NPM на `127.0.0.1:3000` принимает
JWT, подписанный ключом инсталляции `/data/keys.json`; сертификат создаётся
`POST /nginx/certificates` (`provider=letsencrypt`, `domain_names`, `meta.dns_challenge=false`),
затем привязывается к хосту через `PUT /nginx/proxy-hosts/<id>` (`certificate_id`, `ssl_forced=true`).
Результат в UI — обычный объект «Certificate» и включённый SSL у хоста.
Так выпущен сертификат `stratum.is` (2026-11-30, до 2027-02-27).
Для двух заглушек 2026-12-03 использован этот же путь: `scripts/npm-cert.mjs`
запускается внутри контейнера `npm`, выпускает сертификат и привязывает его к хосту.
Так выпущены `npm-15` (`stratumuniverse.com`) и `npm-16` (`stratumworld.com`).

```sh
sudo docker cp scripts/npm-cert.mjs npm:/tmp/npm-cert.mjs
sudo docker exec npm node /tmp/npm-cert.mjs \
  --domains stratumuniverse.com,www.stratumuniverse.com --host-id 10
sudo docker exec npm node /tmp/npm-cert.mjs \
  --domains stratumworld.com,www.stratumworld.com --host-id 11
```


## Мониторы Kuma

Обычный путь — UI: Add New Monitor (HTTP, URL, интервал 60–120 с, accepted codes),
затем в настройках монитора «Certificate Expiry Notification» = 21 день и
уведомления (Telegram-личка, тема «Алерты», email).

Kuma-API принимает только `POST /api/push` и бейджи; CRUD мониторов — через Socket.IO
с паролем администратора. Если пароля нет, правка `kuma.db` допустима как исключение:
сделать `.backup` базы, изменить строки, перезапустить контейнер `kuma`
(≈15 с простоя, ложных алертов не будет — Kuma сама и есть даун), проверить статус-страницу.
Так 2026-11-30 включены «Certificate Expiry Notification = 21» у всех HTTP-мониторов
и добавлен монитор `Stub stratum.is`.

Повторяемые операции — скриптами (вход по логину/паролю из
`/run/secrets/kuma-credentials`, `method=password`, те же вызовы, что у UI):
`scripts/kuma-monitor.mjs list|add-test|add-push|push-url|delete <id> --yes`,
`scripts/kuma-fix-legacy.sh [--apply]` для мониторов без владельца
(`user_id IS NULL` — их не видно в UI). Подробности и журнал — `docs/kuma-monitor.md`.

`error.log` в каталоге Kuma (`/opt/stacks/monitor/kuma/error.log`): Kuma дописывает
каждую ошибку. С 2026-12-03 ротация настроена — `logrotate` + `/etc/logrotate.d/kuma-error`
(20 МБ, 3 копии, сжатие, copytruncate, таймер `logrotate.timer`); конфиг в репозитории —
`infra/kuma/logrotate-kuma-error`, установка — `scripts/install-kuma-logrotate.sh --apply`.
Старый файл (44 МБ) заархивирован в `/opt/backups`.

## Уборка контейнеров вне стеков

Признак мусора — у контейнера нет метки `com.docker.compose.project`:

```sh
# список без проекта (Portainer → Containers, либо Docker API)
docker ps -a --filter label=com.docker.compose.project --format '{{.Names}}'
```

Удаление — Portainer → Containers → выбрать → Remove (с подтверждением владельца).
Так 2026-11-30 удалён `funny_lamport` (остаток `docker run` от 2026-11-28).

## Доступ к хосту по SSH (агент)

```sh
ssh -p 2222 -i ops/ssh/id_ed25519_stratum \
    -o UserKnownHostsFile=ops/ssh/known_hosts agent@82.23.177.216
```

- пользователь `agent`, `sudo` без пароля; группы `agent sudo users` (в группе `docker` не состоит —
  Docker либо `sudo docker`, либо через API Portainer);
- репозиторий на хосте — `/srv/stratum/volume`, владелец `root` (это же содержимое `/workspace`
  в контейнере), поэтому git-команды с хоста: `sudo git -C /srv/stratum/volume ...`;
- бэкап-таймер: `systemctl list-timers | grep stratum` (03:30 CET).

## Команды внутри контейнера (ct-exec)

У агента нет SSH, но есть токен Portainer. Разовые команды в контейнере:

```sh
node scripts/ct-exec.mjs <контейнер> [ожидание_мс] <<'SH'
ls /data
SH
```

Это диагностика и разовые операции; сервисы поднимаются только стеками.

## Правила

- Снапшот — только с остановленными контейнерами, после проверять, что ВМ поднялась.
- Секреты в чат и в репозиторий не попадают.
- Перед изменениями в проде — бэкап или снапшот.
