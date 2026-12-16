# x-ui — резервный VPN Xray (3x-ui)

Зачем: свой Xray-core с VLESS+REALITY как **резерв** к Amnezia Premium и
семейный VPN (у каждого свой UUID). Amnezia Premium остаётся основным; REALITY
не гарантирует обход GFW — не обещать. Общая картина и факты проверки — в
[docs/vpn-xray-xrdp.md](../../docs/vpn-xray-xrdp.md).

## Состав

| Файл | Что |
|---|---|
| `docker-compose.yml` | стек Portainer `x-ui`: `ghcr.io/mhsanaei/3x-ui:v3.12.0@sha256:5c7afa…`; панель `127.0.0.1:2053`, Xray `8443/TCP` |
| `host/ufw-xray-port.sh` | открыть/закрыть 8443/tcp в ufw (`--delete` — откат) |
| `README.md` | этот порядок: бэкап → деплой → проверка → откат |

Почему 8443, а не 443: на 16.12 порт 443 занят NPM (`docker-proxy`), сайты на
нём трогать нельзя. Панель 3x-ui слушает только loopback хоста; с ноутбука —
через SSH-тоннель моста (`SOCKS5 127.0.0.1:1080`) или разовый `ssh -L`.

## Порядок после «да» владельца

Команды — из контейнера `dsh` в `/workspace` (или из своего worktree после
мержа); изменения на хосте — по ssh с ключом агента.

### 1. Бэкап до изменений

```bash
STAMP=$(date +%Y%m%d-%H%M)
BK=/workspace/inbox/backups/$STAMP-x-ui
mkdir -p "$BK" && chmod 700 "$BK"
node scripts/portainer-stack.mjs list > "$BK/portainer-before.txt" 2>&1 || true
ssh -o StrictHostKeyChecking=accept-new -i ops/ssh/id_ed25519_stratum -p 2222 agent@82.23.177.216 \
  'sudo -n ufw status numbered; sudo -n ss -ltn; sudo -n docker ps --format "{{.Names}}"' \
  > "$BK/host-before.txt" 2>&1
# Если стек уже существует — сохранить его compose из Portainer (Stack → Web editor).
```

Каталог `/opt/stacks/x-ui` на 16.12 отсутствует; при повторном запуске сохранить
`/opt/stacks/x-ui/db` в тот же бэкап (`sudo -n tar -C /opt/stacks/x-ui -czf ... db`)
до удаления/обновления. Каталог бэкапа в git не попадает (`inbox/` исключён).

### 2. Каталог данных и деплой

```bash
ssh -o StrictHostKeyChecking=accept-new -i ops/ssh/id_ed25519_stratum -p 2222 agent@82.23.177.216 \
  'sudo -n install -d -m 700 /opt/stacks/x-ui/db'
node scripts/portainer-stack.mjs deploy x-ui infra/x-ui/docker-compose.yml
node scripts/portainer-stack.mjs status x-ui
```

### 3. Открыть 8443

```bash
ssh -o StrictHostKeyChecking=accept-new -i ops/ssh/id_ed25519_stratum -p 2222 agent@82.23.177.216 \
  'sudo -n bash -s' < infra/x-ui/host/ufw-xray-port.sh
```

### 4. Первый вход в панель

Первый запуск печатает **один раз** случайные логин/пароль в `docker logs x-ui`.
Не пересылать их в чат/Telegram; сразу сменить пароль в Panel Settings.

```bash
ssh -o StrictHostKeyChecking=accept-new -i ops/ssh/id_ed25519_stratum -p 2222 agent@82.23.177.216 \
  'sudo -n docker logs x-ui 2>&1 | grep -i "Username"'
```

Открыть панель с ноутбука через SOCKS (`bridge.bat -Tunnel` поднимает
`127.0.0.1:1080`) либо разовым тоннелем:

```bash
ssh -N -L 127.0.0.1:2053:127.0.0.1:2053 -i "$env:USERPROFILE\.ssh\id_ed25519_hostkey_de" -p 2222 agent@82.23.177.216
```

В панели: Add Inbound → VLESS, порт `8443`, flow `xtls-rprx-vision`, security
`REALITY` (dest/SNI — стабильный TLS 1.3 сайт, ключи и shortIds генерирует
панель), затем отдельный UUID на каждого члена семьи. UUID, приватные ключи и
ссылки-подписки в git не кладём.

### 5. Проверка

```bash
node scripts/portainer-stack.mjs status x-ui
ssh -o StrictHostKeyChecking=accept-new -i ops/ssh/id_ed25519_stratum -p 2222 agent@82.23.177.216 \
  'sudo -n ss -ltnp | grep -E ":(443|2053|8443)\b"; sudo -n ufw status | grep 8443'
curl -sI --max-time 10 https://nginx.offlinenet.io | head -1
curl -sI --max-time 10 https://core.offlinenet.io | head -1
```

Ожидаемо: 443 — `docker-proxy` (NPM жив), 2053 — только `127.0.0.1`,
8443 — `docker-proxy` и правило ufw; панель отвечает через тоннель; Xray
подключается с ноутбука и телефона; у членов семьи свои UUID; 3389/2053
снаружи закрыты.

### 6. Откат

```bash
node scripts/portainer-stack.mjs delete x-ui
ssh -o StrictHostKeyChecking=accept-new -i ops/ssh/id_ed25519_stratum -p 2222 agent@82.23.177.216 \
  'sudo -n bash -s -- --delete' < infra/x-ui/host/ufw-xray-port.sh
# удаление данных — только осознанно после проверки бэкапа:
# ssh ... 'sudo -n rm -rf /opt/stacks/x-ui'
```

Перед удалением убедиться, что NPM/сайты живы (`ss -ltnp`, `curl` выше) и что
бэкап из шага 1 на месте. Повторный деплой — снова шаги 1–5.

## Границы

- 443/NPM не трогаем; новых публичных портов, кроме 8443/TCP, нет.
- Панель 3x-ui наружу не публикуется (только `127.0.0.1:2053`).
- Секреты — только в панели/на хосте, не в compose и не в git.
- Встроенный fail2ban выключен (нет `NET_ADMIN`/`NET_RAW`); IP-лимиты Xray
  можно включить позже отдельным решением, не расширяя права по умолчанию.
