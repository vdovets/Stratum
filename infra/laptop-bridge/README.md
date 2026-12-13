# `laptop-bridge` — Perplexity Pro как сенсор сервера

Мост в одну сторону: **ноутбук держит MCP, сервер им пользуется.** Ноутбук ничего
не решает и ничего не хранит — он сенсор с домашним IP, где Perplexity Pro не
блокирует Cloudflare. Из дата-центра та же Pro-сессия получает 403
([agents-parity.md](../../docs/agents-parity.md), [бэклог](../../docs/backlog.md)).

```text
агент в контейнере dsh (172.20.0.8)
        │  http://172.20.0.1:8410/mcp
        ▼
хост stratum, docker-мост 172.20.0.1        ← ufw: только 172.20.0.0/16
        │  обратный SSH-туннель (его поднимает ноутбук)
        ▼
ноутбук: MCP на 127.0.0.1:8410, sshd на 127.0.0.1:22
```

## Порты и что они значат

| Порт на хосте | Куда ведёт | Зачем |
|---|---|---|
| `172.20.0.1:8410` | `127.0.0.1:8410` ноутбука | MCP-эндпоинт Perplexity |
| `172.20.0.1:8411` | `127.0.0.1:22` ноутбука | агент сам ведёт хозяйство на ноутбуке |

Наружу не выставлено ничего: оба слушателя живут на адресе docker-моста, а ufw
пускает к ним только подсеть `172.20.0.0/16`. Публичного порта нет, NAT не
трогается.

## Что уже сделано на хосте

Оба шага — файлами в этом каталоге, не разовыми командами:

| Файл | Что делает | Проверка |
|---|---|---|
| `host/install-sshd.sh` | drop-in `90-tunnel-gatewayports.conf`: `GatewayPorts clientspecified` — без него `ssh -R` биндится только на `127.0.0.1` хоста и контейнер его не видит | `sshd -T \| grep gatewayports` → `clientspecified`; скрипт сам валидирует `sshd -t` и откатывает при ошибке |
| `host/ufw-mcp-port.sh` | `ufw allow from 172.20.0.0/16 to 172.20.0.1 port 8410,8411 proto tcp` | `ufw status \| grep 841` — две строки |

`GatewayPorts clientspecified` разрешает **новым** слушателям выбирать адрес; это
не открывает порт само по себе (адрес всё равно фильтрует ufw). Существующие
сессии reload не рвёт.

## Ноутбук

Две строки, каждая своей вставкой (многострочные блоки в терминал запрещены —
AGENTS.md § Терминал):
Порядок: сначала сенсор, потом туннель — `ExitOnForwardFailure=yes` не даст туннелю подняться в пустоту.

1. `uv tool install perplexity-web-mcp-cli` (или `pipx install perplexity-web-mcp-cli`) — один раз; Python 3.10–3.13.
2. `pwm login` — вход в Perplexity Pro по email и коду из письма (TOTP — если включён). Токен остаётся на ноутбуке и никуда не копируется.
3. `PWM_CONNECTORS_ENABLED=0 pwm serve-mcp --transport streamable-http` — HTTP-демон MCP на `127.0.0.1` (по умолчанию `:8000`; если есть `--port`, поставить `8410` — иначе оставить `8000` и поменять `LOCAL_MCP_PORT` в `tunnel.sh`).
4. `sudo apt-get install -y openssh-server >/dev/null 2>&1; sudo service ssh restart >/dev/null` — sshd для обратного доступа.
5. `bash infra/laptop-bridge/laptop/tunnel.sh --run` — печатает и запускает одну строку `ssh -N -R …`. Без репозитория на ноутбуке `bash infra/laptop-bridge/laptop/tunnel.sh` печатает ту же строку для вставки.

`PWM_CONNECTORS_ENABLED=0` — не мелочь: без него любой локальный агент видит
корпоративные коннекторы аккаунта (так пишет документация проекта).

`tunnel.sh --check` заранее говорит, чего не хватает (ключ, ssh, локальный MCP,
sshd). Если `autossh` стоит — используется он, обрыв переживается сам.

## Как проверить

С сервера, из контейнера:

```bash
node infra/laptop-bridge/probe.mjs                 # tcp + время ответа
node infra/laptop-bridge/probe.mjs --initialize     # MCP: initialize и serverInfo
node infra/laptop-bridge/probe.mjs --json           # для отчёта
```

Ноутбук выключен — probe отвечает за миллисекунды понятной строкой
(`соединение отклонено: туннель не поднят…`), а не висит: все ожидания ограничены
`--timeout` (по умолчанию 3000 мс).

## Откат

| Что | Как |
|---|---|
| Убрать ufw-правила | `sudo ufw delete allow from 172.20.0.0/16 to 172.20.0.1 port 8410 proto tcp` (и `8411`) |
| Вернуть sshd как было | `sudo rm /etc/ssh/sshd_config.d/90-tunnel-gatewayports.conf && sudo sshd -t && sudo systemctl reload ssh` |
| Погасить туннель | закрыть сессию `tunnel.sh` на ноутбуке (Ctrl-C) |

## Границы

- Секретов в репозитории нет: ключ ноутбука живёт на ноутбуке, токены MCP — в
  профиле агента.
- Ноутбук — сенсор: если он выключен, инструмент отвечает ошибкой, а не висит;
  работа сервера от него не зависит.
- Токены схемы инструментов считаются по [0019](../../docs/decisions/0019-token-economy.md):
  MCP подключается в профиль, где он нужен, и его схема меряется
  `node scripts/token-report.mjs --schema`.
