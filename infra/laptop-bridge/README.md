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
ноутбук: MCP на 127.0.0.1:8000, sshd на 127.0.0.1:22
```

## Порты и что они значат

| Порт на хосте | Куда ведёт | Зачем |
|---|---|---|
| `172.20.0.1:8410` | `127.0.0.1:8000` ноутбука | MCP-эндпоинт Perplexity (`pwm serve-mcp`) |
| `172.20.0.1:8411` | `127.0.0.1:22` ноутбука | агент сам ведёт хозяйство на ноутбуке |
| `127.0.0.1:1080` ноутбука | SOCKS5 через ssh до stratum | панель 3x-ui `127.0.0.1:2053` и другие локальные сервисы сервера |
| `127.0.0.1:13389` ноутбука | `127.0.0.1:3389` stratum | RDP (XRDP после установки по «да») |

`bridge.bat` поднимает в том же `ssh` ещё `-D 127.0.0.1:1080` и
`-L 127.0.0.1:13389:127.0.0.1:3389`; обратный сенсор `-R 8410/-R 8411` и режимы
не менялись. Если 1080 или 13389 уже заняты другим процессом, эти два форварда
пропускаются — туннель сенсора всё равно поднимается; `-Status` показывает
фактические слушатели. Локальные слушатели только на loopback ноутбука,
публичных портов нет. `8080 → NPM admin 127.0.0.1:81` из исходного плана не
добавлен: на сервере `127.0.0.1:81` не слушает (NPM admin — контейнер
`172.20.0.4:81` и `https://nginx.offlinenet.io`); порт 8080 остаётся резервом.

Наружу не выставлено ничего: слушатели `8410/8411` живут на адресе docker-моста,
а ufw пускает к ним только подсеть `172.20.0.0/16`. Публичного порта нет, NAT не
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

Где живёт dgs, оттуда и сенсор: **dgs — приложение Windows**, поэтому основной путь —
Windows. Каждая строка — своя вставка (многострочные блоки в терминал запрещены,
AGENTS.md § Терминал).

### Windows (dgs — приложение Windows)

1. **PowerShell от администратора**, одна строка — ставит OpenSSH-сервер, включает
   автозапуск, задаёт оболочку и кладёт публичный ключ агента:

   ```powershell
   Add-WindowsCapability -Online -Name OpenSSH.Server~~~~0.0.1.0; Set-Service sshd -StartupType Automatic; Start-Service sshd; New-ItemProperty -Path "HKLM:\SOFTWARE\OpenSSH" -Name DefaultShell -Value "C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe" -PropertyType String -Force | Out-Null; $f="$env:ProgramData\ssh\administrators_authorized_keys"; Add-Content -Path $f -Value 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGCM+H+YwM98Qve287kdto04GaoB2MWeKgay6xjIvCH4 dsh-agent@stratum'; icacls $f /inheritance:r /grant "Administrators:F" /grant "SYSTEM:F" | Out-Null; Get-Service sshd | Select-Object Status,StartType
   ```

   Правило Windows-файрвола для 22/tcp **не включается**: туннель идёт изнутри
   наружу, входящий доступ не нужен.

   **Если `Add-WindowsCapability` говорит `The source files could not be found`** —
   это недоступный Windows Update, а не ошибка команды. Тогда — из ZIP-релиза
   Microsoft, без Windows Update:

   ```powershell
   $ErrorActionPreference='Stop'; Invoke-WebRequest 'https://github.com/PowerShell/Win32-OpenSSH/releases/latest/download/OpenSSH-Win64.zip' -OutFile "$env:TEMP\ossh.zip"; Expand-Archive "$env:TEMP\ossh.zip" -DestinationPath 'C:\Program Files\' -Force; & 'C:\Program Files\OpenSSH-Win64\install-sshd.ps1'; Set-Service sshd -StartupType Automatic; Start-Service sshd; $f="$env:ProgramData\ssh\administrators_authorized_keys"; Add-Content -Path $f -Value 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGCM+H+YwM98Qve287kdto04GaoB2MWeKgay6xjIvCH4 dsh-agent@stratum'; icacls $f /inheritance:r /grant '*S-1-5-32-544:F' /grant '*S-1-5-18:F'; Get-Service sshd | Select-Object Status,StartType
   ```

   Группы в `icacls` заданы **SID-ами**: на русской Windows имени `Administrators`
   нет, и текстовый вариант падает с `No mapping between account names and security IDs`.
