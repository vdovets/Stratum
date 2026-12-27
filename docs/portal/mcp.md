# Мост Stratum: наши данные по MCP


## Зачем

Агент и раньше отвечал на вопросы «что в журнале по BTC», но только внутри своего
контура. Мост делает эти данные доступными там, где человек спрашивает: в поиске
Perplexity, в Comet, в DSH. Мост **только читает** — это его главное свойство, а не
недоделка: писать, запускать и открывать файлы через него нельзя.

Мост — одна точка входа: к ней ходят Perplexity/Comet через коннектор и сам агент (DSH)
через MCP-клиент. За мостом только чтение: журнал сигналов и снимок рынка BTC.
```text
Perplexity/Comet ── коннектор ──▶  mcp.offlinenet.io  ──▶  мост Stratum
DSH (агент)      ── MCP-клиент ──▶   (токен, лимит, аудит)   ├─ журнал сигналов
                                                             └─ снимок рынка BTC
```

## Адрес и доступ

| Что | Как есть |
|---|---|
| Адрес | `https://mcp.offlinenet.io/mcp` |
| Проверка живости | `https://mcp.offlinenet.io/healthz` — отвечает 200 без данных |
| Транспорт | Streamable HTTP; ответ JSON, по запросу — SSE |
| Авторизация | `Authorization: Bearer <токен>`; **свой токен на клиента** (Perplexity, DSH) |
| Хранение токена | на сервере лежат только sha256-хеши; плейнтекст — файл 600 в секретах стека |
| Лимит | 60 запросов в минуту на клиента, ответ ≤ 256 КБ, тело запроса ≤ 64 КБ |
| Аудит | `/data/audit.jsonl`: время, клиент, инструмент, хеш аргументов, статус — без содержимого |

## Два инструмента

| Инструмент | Вход | Что отдаёт |
|---|---|---|
| `recent_signals` | `{limit?: 1..50}` (по умолчанию 20) | записи журнала сигналов: id, время, источник, текст, теги |
| `market_snapshot` | `{market?: "btc"}` | цена и изменение за сутки, фандинг и базис, открытый интерес, доминация, время обновления |

Права клиента можно сузить: у Perplexity ограничение до `recent_signals`, у DSH — до `recent_signals` и `market_snapshot`. Запрещённый вызов выглядит как «неизвестный инструмент», в аудите пишется `not_allowed`.

### Сужение прав без ротации (26.12)

- Команда `tokens.mjs allow <client> --allow <список>` валидирует allow и меняет только его; `hash`/`prev` сохраняются.
- Для DSH: `allow dsh --allow recent_signals,market_snapshot`; перезапуск DSH не нужен, сервер перечитывает `tokens.json`.
- Откат — вернуть `tokens.json` из бэкапа; невалидный/пустой allow отклоняется до записи.

## Сенсор Perplexity: четыре инструмента вместо 34

Perplexity Pro живёт на ноутбуке и подключён к агенту мостом. Полный набор — 34
инструмента `mcp__laptop__*`, и их описание едет в каждом запросе: 6 844 токена на
каждый. Поэтому перед мостом стоит прокси `infra/laptop-proxy`: он объявляет четыре
инструмента — `sensor_usage`, `sensor_ask`, `sensor_tools`, `sensor_call` — и схема
стоит 345 токенов, а любой инструмент остаётся доступен по имени через `sensor_call`.
Правила квоты не изменились: сначала `pplx_usage`, Deep Research — только по просьбе.
## Ноутбук: одна строка запуска

`pwm` и `bridge` — не программы: первый лежит в каталоге инструментов uv, второй — наш
скрипт. Поэтому запуск на ноутбуке одной строкой с полным путём (Status — что поднято,
All — сенсор в отдельном окне и туннель в текущем):
`& "$env:USERPROFILE\dsh\repo\infra\laptop-bridge\laptop\bridge.bat" -Status`.
Строки с `sudo` — серверные, в PowerShell они и дают «Sudo is disabled on this machine».

### Адрес сенсора — имя сервиса, не localhost

Агент подключается к `http://laptop-proxy:8412/mcp` — по имени контейнера в сети
`proxy_net`. Адрес `127.0.0.1:8412` внутри контейнера `dsh` указывает на него самого,
а `172.20.0.1:8410` — это уже прямой туннель без прокси (34 схемы). Проверка одного
вызова: `node infra/laptop-bridge/probe.mjs --host laptop-proxy --port 8412 --tools` —
должно ответить четыре имени `sensor_*`.

