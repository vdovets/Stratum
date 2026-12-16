# x-ui — резервный VPN Xray (3x-ui)

Зачем: свой Xray-core с VLESS+REALITY как **резерв** к Amnezia Premium и
семейный VPN (у каждого свой UUID). Amnezia Premium остаётся основным; REALITY
не гарантирует обход GFW — не обещать. Общая картина и факты проверки — в
[docs/vpn-xray-xrdp.md](../../docs/vpn-xray-xrdp.md).

## Состав

| Файл | Что |
|---|---|
| `docker-compose.yml` | стек Portainer `x-ui`: `ghcr.io/mhsanaei/3x-ui:v3.12.0@sha256:5c7afa…`; панель `127.0.0.1:2053`, Xray `8443/TCP` |
| `deploy.sh` | защищённый деплой: бэкап → проверка compose → Portainer → проверка; при сбое откат |
| `README.md` | этот порядок: деплой, вход, проверка, откат |

Почему 8443, а не 443: на 16.12 порт 443 занят NPM (`docker-proxy`), сайты на
нём трогать нельзя. Панель 3x-ui слушает только loopback хоста.

**Важно про порт и ufw.** Docker публикует `8443:8443` в обход ufw: порт
становится доступен снаружи сразу при деплое стека, а не после `ufw allow`.
Поэтому гейт — только деплой после «да» владельца; ufw-правило для 8443 не
используется и не создаёт ложного ощущения защиты. Откат — удаление стека:
порт закрывается вместе с контейнером. 2053 и 3389 наружу не публикуются.

## Порядок после «да» владельца

Запуск из контейнера `dsh` в `/workspace` (main после мержа; свой worktree
скрипт намеренно отклоняет):

```bash
bash infra/x-ui/deploy.sh
```

Скрипт сам делает:

1. **Бэкап** `inbox/backups/<штамп>-x-ui/` (права 600): compose и имена env
   прежнего стека через `portainer-stack.mjs export` (если стек уже был),
   `stack-before.txt`, `host-before.txt` (ufw/ss/docker ps), tar
   `/opt/stacks/x-ui` (если каталог есть) и `rollback.sh`.
2. **Проверку compose** на хосте: `docker compose -f
   /srv/stratum/volume/infra/x-ui/docker-compose.yml config -q` — без неё не
   начинает.
3. Каталог данных `sudo install -d -m 700 /opt/stacks/x-ui/db`.
4. **Деплой** через Portainer (`scripts/portainer-stack.mjs deploy x-ui …`).
5. **Проверку**: контейнер `x-ui` Up, `127.0.0.1:2053` слушает, `8443`
   опубликован, `https://nginx.offlinenet.io` и `https://core.offlinenet.io`
   отвечают, панель отвечает на `http://127.0.0.1:2053/`.
6. **Откат при сбое**: `rollback.sh` вернёт прежний compose (если был) или
   удалит новый стек через `delete x-ui --backup …` (бэкап перед удалением).
   Данные `/opt/stacks/x-ui` откат не удаляет — при первом деплое там только
   пустая база; при повторном это осознанное решение.

Скрипт печатает путь бэкапа и отката. Ручные шаги не нужны.

## Первый вход в панель

Первый запуск печатает **один раз** случайные логин/пароль в `docker logs x-ui`.
Не пересылать их в чат/Telegram; сразу сменить пароль в Panel Settings.

```bash
ssh -o StrictHostKeyChecking=accept-new -i ops/ssh/id_ed25519_stratum \
  -p 2222 agent@82.23.177.216 'sudo -n docker logs x-ui 2>&1 | grep -i "Username"'
```

Для браузера надёжнее разовый тоннель (браузер часто обходит прокси для
`localhost`), с ноутбука:

```bash
ssh -N -L 127.0.0.1:2053:127.0.0.1:2053 -i "$env:USERPROFILE\.ssh\id_ed25519_hostkey_de" -p 2222 agent@82.23.177.216
```

и открыть `http://127.0.0.1:2053/`. Для curl/CLI подходит и SOCKS моста
(`bridge.bat -Tunnel` → `127.0.0.1:1080`):
`curl -x socks5h://127.0.0.1:1080 http://127.0.0.1:2053/`.

В панели: Add Inbound → VLESS, порт `8443`, flow `xtls-rprx-vision`, security
`REALITY` (dest/SNI — стабильный TLS 1.3 сайт, ключи и shortIds генерирует
панель), затем отдельный UUID на каждого члена семьи. UUID, приватные ключи и
ссылки-подписки в git не кладём.

## Проверка после настройки Xray

```bash
node scripts/portainer-stack.mjs status x-ui
ssh -o StrictHostKeyChecking=accept-new -i ops/ssh/id_ed25519_stratum \
  -p 2222 agent@82.23.177.216 \
  'sudo -n ss -ltnp | grep -E ":(443|2053|8443)\b"; sudo -n docker port x-ui 8443/tcp'
```

Ожидаемо: 443 — `docker-proxy` (NPM жив), 2053 — только `127.0.0.1`,
8443 — опубликован Docker и отвечает Xray; панель доступна через тоннель;
Xray подключается с ноутбука и телефона; у членов семьи свои UUID.

## Откат

```bash
bash /workspace/inbox/backups/<штамп>-x-ui/rollback.sh
```

Или вручную теми же скриптами (если бэкап утерян):

```bash
node scripts/portainer-stack.mjs delete x-ui --backup /workspace/inbox/backups/<штамп>-x-ui/delete-backup
```

Перед удалением убедиться, что NPM/сайты живы (`curl` выше) и бэкап на месте.
Повторный деплой — снова `bash infra/x-ui/deploy.sh`.

## Границы

- 443/NPM не трогаем; новых публичных портов, кроме 8443/TCP, нет.
- Панель 3x-ui наружу не публикуется (только `127.0.0.1:2053`).
- Секреты — только в панели/на хосте, не в compose и не в git.
- Встроенный fail2ban выключен (нет `NET_ADMIN`/`NET_RAW`); IP-лимиты Xray
  можно включить позже отдельным решением, не расширяя права по умолчанию.