2. `uv tool install perplexity-web-mcp-cli` (Python 3.10–3.13) — сенсор.
3. `pwm login` — вход в Perplexity Pro по email и коду из письма. Токен остаётся
   на ноутбуке и никуда не копируется.
4. `$env:PWM_CONNECTORS_ENABLED=0; pwm serve-mcp --transport streamable-http` —
   демон MCP на `127.0.0.1:8000`, путь `/mcp`.

   **Если `pwm` не найден, а `uv tool install` говорит «уже установлен»** — пакет стоит,
   но каталог инструментов uv не в `PATH`. Одна строка на сеанс:
   `$bin = uv tool dir --bin; $env:Path = "$bin;$env:Path"; pwm --version`.
   Чтобы не повторять: `[Environment]::SetEnvironmentVariable('Path', "$bin;" + [Environment]::GetEnvironmentVariable('Path','User'), 'User')`.

   Проверено 14.12 в контейнере: `pwm serve-mcp --transport streamable-http` отдаёт
   рукопожатие на `/mcp` (`serverInfo: perplexity-web-mcp 2.14.7`, протокол `2025-06-18`),
   а `infra/laptop-bridge/probe.mjs --initialize` его читает.
5. В PowerShell (не в cmd):

   ```powershell
   ssh -N -T -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -R 172.20.0.1:8410:127.0.0.1:8000 -R 172.20.0.1:8411:127.0.0.1:22 -D 127.0.0.1:1080 -L 127.0.0.1:13389:127.0.0.1:3389 -i "$env:USERPROFILE\.ssh\id_ed25519_hostkey_de" -p 2222 agent@82.23.177.216
   ```

Шаги 4–5 одним файлом из папки `infra/laptop-bridge/laptop`: самодостаточный `bridge.bat`
(сам запросит администратора; PowerShell встроен — копировать один файл). Без аргументов =
`-All`: сенсор в отдельном окне и туннель в текущем с переподключением каждые 5 с;
`-Status` — pwm, MCP :8000, ключ, sshd, туннель, задача; `-Sensor` / `-Tunnel` — по
отдельности; `-Stop` — остановить pwm и ssh моста; `-InstallTask` / `-RemoveTask` —
поставить/снять задачу `dsh-laptop-bridge` при входе пользователя (AtLogOn, Highest,
AllowStartIfOnBatteries, без лимита времени; до входа токен Perplexity недоступен).
`bridge.ps1` в репозитории — исходник (с BOM), для работы bat не нужен.

**Правка `.ps1` только с BOM.** Windows PowerShell 5.1 читает файл без BOM
как ANSI: русский текст превращается в \`P°C|PЄP°\`, и парсер падает на первом
литерале (поймано 14.12). Оба наших скрипта — `bridge.ps1` и
`scripts/windows-plugins.ps1` — хранятся с UTF-8 BOM, и это сторожит тест
`scripts/windows-plugins.test.mjs`.

### Запуск одной строкой (Windows, без PATH и без папки скрипта)

Две ошибки, которые ловит каждый, кто открывает PowerShell не в папке скрипта:
`pwm` и `bridge` — не программы, а инструмент uv и наш `.ps1`. Поэтому полный путь:

```powershell
powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\dsh\repo\infra\laptop-bridge\laptop\bridge.ps1" -Status
```

`-Status` показывает, что поднято; `-All` поднимает сенсор в отдельном окне и туннель
в текущем. Если `pwm` ругается «не найден» внутри скрипта — это другой случай:
каталог инструментов uv не в PATH, лечится строкой из шага 4.

**Строки бывают «для сервера» и «для ноутбука».** Серверные (`sudo`, `/opt/…`) в
PowerShell не работают и дают `Sudo is disabled on this machine` — это не поломка
ноутбука, а строка не из того места.
### WSL2 (полигон, не dgs)

1. `uv tool install perplexity-web-mcp-cli` — один раз; Python 3.10–3.13.
2. `pwm login` — то же самое, но внутри WSL.
3. `PWM_CONNECTORS_ENABLED=0 pwm serve-mcp --transport streamable-http`.
4. `sudo apt-get install -y openssh-server >/dev/null 2>&1; sudo service ssh restart >/dev/null`.
5. `bash infra/laptop-bridge/laptop/tunnel.sh --run` — печатает и запускает ту же строку `ssh -N -R …`.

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