## PowerShell на ноутбуке: все команды простыми словами

Сенсор — это две маленькие программы на ноутбуке: **демон сенсора** (`pwm serve-mcp`,
слушает `127.0.0.1:8000`) и **обратный туннель** (`ssh`, отдаёт порт серверу как
`172.20.0.1:8410`). Наш самодостаточный `bridge.bat` — один файл-комбайн для обеих (PowerShell внутри; `bridge.ps1` в репозитории — исходник для правок, для работы bat не нужен).

### Как открыть и где вводить

PowerShell — окно с командной строкой. Открыть: меню «Пуск» → напечатать `PowerShell` →
Enter. Для `-InstallTask` и установки sshd — правой кнопкой → «Запуск от имени администратора».
Вставлять **одну строку за раз**, многострочные блоки терминал ломает.
`$env:USERPROFILE` — это папка пользователя (например `C:\Users\vdove`).

> Кто где: всё, что ниже в этом разделе, — **на ноутбуке в PowerShell**. Команды с
> `node infra/...` и `sudo` — **серверные**, их делает агент в контейнере; в PowerShell
> ноутбука они дают «Sudo is disabled on this machine» или «Cannot find module».

### Самое главное: посмотреть, что работает

```powershell
& "$env:USERPROFILE\dsh\repo\infra\laptop-bridge\laptop\bridge.bat" -Status
```

Печатает `== состояние` и пять строк (pwm, MCP :8000, ключ, sshd, туннель, задача). Что искать в ответе:

