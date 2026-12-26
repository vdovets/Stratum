# Резервный VPN Xray/3x-ui и удалённый доступ XRDP

Статус на 2026-12-17: **развёрнуто на stratum** после «да» — стек `x-ui` (Portainer id 24) и XRDP
установлены; панель 3x-ui только loopback, Xray 8443, RDP 3389 только loopback.

## Цель и границы

Поднять на stratum резервный Xray VLESS+REALITY (3x-ui) и удалённый доступ
XRDP+XFCE. Amnezia Premium остаётся основным VPN; свой Xray — резерв и семейный
VPN (свой UUID/конфиг каждому). REALITY не гарантирует обход GFW — не обещать.
443/NPM и сайты не трогаем, 3389 наружу не открываем, секреты — не в git.

## Проверено на сервере 16.12 (до изменений)

- `stratum`, Ubuntu 26.04; RAM 11,4 ГБ (свободно ~6,8 ГБ), диск `/` 151 ГБ
  (занято 52 ГБ, свободно 92 ГБ, 36%).
- `443/TCP` занят NPM (`docker-proxy`, 0.0.0.0 и [::]) — Xray идёт на **8443/TCP**.
  `3389` и `2053` свободны, `8443` свободен; `80` и `2222` — как было.
- ufw активен: 80, 443, 2222 снаружи; 8099/8410/8411 — только с 172.20.0.0/16.
  Правил для 8443/2053/3389 нет.
- Стеков `x-ui`/`xray`/`xrdp` в Portainer нет; `xrdp` и `xray` на хосте не стоят.
- NPM: 24 хоста; `nginx.offlinenet.io → npm:81`, админка NPM живёт в контейнере
  `npm` (172.20.0.4:81, проверено `curl` 200 с хоста). На хосте
  `127.0.0.1:81` **никто не слушает** — поэтому `-L 8080:127.0.0.1:81` в мост не
  добавлен; NPM admin открывается как `https://nginx.offlinenet.io`, порт
  ноутбука 8080 остаётся свободным резервом. Если нужен именно localhost:8080 —
  это отдельное изменение NPM-стека (только после «да»).
- DNS: `desktop.offlinenet.io` и `vpn.offlinenet.io` резолвятся в 82.23.177.216;
  NPM-хостов и сертификатов у них нет. `desktop` — только под будущий Guacamole
  (если понадобится страница Chrome), `vpn` — резерв, панель 3x-ui туда не публикуем.
- sshd: `GatewayPorts clientspecified`, `AllowTcpForwarding yes` — форварды моста
  (`-R`/`-L`/`-D`) работают без новых правил файрвола.

## Порты и роли

| Где | Порт | Что |
|---|---|---|
| stratum | 443/TCP | NPM (не трогать) |
| stratum | 8443/TCP | Xray-core VLESS+REALITY, inbound `vpn-offlinenet` (Docker публикует; ufw не гейт) |
| stratum | 127.0.0.1:2053 | панель 3x-ui, только loopback; вход через SSH-тоннель |
| stratum | 127.0.0.1:3389 | XRDP, только loopback (установлен 17.12) |
| ноутбук | 127.0.0.1:1080 | SOCKS5 через SSH моста (в т.ч. панель 3x-ui) |
| ноутбук | 127.0.0.1:13389 | RDP → `127.0.0.1:3389` сервера (XRDP установлен; нужен пароль пользователя) |
| ноутбук | 127.0.0.1:8080 | свободный резерв; NPM admin — через `https://nginx.offlinenet.io` |
| stratum | 172.20.0.1:8410/8411 | сенсор Perplexity и обратный ssh моста (как было) |

## Что развёрнуто и лежит в репозитории
| Файл | Что |
|---|---|
| `infra/x-ui/docker-compose.yml` | стек `x-ui`: 3x-ui `v3.12.0` с digest, панель loopback:2053, Xray 8443, база `/opt/stacks/x-ui/db`; сеть `xui_net` (имя без префикса `x-`: Compose считает такие ключи extension-полями) |
| `infra/x-ui/README.md` | порядок: бэкап → проверка compose → деплой → вход → проверка → откат |
| `infra/x-ui/deploy.sh` | защищённый деплой: бэкап compose/env-имён/данных, проверка compose, Portainer, ожидание старта до 90 с, проверки, автооткат |
| `infra/x-ui/setup-inbound.sh` | идемпотентно создаёт inbound 8443/REALITY и 4 UUID; бэкап базы x-ui, root-only пароль панели, откат |
| `infra/xrdp/install-xrdp.sh` | установка XRDP+XFCE (+`ssl-cert`), свой ключ `/etc/xrdp/key.pem` (приватные ssl-каталоги 700 root:root), бэкап, loopback-порт и автооткат |
| `infra/xrdp/README.md` | установка, проверка, откат, границы |
| `infra/laptop-bridge/laptop/bridge.ps1`, `bridge.bat` | в тот же ssh добавлены `-D 127.0.0.1:1080` и `-L 127.0.0.1:13389:127.0.0.1:3389`; локальные форварды условны (занятый порт не роняет сенсор); `-R` сенсора и режимы сохранены; `bridge.bat` пересобран |
| `scripts/portainer-stack.mjs` | добавлены `export` (compose+имена env) и `delete --backup` для отката |
| `docs/admin-scripts.md` | строки x-ui и XRDP в списке админ-операций |
| `docs/recon/registry.md`, `matrix.md` | ST-23 `x-ui`, ST-24 `xrdp`, DM-36/37, DC-119 — статус: развёрнуто 17.12 |

