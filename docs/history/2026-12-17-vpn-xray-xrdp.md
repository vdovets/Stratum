# 2026-12-17: резервный Xray/3x-ui и XRDP на stratum

## Что
- Развёрнут стек `x-ui` (3x-ui `v3.12.0` с digest) через `infra/x-ui/deploy.sh`:
  Portainer id 24, контейнер `x-ui` Up; панель `127.0.0.1:2053`, Xray `8443/TCP`.
  Бэкап и откат: `/workspace/inbox/backups/20261216-200424-x-ui/rollback.sh`.
- Создан inbound `vpn-offlinenet`: VLESS + REALITY, `xtls-rprx-vision`, порт 8443,
  target/SNI `www.microsoft.com:443`, shortId 8 hex; 4 клиента с отдельными UUID:
  `laptop`, `phone`, `family-1`, `family-2` (UUID/ключи только в панели, не в git).
  Скрипт: `infra/x-ui/setup-inbound.sh` (бэкап базы x-ui и `rollback.sh` —
  `/srv/stratum/volume/inbox/backups/20261217-114558-x-ui-inbound/`).
- Учётка панели 3x-ui: `admin` + случайный пароль, сгенерированный скриптом; файл
  root-only `/opt/stacks/x-ui/secrets/panel-admin.txt` (каталог 700, файл 600).
  В чат и git пароль не попадает; читать владельцу через `sudo`.
- Установлен XRDP `0.10.1-4.1ubuntu0.1` + `xorgxrdp` + XFCE + `xfce4-terminal`
  (`infra/xrdp/install-xrdp.sh`): сервисы `xrdp` и `xrdp-sesman` active/enabled,
  слушают только `127.0.0.1:3389`; ключ `/etc/xrdp/key.pem` принадлежит `xrdp`
  (600), потому что `/etc/ssl/private` в этой системе 700 root:root и snakeoil-ключ
  пользователю xrdp недоступен. Бэкап и откат:
  `/srv/stratum/volume/inbox/backups/20261216-211654-xrdp/rollback.sh`.
- `ufw` не менялся: 8443 публикует Docker (в обход ufw), 3389 наружу не открыт,
  правил 3389 в ufw нет. 443/TCP по-прежнему NPM; сайты `nginx` 200, `core` 401.

## Где видно
- Панель (только через тоннель): `ssh -N -L 127.0.0.1:2053:127.0.0.1:2053 ...`,
  затем `http://127.0.0.1:2053/`; логин из `/opt/stacks/x-ui/secrets/panel-admin.txt`.
- На сервере: `node scripts/portainer-stack.mjs status x-ui` (id 24),
  `ss -ltn` — `0.0.0.0:8443`, `127.0.0.1:2053`, `127.0.0.1:3389`, `0.0.0.0:443`;
  `systemctl is-active xrdp xrdp-sesman` — `active`; `curl -I https://nginx.offlinenet.io`
  — 200, `https://core.offlinenet.io` — 401.
- Xray-клиенты/ссылки/QR — в панели (inbounds → `vpn-offlinenet`), каждому свой
  UUID. На ноутбуке: `bridge.bat -Tunnel` даёт SOCKS `127.0.0.1:1080` и RDP
  `127.0.0.1:13389`.
- Извне: `82.23.177.216:8443` открыт, `:3389` — connection refused, `:2053` — нет.

## Проверка
- `node scripts/portainer-stack.mjs status x-ui` — id 24, status 1.
- `docker logs --tail=20 x-ui` (без вывода логина/пароля) — `Xray 26.11.9 started`;
  предупреждения Xray: REALITY на не-443 порту и выбранный target `www.microsoft.com`
  повышают риск блокировки у GFW — это не ошибка запуска.
- `curl -sS -o /dev/null -w '%{http_code}' http://127.0.0.1:2053/` на хосте — 200.
- `ss -ltnH | grep ':3389'` — только `127.0.0.1:3389`; `ufw status | grep 3389` — пусто.
- С ноутбука/телефона пока не проверено: нужен RDP-пароль пользователя `agent`
  (сейчас `passwd -S agent` = `L`, пароль заблокирован) и импорт конфигов из панели.

## Откат
- Inbound/учётка: `bash /srv/stratum/volume/inbox/backups/20261217-114558-x-ui-inbound/rollback.sh`
  (остановит x-ui, вернёт базу из бэкапа, запустит контейнер; учётка вернётся к
  состоянию до скрипта).
- Стек x-ui: `bash /workspace/inbox/backups/20261216-200424-x-ui/rollback.sh` или
  `node scripts/portainer-stack.mjs delete x-ui --backup <dir>`.
- XRDP: `sudo bash /srv/stratum/volume/inbox/backups/20261216-211654-xrdp/rollback.sh`.
- Портал/документы: revert PR с этой записью; данные панели не удалять без отдельного
  согласия.

## Долги/открыто
- Владельцу задать пароль пользователя `agent` для RDP (или создать отдельного
  пользователя) и проверить RDP с ноутбука; сейчас вход по RDP без пароля невозможен.
- Проверить Xray с ноутбука и телефона, отдельным UUID семьи.
- Выбор target/SNI REALITY (`www.microsoft.com` по умолчанию) при необходимости
  поменять в панели; REALITY не гарантирует обход GFW.
- Guacamole на `desktop.offlinenet.io` не разворачивается до замера критериев
  (отклик RDP < 150 мс, копирование 10 МБ < 10 с).
