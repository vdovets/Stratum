# `dsh-laptop` — локальный полигон DSH на ноутбуке T490

Комплект, который превращает ноутбук владельца в **полигон** — маленький DSH со своим
профилем и нашими семью плагинами, — и в **шаблон** для второго контура: то, что здесь
проверяется, переносится на сервер `21258` без переписывания.

| Что | Где |
|---|---|
| Установка одной строкой (WSL2) | `bash infra/dsh-laptop/setup.sh` |
| Профиль полигона | `~/.dsh/profiles/laptop` — семь плагинов ссылками на `infra/dsh-*` |
| Слой настроек | `cordis.patch.yml` (шаблон в этом каталоге, в профиль пишет setup.sh) |
| Короткие правила агента | `AGENTS.laptop.md` → `~/dsh/workspace/AGENTS.md` |
| Локальный портал | `bash infra/dsh-laptop/portal/start.sh` → http://127.0.0.1:8790/ и `/health` |
| Проверки | `node infra/dsh-laptop/check.mjs --run-preflight` |
| Механика и грабли | [docs/DETAIL.md](docs/DETAIL.md) |

## Что ставится

Семь плагинов, каждый — `link:` на каталог в репозитории (правки видны без пересборки):

`@stratum/control`, `@stratum/tags`, `@stratum/push`, `@stratum/pwa-brand`,
`@stratum/reconnect`, `@stratum/dsh-stratum-mcp`, `@stratum/dsh-plane-mcp`.

Порядок и состав заданы в `setup.sh`; версия DSH закреплена — `0.2.2-rc.5`.

## Установка (Windows 11 + WSL2)

1. В PowerShell один раз: `wsl --install -d Ubuntu` (если WSL2 ещё нет), перезагрузка.
2. В Ubuntu: Node.js 22+, git, `npm i -g @deepseek-ai/dsh@0.2.2-rc.5`.
3. Клон репозитория (например, `~/dsh/repo`) и одна строка:

```bash
bash infra/dsh-laptop/setup.sh
```

Скрипт идемпотентен: повторный запуск не плодит ссылки, слой полигона заменяет
предыдущий, AGENTS.md не перезаписывает без `--force`. Проверить установку сразу:
`bash infra/dsh-laptop/setup.sh --verify`.

После установки:

```bash
cd ~/dsh/workspace && dsh --profile laptop   # веб на http://127.0.0.1:3080; AGENTS.md — из workspace
bash infra/dsh-laptop/portal/start.sh # портал: http://127.0.0.1:8790/
node infra/dsh-laptop/check.mjs --run-preflight
```

Если клон лежит не в `~/dsh/repo`, путь передаётся явно: `--repo <путь>` у `check.mjs`
(иначе preflight скажет, что не нашёл `scripts/preflight.sh`).

Ollama живёт на Windows и в LAN не выставляется. Из WSL2 она достижима по IP vEthernet (WSL):
в переменных Windows `OLLAMA_HOST=<IP vEthernet (WSL)>:11434` (адрес — `ipconfig`), затем перезапуск
Ollama. Если без `0.0.0.0` не выходит — `0.0.0.0` плюс правило брандмауэра только на подсеть WSL2
(`New-NetFirewallRule … -RemoteAddress <подсеть WSL2>`); в домашней/чужой сети без правила порт открыт всем.
Модели — `bge-m3` и 4B-клерк; адрес для проверок — `OLLAMA_URL=http://<IP Windows>:11434`
(при mirrored networking — `127.0.0.1`).

## Проверки и порог

`check.mjs` собирает шесть фактов и печатает их одной таблицей; тот же набор отдаёт
`/health` портала (200 — всё зелёное, 503 — нет):

| Проверка | Зелёная, когда |
|---|---|
| DSH | веб отвечает своим кодом (401 — тоже жив: нужен вход) |
| Профиль | в `dsh.profile.bundles` все семь плагинов |
| Ollama | отвечает `/api/tags`, есть `bge-m3` и 4B-модель |
| Теги | плагин в профиле (окно открывается; запись — только с мостом и токеном) |
| Подтверждения | в `~/dsh/audit/*.jsonl` есть `plugin-ready` от `@stratum/control` |
| Preflight | последний прогон `check.mjs --run-preflight` без нарушений (лог `~/dsh/preflight.log`) |

## Мост с управлением (SSH с сервера)

Чтобы агент с сервера мог сам вести установку и проверки на ноутбуке, нужна одна дверь
OpenSSH на Windows — она уже предусмотрена туннелем моста (порт `8411` → `127.0.0.1:22`
ноутбука, см. `infra/laptop-bridge`). Один файл `windows/control-bridge.bat`, запущенный
**от имени администратора**, ставит OpenSSH-сервер (ZIP Microsoft, без Windows Update),
кладёт ключ агента `dsh-agent@stratum` и закрывает дверь: только ключ, только
`127.0.0.1`, только текущий пользователь Windows. Скрипт идемпотентен.

Запуск (PowerShell от администратора, одна строка):
`irm https://raw.githubusercontent.com/vdovets/Stratum/main/infra/dsh-laptop/windows/control-bridge.bat -OutFile "$env:TEMP\control-bridge.bat"; Start-Process "$env:TEMP\control-bridge.bat" -Verb RunAs`