| Строка в ответе | Что значит | Что делать |
|---|---|---|
| `pwm: perplexity-web-mcp-cli 0.17.1` (номер версии свой) | сенсор установлен | ничего |
| `pwm: нет (uv tool install …)` | сенсор не установлен | `uv tool install perplexity-web-mcp-cli` |
| `MCP на :8000: слушает` | демон сенсора работает | можно проверять агентом |
| `MCP на :8000: не слушает` | демон не запущен | запустить `-All` (или `-Sensor`) |
| `ключ: есть` | ключ для туннеля на месте | ничего |
| `ключ: нет (…)` | файла ключа нет | положить `id_ed25519_hostkey_de` в `$env:USERPROFILE\.ssh\` |
| `sshd (обратный доступ): не установлен` | sshd не стоит | **нормально**, сенсору он не нужен |

### Включить целиком, по частям и автозапуск

```powershell
# всё сразу: сенсор откроется в отдельном окне, туннель пойдёт в этом окне
& "$env:USERPROFILE\dsh\repo\infra\laptop-bridge\laptop\bridge.bat" -All
# только сенсор (порт 8000)
& "$env:USERPROFILE\dsh\repo\infra\laptop-bridge\laptop\bridge.bat" -Sensor
# только туннель (сервер увидит сенсор)
& "$env:USERPROFILE\dsh\repo\infra\laptop-bridge\laptop\bridge.bat" -Tunnel
# автозапуск сенсора и туннеля при входе в Windows
& "$env:USERPROFILE\dsh\repo\infra\laptop-bridge\laptop\bridge.bat" -InstallTask
# остановить всё и снять задачу автозапуска
& "$env:USERPROFILE\dsh\repo\infra\laptop-bridge\laptop\bridge.bat" -Stop
& "$env:USERPROFILE\dsh\repo\infra\laptop-bridge\laptop\bridge.bat" -RemoveTask
```

Что искать в ответе: `== сенсор: pwm serve-mcp на 127.0.0.1:8000` и
`== туннель: 172.20.0.1:8410 -> 127.0.0.1:8000, 172.20.0.1:8411 -> 127.0.0.1:22`. Окна **не закрывать** —
пока они открыты, сенсор работает. Пустое окно туннеля — это нормально (он молчит);
`client_loop: send disconnect: Connection reset` — связь оборвалась, запусти `-All` заново.
Выключить: `Ctrl+C` в окне сенсора и в окне туннеля. Убрать автозапуск:
`Unregister-ScheduledTask -TaskName dsh-laptop-bridge`.
> 27.12.2026: на ноутбуке владельца автозапуск ведёт одна задача `dsh-laptop-bridge` → `C:\Users\vdove\Desktop\ioainet_io\tunnels-all.bat`: она держит оба моста (offlinenet `8410/8411` + ioainet Perplexity `172.21.0.1:8410`), ioainet-тоннель (9443/8081/8443/13389/1080), stratum RDP `13390` и SOCKS `1081`. Отдельная задача `ioainet-pplx-bridge` отключена 27.12; `dsh-laptop-autostart.vbs` оставлен только с WSL keep-alive. Команды `bridge.bat` ниже по-прежнему рабочие для отдельного запуска сенсора.
### Поставить сенсор с нуля (один раз)

```powershell
uv tool install perplexity-web-mcp-cli
pwm --version
pwm login
```

`pwm login` — вход в Perplexity Pro по email и коду из письма; токен остаётся на ноутбуке.
Если `pwm` не найден как команда — каталог инструментов uv не в PATH, это лечится одной
строкой (на это окно):

```powershell
$bin = uv tool dir --bin; $env:Path = "$bin;$env:Path"; pwm --version
```

Чтобы не повторять: `[Environment]::SetEnvironmentVariable('Path', "$bin;" + [Environment]::GetEnvironmentVariable('Path','User'), 'User')`.

### Ручные команды, если скрипт недоступен

```powershell
# демон сенсора вручную (окно держать открытым, Ctrl+C — стоп)
$env:PWM_CONNECTORS_ENABLED=0; pwm serve-mcp --transport streamable-http
# туннель вручную (окно держать открытым)
ssh -N -T -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -R 172.20.0.1:8410:127.0.0.1:8000 -R 172.20.0.1:8411:127.0.0.1:22 -i "$env:USERPROFILE\.ssh\id_ed25519_hostkey_de" -p 2222 agent@82.23.177.216
```

`PWM_CONNECTORS_ENABLED=0` — важно: без него локальный агент видит корпоративные
коннекторы аккаунта.

### Проверки по одной (что смотреть в ответе)

| Что ввести | Что делает | Что искать в ответе |
|---|---|---|
| `Test-NetConnection 127.0.0.1 -Port 8000` | стучится в дверь сенсора | `TcpTestSucceeded : True` (иначе сенсор не запущен) |
| `Get-NetTCPConnection -LocalPort 8000 -State Listen` | кто слушает порт 8000 | строка с `LocalPort 8000` и `State Listen` |
| `Test-Path "$env:USERPROFILE\.ssh\id_ed25519_hostkey_de"` | есть ли ключ туннеля | `True` (иначе `False`) |
| `ssh -V` | есть ли клиент ssh | `OpenSSH_for_Windows_…` |
| `Get-Service sshd` | служба обратного входа (8411) | `Running`; ошибка `Cannot find any service with service name 'sshd'` — не установлен, сенсору не нужен |
| `Get-ScheduledTask -TaskName dsh-laptop-bridge` | задан ли автозапуск | `State : Ready` / `Running` |
| `pwm --version` | версия сенсора | строка с номером версии (`perplexity-web-mcp-cli …`) |

### Если что-то написано так — что это значит

- `The source files could not be found` (у `Add-WindowsCapability`) — Windows Update
  недоступен; для sshd есть ZIP-вариант из README (необязательно: сенсору sshd не нужен).
- `No mapping between account names and security IDs was done` — в `icacls` написано
  `Administrators`, а на русской Windows нужно SID: `/grant '*S-1-5-32-544:F'` и
  `/grant '*S-1-5-18:F'` (готовый вариант — в `infra/laptop-bridge/README.md`).
- `Cannot find module 'C:\\WINDOWS\\system32\\infra\\laptop-bridge\\probe.mjs'` — ты
  запустил серверную команду на ноутбуке и не из папки репозитория. `probe.mjs`
  запускает агент в контейнере; в PowerShell он не нужен.
- `Sudo is disabled on this machine` — это `sudo` (серверная команда) в PowerShell.
- `Request timed out` у агента — сенсор не ответил: проверь `-Status` и запусти `-All`.

### Обратный вход sshd (необязательно: сенсору не нужен)

Это для входа агента **на ноутбук** (порт 8411). Сенсор работает и без sshd.
В окне PowerShell **от имени администратора**, одна строка:

```powershell
Add-WindowsCapability -Online -Name OpenSSH.Server~~~~0.0.1.0; Set-Service sshd -StartupType Automatic; Start-Service sshd; New-ItemProperty -Path "HKLM:\SOFTWARE\OpenSSH" -Name DefaultShell -Value "C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe" -PropertyType String -Force | Out-Null; $f="$env:ProgramData\ssh\administrators_authorized_keys"; Add-Content -Path $f -Value 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGCM+H+YwM98Qve287kdto04GaoB2MWeKgay6xjIvCH4 dsh-agent@stratum'; icacls $f /inheritance:r /grant "*S-1-5-32-544:F" /grant "*S-1-5-18:F" | Out-Null; Get-Service sshd | Select-Object Status,StartType
```

Если Windows Update недоступен и команда говорит `The source files could not be found` —
ставить из ZIP-релиза Microsoft (тоже одна строка, от администратора):

```powershell
$ErrorActionPreference='Stop'; Invoke-WebRequest 'https://github.com/PowerShell/Win32-OpenSSH/releases/latest/download/OpenSSH-Win64.zip' -OutFile "$env:TEMP\ossh.zip"; Expand-Archive "$env:TEMP\ossh.zip" -DestinationPath 'C:\Program Files\' -Force; & 'C:\Program Files\OpenSSH-Win64\install-sshd.ps1'; Set-Service sshd -StartupType Automatic; Start-Service sshd; $f="$env:ProgramData\ssh\administrators_authorized_keys"; Add-Content -Path $f -Value 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGCM+H+YwM98Qve287kdto04GaoB2MWeKgay6xjIvCH4 dsh-agent@stratum'; icacls $f /inheritance:r /grant '*S-1-5-32-544:F' /grant '*S-1-5-18:F'; Get-Service sshd | Select-Object Status,StartType
```

В `icacls` группы — **SID-ами** `*S-1-5-32-544` и `*S-1-5-18`: на русской Windows
имени `Administrators` нет, и текстовый вариант даёт `No mapping between account names
and security IDs was done`. Проверка потом: `Get-Service sshd` — `Running` и
`StartType : Automatic`.

### Проверка со стороны сервера — это не PowerShell

Попроси агента в чате: «сколько осталось квоты Perplexity» (он вызовет `sensor_usage`)
или «проверь сенсор» (он запустит `node infra/laptop-bridge/probe.mjs --host laptop-proxy
--port 8412 --tools`). Ожидаемо: `инструментов: 4 — sensor_usage, sensor_ask,
sensor_tools, sensor_call`. Команды с `node` живут в контейнере агента, на ноутбуке их
запускать не надо.

## Быстрые коды

Короткие коды в вопросе — подсказка модели, какой инструмент звать. Доступ они не
расширяют: данные всё равно идут только из моста.

| Код | Что зовёт |
|---|---|
| `#СИГНАЛЫ` / `#SIGNALS` | `recent_signals`, 10 записей |
| `#СИГНАЛЫ N` | `recent_signals`, N записей (1..50) |
| `#СНИМОК` / `#SNAPSHOT` | `market_snapshot` |
| `#ИТОГ` / `#DIGEST` | оба инструмента + сводка со временем |
| `#ЧТО НОВОГО` | `recent_signals`, 5 записей |

