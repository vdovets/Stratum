# Резервный VPN Xray/3x-ui и удалённый доступ XRDP

Статус на 2026-12-16: **подготовлено в ветке, не установлено** — установка,
открытие 8443 и любые правки прода/DNS/NPM ждут отдельного «да» владельца.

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
| stratum | 8443/TCP | Xray-core VLESS+REALITY (открыть ufw после «да») |
| stratum | 127.0.0.1:2053 | панель 3x-ui, только loopback |
| stratum | 127.0.0.1:3389 | XRDP, только loopback (после «да») |
| ноутбук | 127.0.0.1:1080 | SOCKS5 через SSH моста (в т.ч. панель 3x-ui) |
| ноутбук | 127.0.0.1:13389 | RDP → `127.0.0.1:3389` сервера (после установки XRDP) |
| ноутбук | 127.0.0.1:8080 | свободный резерв; NPM admin — через `https://nginx.offlinenet.io` |
| stratum | 172.20.0.1:8410/8411 | сенсор Perplexity и обратный ssh моста (как было) |

## Что подготовлено в ветке

| Файл | Что |
|---|---|
| `infra/x-ui/docker-compose.yml` | стек `x-ui`: 3x-ui `v3.12.0` с digest, панель loopback:2053, Xray 8443, база `/opt/stacks/x-ui/db` |
| `infra/x-ui/README.md` | порядок: бэкап → деплой → ufw → первый вход → проверка → откат |
| `infra/x-ui/host/ufw-xray-port.sh` | открыть/закрыть 8443/tcp в ufw (идемпотентно, `--delete` — откат) |
| `infra/xrdp/install-xrdp.sh` | установка XRDP+XFCE с бэкапом, loopback-портом и автооткатом |
| `infra/xrdp/README.md` | установка, проверка, откат, границы |
| `infra/laptop-bridge/laptop/bridge.ps1`, `bridge.bat` | в тот же ssh добавлены `-D 127.0.0.1:1080` и `-L 127.0.0.1:13389:127.0.0.1:3389`; `-R` сенсора и режимы сохранены; `bridge.bat` пересобран |
| `scripts/portainer-stack.mjs` | добавлен `delete <name>` для отката стека |
| `docs/admin-scripts.md` | строки x-ui и XRDP в списке админ-операций |
| `docs/recon/registry.md`, `matrix.md` | ST-23 `x-ui`, ST-24 `xrdp`, DM-36/37, DC-117 — статус «ждёт да» |

Панель 3x-ui (первый запуск сам печатает логин/пароль один раз в `docker logs x-ui`;
сразу сменить пароль в Panel Settings), вход с ноутбука — через SOCKS 1080 или
разовый `ssh -L 127.0.0.1:2053:127.0.0.1:2053`. Xray inbound: VLESS, 8443,
`xtls-rprx-vision`, security REALITY, dest/SNI — стабильный TLS 1.3 сайт;
UUID — отдельный каждому члену семьи; UUID/ключи/подписки в git не кладём.

## Порядок после «да»

1. **Бэкап**: `inbox/backups/<штамп>-x-ui/` (список стеков Portainer, `ufw status
   numbered`, `ss -ltn`, `docker ps`; при повторном запуске — копия `/opt/stacks/x-ui/db`).
2. **x-ui**: `sudo install -d -m 700 /opt/stacks/x-ui/db` на хосте →
   `node scripts/portainer-stack.mjs deploy x-ui infra/x-ui/docker-compose.yml` →
   `ssh ... 'sudo -n bash -s' < infra/x-ui/host/ufw-xray-port.sh`.
3. **Панель**: сменить пароль; создать inbound VLESS+REALITY 8443; выдать
   отдельные UUID семье; при желании — ссылка/QR из панели без публикации в чат.
4. **XRDP**: `ssh ... 'sudo -n bash -s' < infra/xrdp/install-xrdp.sh`; проверить,
   что 3389 слушает только `127.0.0.1` и в ufw нет ALLOW 3389.
5. **Проверка**: Xray с ноутбука и телефона; каждый UUID работает; панель
   доступна только через loopback/тоннель; SOCKS 1080; RDP на `127.0.0.1:13389`;
   сайты NPM живы (`ss`: 443 по-прежнему `docker-proxy`, `curl -I` nginx/core);
   8443 снаружи открыт, 3389/2053 снаружи закрыты.
6. **Откат**: `node scripts/portainer-stack.mjs delete x-ui`;
   `ufw-xray-port.sh --delete`; откат XRDP — `<бэкап>/rollback.sh`; удаление
   данных — только осознанно после проверки бэкапа.

## Открытые вопросы

- Нужен ли доступ к NPM admin именно через `127.0.0.1:8080` (потребует публикации
  `127.0.0.1:81:81` в NPM-стеке) — иначе остаётся `https://nginx.offlinenet.io`.
- Guacamole на `desktop.offlinenet.io` — только после замера скорости RDP через
  тоннель/Xray; сейчас не разворачиваем.
- IP-лимиты/несколько устройств на один UUID и выбор dest/SNI REALITY — решить в
  панели при настройке (влияет на устойчивость, не на порты).
- REALITY не гарантирует обход GFW; поведение у конкретного провайдера проверить
  на телефоне/ноутбуке после установки.