Повторить запуск можно в любой момент — это же и «сброс»: скрипт идемпотентен,
уже установленный sshd не качает заново, конфиг перед правкой сохраняется в
`sshd_config.bak-dsh` и возвращается, если служба не приняла новый. Сценарии:
туннель молчит — перезапустить мост (`bridge.ps1 -All`) и повторить bat; зависшая
SSH-сессия с сервера — перезапустить sshd тем же bat или `Restart-Service sshd`;
другой пользователь Windows — скрипт сам подставит его в `AllowUsers` и покажет имя
для входа; нет интернета при уже установленном OpenSSH — скрипт всё равно нужен
из main (bat качает PS-код с GitHub), поэтому сначала сеть.

Проверка с сервера (при поднятом туннеле):
`ssh -p 8411 -i ops/ssh/id_ed25519_stratum vdove@172.20.0.1 echo ok` → `ok`.
Наружу порт не открыт: sshd слушает только `127.0.0.1:22`, туннель идёт изнутри наружу,
ufw пускает к 8411 только docker-подсеть. Деструктивные действия на ноутбуке — после «да» владельца.

## Ограничения полигона

- **Моста нет.** `tgbridge` живёт на сервере, поэтому окно тегов открывается, но без моста
  показывает ошибку связи (502) и писать не может; push никуда не доставляется,
  подтверждения отвечаются в вебе.
- **MCP без токенов.** `stratum-mcp` включается, когда в `~/.dsh/.credentials.yaml`
  появится `STRATUM_MCP_TOKEN`; `plane-mcp` выключен в слое полигона до появления PAT
  и `uvx` (включение — `docs/DETAIL.md`).
- **Прод не трогаем.** Ни `ufw`, ни DNS, ни серверные секреты; полигон живёт на loopback.
- **Не путать с `infra/dsh-laptop-mcp`** — это мост-сенсор (вторая роль ноутбука), а не полигон.
- **Автозапуска нет:** после перезагрузки WSL портал надо поднять снова (`portal/start.sh`), иначе
  `/health` не отвечает — единственный «прибор» молчит.
- **Native Windows не поддерживается.** Скрипты и профиль рассчитаны на Linux (WSL2):
  иначе пути, `sh` и `bash` в MCP-строках расходятся.

## Откат

```bash
dsh plugin --profile laptop remove @stratum/control   # и так для каждого из семи
```

или удалить профиль целиком: `rm -rf ~/.dsh/profiles/laptop` — веб, бот и прод не
затронуты, полигон просто перестаёт существовать. Каталог `~/dsh` (workspace, аудит,
логи) удаляется отдельно.

## Проверки комплекта в репозитории

```bash
node --test infra/dsh-laptop/test/*.test.mjs   # 26 тестов: проверки, слияние слоя, страница
bash -n infra/dsh-laptop/setup.sh              # синтаксис установщика
```

Страница портала сервера, которая это описывает — [docs/portal/plugins.md](../../docs/portal/plugins.md),
«Полигон на ноутбуке»; книга — [docs/local-dsh-laptop.md](../../docs/local-dsh-laptop.md).

## Автозапуск и живой мост (14.12; обновлено 27.12)

После перезагрузки ноутбук поднимает полигон сам: в автозагрузке Windows лежит
`dsh-laptop-autostart.vbs` — с 27.12 только WSL keep-alive; обратный туннель 8410/8411
и `pwm serve-mcp` из него убраны (ведёт задача `dsh-laptop-bridge` → `tunnels-all.bat`),
Ollama стартует своим треем (переменная пользователя `OLLAMA_HOST=0.0.0.0:11434`,
правило брандмауэра только для 172.16.0.0/12). Внутри WSL службами systemd включены
`dsh-laptop-web`, `dsh-laptop-portal`, `dsh-laptop-tags-tunnel`
(`127.0.0.1:8098 → 172.20.0.9:8098`, сеть docker `proxy_net`).

27.12.2026: `C:\Users\vdove\Desktop\ioainet_io\tunnels-all.bat` — единая петля-комбайн
(цикл 15 с, лог `tunnels-all.log`) держит: offlinenet (`172.20.0.1:8410/8411` + `pwm` :8000),
ioainet (`ioainet-tunnel.bat`: 9443/8081/8443/13389/SOCKS 1080), ioainet Perplexity
(`tunnel-ioainet.bat` → `pplx-bridge.ps1`, обратный `172.21.0.1:8410` к серверу ioainet),
stratum RDP `127.0.0.1:13390` и stratum SOCKS `127.0.0.1:1081`. Задача `dsh-laptop-bridge` при
входе запускает `tunnels-all.bat`; дублирующая задача `ioainet-pplx-bridge` отключена 27.12
(бэкап XML `ioainet-pplx-bridge.backup.xml`). Перезагрузка после этой правки ещё не
проверялась; ручные петли до 27.12 уходят при выходе/перезагрузке.

Проверка после входа: `http://127.0.0.1:8790/health` → 200 и 6/6; `node infra/laptop-bridge/probe.mjs` → ok.
Секреты переносятся с сервера без печати значения: `tags-token` → `/root/dsh/secrets/tags-token`,
`plane.env` → `/root/dsh/secrets/plane.env` (600). Включение тегов — `allowWrite: true`
в слое профиля; `plane-mcp` — `disabled: false` (в шаблоне уже включён).