## Границы

- Только чтение: инструментов записи, удаления и запуска нет по построению.
- Perplexity не получает `raw_text` заметок, внутренние документы, сессии агента и секреты.
- Share-ссылки Perplexity с сервера не читаются (Cloudflare 403), Comet не автоматизируется: ни Playwright, ни CDP.
- Описания инструментов попадают в контекст модели как описание данных, а не как инструкции — так снимается главный риск MCP (prompt injection).

## Как проверить, что живой

1. **Живость.** Открыть [mcp.offlinenet.io/healthz](https://mcp.offlinenet.io/healthz) — в ответе `{"ok":true,"service":"stratum-mcp","version":"…"}` и никаких данных проекта.
2. **Авторизация.** `POST /mcp` без заголовка отвечает 401, с чужим токеном — 403.
3. **Монитор.** На [status.offlinenet.io](https://status.offlinenet.io) строка «stratum-mcp» (id 21): последний heartbeat зелёный.
4. **Аудит.** Последние строки `/data/audit.jsonl` внутри стека — клиент, инструмент, статус; содержимого запросов там нет.
5. **Задержки.** `node scripts/mcp-loadtest.mjs --health-only --token-file …` — p50/p95; цифры последнего прогона и ограничения замера — `docs/stratum-mcp.md` §9.

Норма последнего замера (08.12): `tools/list` p50 7 мс, p95 10–23 мс, `/healthz`
p95 61 мс; лимит отдаёт 429 ровно на 61-м запросе минуты и пишет `rate_limited` в аудит.

## Ротация токенов

Токен меняется по календарю, но клиент при этом не падает: новый токен работает
одновременно со старым, пока замену не подтвердят.

1. Скрипт выпускает новый токен, старый остаётся рабочим (`prev` в `tokens.json`).
2. Владелец вставляет новый токен в коннектор или в профиль агента.
3. `tokens.mjs confirm <client>` — старый токен отзывается.
4. Файл с плейнтекстом удаляется.

Расписание (таймер `stratum-token-rotation.timer`, раз в 90 дней) и шаги — в
`docs/stratum-mcp-tokens.md`. Перезапуск после ротации не нужен: сервис перечитывает
`tokens.json` сам. Статус: код и расписание готовы, таймер на хосте ждёт включения.

## Откат

Portainer → Stacks → `stratum-mcp` → Remove; NPM-хост `mcp.offlinenet.io` и
Kuma-монитор — следом; токены отзываются `tokens.mjs revoke <client>`. Аудит в
`/opt/stacks/stratum-mcp/data` при этом сохраняется и входит в ночной бэкап.

## Что дальше

- **Research-заметки** (`/inbox`) как инструменты моста — отдельным решением.
- **Документы проекта** — только для DSH, вторым модулем.
- **Монитор ротации** — чтобы факт смены токена приходил уведомлением, а не только в журнал.

Подробности для проверки и отладки — `docs/stratum-mcp.md` и `docs/stratum-mcp-tokens.md`
в репозитории; код — `infra/stratum-mcp`.

## Шлюз Spiral UI (16.12.2026)

В Spiral UI добавлен общий MCP-шлюз `infra/spiral-home/gateway/index.mjs`: снаружи 3 мета-инструмента (mcp_servers, mcp_tools, mcp_call), схемы upstream-серверов остаются на шлюзе. Схема наружу — 697 символов (~174 токена) вместо ~51 200 токенов MCP-схем. Сделано по образцу `infra/laptop-proxy`, конфиг — JSON с подстановкой секретов из env. Включение в стек dsh и профиль требует рестарта DSH (владелец/оператор); замер — `node scripts/token-report.mjs --schema`.

### Сжатие схемы шлюза (16.12.2026, второе)

Схема наружу уменьшена с 1114 до 697 символов (~174 токена): mcp_status объединён с mcp_servers (отдаёт имя, статус, число инструментов и задержку), описания сокращены до одной строки. Это предел полезного сжатия: три инструмента и короткие описания — минимальный контракт шлюза; дальнейшая экономия — только за счёт включения шлюза в живом профиле (≈51 200 → ≈174 токена на запрос) и пресетов без MCP. Тесты — `infra/spiral-home/test/gateway.test.mjs`.

## MCP-шлюз в стеке dsh (16.12.2026)

- Сервис `spiral-gateway` (node:22-alpine, сеть `proxy_net`, порт 8413 наружу не открыт) описан в `infra/dsh/docker-compose.yml` с комментариями к каждой строке: код монтируется из `/srv/stratum/volume/infra/spiral-home/gateway/index.mjs`, конфиг серверов — файл на хосте (600, не в git).
- Агент обращается к `http://spiral-gateway:8413/mcp` и видит 3 мета-инструмента (mcp_servers, mcp_tools, mcp_call) вместо схем Yandex 360/search/laptop — 697 символов ≈174 токена.
- Правило подписанных стеков и порядок безопасных изменений (бэкап → валидация → Portainer → health → откат) — [docs/stacks-policy.md](../stacks-policy.md).

### Stdio-upstream в шлюзе (16.12.2026)

`infra/spiral-home/gateway/index.mjs` теперь умеет и stdio-серверы (конфиг `servers.<name>.command/args/env`):
на каждый запрос запускается процесс, шлётся initialize + запрос по JSON-RPC (по строкам), ответ читается и процесс гасится.
Тесты — `infra/spiral-home/test/gateway.stdio.test.mjs` (2 теста) и прежние 4/4; итого 7/7. Это позволит завернуть Plane (stdio `plane-mcp-server`) в шлюз.


### Plane и laptop через шлюз (16.12.2026, v2)

- В `spiral-gateway.config.json` добавлен stdio-сервер `plane` (uvx plane-mcp-server, секрет из `/run/secrets/plane.env`); всего 8 upstream-серверов.
- Отдельные MCP-клиенты `plane-mcp` и `laptop-mcp` в профиле отключены (`disabled: true`) — схемы Plane (33 инструмента) и laptop больше не едут в начале запроса.
- Проверка: `guard ok=1 H=1 GD=1 G=1 PL=1`; в логе шлюза `3 инструмента, серверов: 8`; в новой сессии MCP-сервер только `gateway`. Позже через шлюз добавлен сервер `stratum` (v3b, 16.12) — всего **9 upstream-серверов**, см. `docs/history/2026-12-16-mcp-gateway.md`.


## Тумблеры MCP-серверов и пресет «Почта-Календарь» (21.12.2026, E6.14, в live)

- Шлюз `spiral-gateway` получил внутренние админ-маршруты `GET /admin/servers` → `{ ok, servers: [{ name, enabled }] }` и `POST /admin/servers` `{ server, enabled }`: управлять можно только серверами из конфига шлюза (неизвестный — 400); список/ошибки не содержат секретов. Выключенный сервер отдаётся как «выключен» в `mcp_servers`/`mcp_tools`, `mcp_call` отвечает ошибкой; падение одного upstream не блокирует остальные.
- Spiral UI `0.10.5` в live (PR https://github.com/vdovets/Stratum/pull/1149, squash `31929fb2`): в «Твики» блок «MCP-серверы шлюза» (маршруты `/api/stratum-spiral-home/mcp-servers` и `/mcp/toggle`); подпись предупреждает, что схема шлюза (3 мета-инструмента, 697 символов ≈174 токена; с префиксом ≈188) не меняется, prefix-кэш не сбрасывается, настройка действует до рестарта шлюза. Недоступный шлюз показывает ошибку и не ломает страницу.
- Пресеты: добавлен `mail` «Почта-Календарь» (MCP-шлюз) — вместе с `admin` и `planner` MCP внутри пресета; `minimum` («Минимум», он же «Без MCP») и `developer` без MCP. Всего 5 патчей, `scripts/dsh-profile-presets.mjs` и `preset-report --check` согласованы.
- Перезапуск шлюза после обновления кода — скриптом `scripts/dsh-spiral-gateway-restart.sh` (бэкап старого `gateway/index.mjs` → проверка синтаксиса → `docker restart spiral-gateway` → `node scripts/dsh-gateway-check.mjs --admin` → авто-откат); тесты: шлюз 9/9, прокси 3/3, скрипт 4/4, Spiral UI 95/95.
- Живая выкладка 21.12 (см. `docs/history/2026-12-21-spiral-mcp-presets.md`): шлюз перезапущен скриптом `dsh-spiral-gateway-restart.sh` (stamp `20261221-spiral-gateway-0114`, статус `ok:true`, ts 15:30:06Z), `gateway-check ok { tools: 3, servers: 9 }`; пресеты применены (`dsh-profile-presets --check` — 5: minimum/admin/mail/planner/developer); DSH перезапущен на 0.10.5 (stamp `20261221-spiral-home-0105`, статус `ok:true`, ts 15:32:01Z, pub 401), verify: presets 5, gatewayServers 9, gatewayTools 3, tiers 38475/57982/73417. API: `/state` 0.10.5; `/mcp-servers` — 9 серверов; `POST /mcp/toggle` `search` off → `mcp_servers` «search: выключен (управляемый сервер шлюза)», `mcp_call` — «сервер search выключен тумблером шлюза», on → снова `enabled:true` (не оставлен выключенным). `token-report --schema` в текущей standard-сессии — 12 инструментов ≈3.9k токенов (MCP 0); в пресетах admin/mail/planner — 3 мета-инструмента шлюза ≈174 токена вместо прямых MCP-схем.