Панель 3x-ui: учётка `admin`, пароль сгенерирован `setup-inbound.sh` и лежит только на
хосте root-only в `/opt/stacks/x-ui/secrets/panel-admin.txt` (600; читать через `sudo`,
в чат/git не переносить). Вход с ноутбука — через разовый тоннель
`ssh -N -L 127.0.0.1:2053:127.0.0.1:2053 ...` (браузер `http://127.0.0.1:2053/`) или SOCKS 1080.
Inbound `vpn-offlinenet` создан: VLESS, 8443, `xtls-rprx-vision`, REALITY,
target/SNI `www.microsoft.com:443`; 4 клиента с отдельными UUID — `laptop`, `phone`,
`family-1`, `family-2` (UUID/ключи/подписки только в панели, не в git). Ссылки/QR и
смена target — в панели. Xray пишет предупреждения о не-443 порте и выбранном
target: REALITY не гарантирует обход GFW.

## Развёрнуто 17.12

- x-ui: Portainer id 24, контейнер Up; панель 2053, Xray 8443; inbound id 1 (4 UUID).
- XRDP 0.10.1 + XFCE: `xrdp`/`xrdp-sesman` active/enabled, только `127.0.0.1:3389`,
  ufw не менялся; ключ `/etc/xrdp/key.pem` принадлежит `xrdp` (600).
- Проверки сервера: 8443 снаружи открыт, 3389 снаружи закрыт; 2053 только loopback;
  `nginx` 200, `core` 401. Журнал: [docs/history/2026-12-17-vpn-xray-xrdp.md](history/2026-12-17-vpn-xray-xrdp.md).
- С ноутбука/телефона ещё не проверено: нужен RDP-пароль пользователя `agent`
  (сейчас `passwd -S agent` = `L`) и импорт конфигов из панели.
## Порядок деплоя (выполнено 17.12)

1. **x-ui**: `bash infra/x-ui/deploy.sh` — бэкап (`inbox/backups/<штамп>-x-ui/`:
   compose/env-имена прежнего стека, состояние хоста, данные, `rollback.sh`),
   проверка compose на хосте, каталог `/opt/stacks/x-ui/db`, деплой Portainer,
   проверки (контейнер Up, 2053 loopback, 8443, панель, сайты NPM); при сбое —
   откат. Docker публикует 8443 в обход ufw — порт открывается деплоем (после «да»).
2. **Панель и inbound**: `setup-inbound.sh` уже создал учётку `admin` с root-only
   паролем, inbound VLESS+REALITY 8443 (`vpn-offlinenet`) и 4 UUID (`laptop`, `phone`,
   `family-1`, `family-2`); повторный запуск идемпотентен, ссылки/QR и target — в панели.
3. **XRDP**: `ssh ... 'sudo -n bash -s' < infra/xrdp/install-xrdp.sh` (бэкап, проверка
   ufw, только 127.0.0.1:3389; ключ `/etc/xrdp/key.pem` — `xrdp`, 600); установлен 17.12.
4. **Проверка**: на сервере пройдено (8443 открыт, 3389/2053 снаружи закрыты, сайты
   живы); с ноутбука и телефона — ждёт владельца: Xray-конфиги из панели, отдельный
   UUID каждому, RDP на `127.0.0.1:13389` (после задания пароля пользователю `agent`).
5. **Откат**: inbound — `/srv/stratum/volume/inbox/backups/20261217-114558-x-ui-inbound/rollback.sh`;
   стек x-ui — `/workspace/inbox/backups/20261216-200424-x-ui/rollback.sh`; XRDP —
   `/srv/stratum/volume/inbox/backups/20261216-211654-xrdp/rollback.sh`; данные — осознанно.

## Открытые вопросы

- NPM admin через `127.0.0.1:8080` — не нужен (владелец ответил «нет»); доступ как раньше — `https://nginx.offlinenet.io`.
- RDP-пароль пользователя `agent` не задан (`passwd -S agent` = `L`) — владелец 26.12 подтвердил, что задаст пароль сам и проверит Xray/RDP; L445/L446 остаются открытыми до его действий. Команда: `ssh -t -p 2222 agent@82.23.177.216 passwd` (секрет в чат не вставлять), затем проверить RDP.
- Guacamole на `desktop.offlinenet.io` — только после замера (L447 решим после RDP/Xray владельца): RDP через тоннель
  (`127.0.0.1:13389`), отклик ввода < 150 мс и копирование 10 МБ < 10 с —
  приемлемо; хуже — сначала разбирать сеть/тоннель/Xray. Сейчас не разворачиваем.
- target/SNI REALITY сейчас `www.microsoft.com:443` (можно поменять в панели); Xray
  предупреждает о не-443 порте и выбранном target — влияние на блокировки у провайдера
  проверить с ноутбука/телефона.
- REALITY не гарантирует обход GFW; поведение у конкретного провайдера проверить
  на телефоне/ноутбуке после установки.

## Как проверялись факты (read-only, 16.12)

- Порты, ufw, память, диск, контейнеры, NPM hosts и sshd — ssh на stratum от `agent`:
  `sudo -n ss -ltnp` (443 = docker-proxy; 3389/2053/8443 пусто), `free -m`,
  `df -h /`, `sudo -n ufw status`, `sudo -n sshd -T | grep -E 'gatewayports|allowtcpforwarding'`,
  чтение `database.sqlite` NPM через `sudo -n python3` (24 хоста; desktop/vpn нет),
  `curl` с хоста на `172.20.0.4:81` → 200, на `127.0.0.1:81` → 000 (не слушает).
- DNS: `getent hosts desktop.offlinenet.io vpn.offlinenet.io` → оба `82.23.177.216`.
- `apt-cache policy xrdp` → candidate `0.10.1-4.1ubuntu0.1` (поддерживает `port=tcp://…`).
- Сырые выводы в git не сохранялись (read-only проверка до «да»); команды выше
  повторяют их.
