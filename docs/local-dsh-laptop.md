# Локальный DSH на ноутбуке: полигон и шаблон второго контура

Ноутбук T490 (i5-8265U, 24 ГБ, Windows 11, Ollama с 4B и `bge-m3`) получает свой DSH —
не второй источник истины, а **полигон**: место, где новая правка плагина или профиля
проверяется до сервера, и **шаблон**: то же самое ставится на узел `21258` одной строкой.

Роль ноутбука зафиксирована в [0018](decisions/0018-second-node-role.md):
клерк и измерительная станция; прод и его секреты сюда не переезжают.

## Что сделано

| Что | Где | Проверено |
|---|---|---|
| Профиль `laptop` из штатного шаблона `web` | `~/.dsh/profiles/laptop` | `--from-default-profile web` отрабатывает, `--dump-config` собирается |
| Семь плагинов ссылками | `link:` на `infra/dsh-control`, `dsh-tags`, `dsh-push`, `dsh-pwa`, `dsh-reconnect`, `dsh-stratum-mcp`, `dsh-plane-mcp` | `dump-config` — 7 строк; веб отдаёт `/manifest.webmanifest`, `/sw.js`, `/favicon.svg` |
| Слой полигона | `infra/dsh-laptop/cordis.patch.yml` → профиль | аудит пишется в `~/dsh/audit`, `plugin-ready 0.7.1` |
| Короткие правила | `infra/dsh-laptop/AGENTS.laptop.md` → `~/dsh/workspace/AGENTS.md` | 66 строк вместо 451 в корневом |
| Локальный портал | `/health` + страница на `127.0.0.1:8790` | 200 на `/`, JSON `{ok:false,…}` с двумя красными (Ollama нет в песочнице) |
| Проверки | `infra/dsh-laptop/check.mjs` | 6 проверок, `--run-preflight`, 25 тестов |

Механика и грабли — [infra/dsh-laptop/docs/DETAIL.md](../infra/dsh-laptop/docs/DETAIL.md);
установка — [infra/dsh-laptop/README.md](../infra/dsh-laptop/README.md).

## Как поднять (на самом ноутбуке)

1. PowerShell: `wsl --install -d Ubuntu`, перезагрузка.
2. В Ubuntu: Node.js 22+, git, `npm i -g @deepseek-ai/dsh@0.2.2-rc.5`.
3. Клон репозитория (например, `~/dsh/repo`), затем одна строка:

```bash
bash infra/dsh-laptop/setup.sh --verify
```

4. Ollama на Windows: `OLLAMA_HOST=0.0.0.0` (переменная среды + перезапуск), модели
   `bge-m3` и 4B.
5. `cd ~/dsh/workspace && dsh --profile laptop` — веб на `http://127.0.0.1:3080`
   (AGENTS.md читается из каталога запуска, поэтому именно workspace, а не клон);
   `bash infra/dsh-laptop/portal/start.sh` — портал на `http://127.0.0.1:8790/`.

## Проверки полигона

| Проверка | Команда / адрес | Ожидаемо |
|---|---|---|
| `/health` | `curl -s http://127.0.0.1:8790/health` | `{"ok":true,…}` и 200; пока Ollama не слышит — 503 и честная причина |
| Теги | кнопка 🏷 в шапке сессии | окно открывается; без моста — ошибка связи (502), запись выключена |
| Подтверждения | попросить агента прочитать профиль DSH | карточка «protected read» + строка в `~/dsh/audit/` |
| Preflight | `node infra/dsh-laptop/check.mjs --run-preflight` | «без нарушений» в `~/dsh/preflight.log` |
| Профиль | `dsh --profile laptop --dump-config \| grep -cE '^- id: (stratum-\|plane-mcp)'` | 7 |

## Что здесь проверить нельзя (и почему)

В песочнице сервера прогнаны профиль, установка, загрузка веба, маршруты PWA/push,
аудит и портал. `preflight` там был красным до коммита (грязное дерево) и зелёным после —
на ноутбуке его надо прогнать своим `--run-preflight`. **Не** проверены: Ollama на Windows
(её нет в контейнере), вход в локальный веб по launch-токену, реальное окно тегов и
карточка подтверждения — это делает владелец на T490 в один прогон по списку выше.

## Границы

- Прод, `ufw`, DNS и серверные секреты не трогаются: полигон живёт на loopback,
  а профиль `web` сервера не менялся.
- Мост `tgbridge` один — на сервере; на ноутбуке окно тегов без туннеля показывает ошибку
  связи и писать не может, push никуда не доставляется, подтверждения отвечаются в вебе.
- MCP-строки без токенов: `stratum-mcp` ждёт `STRATUM_MCP_TOKEN`, `plane-mcp` выключен
  до PAT и `uvx`.

## Откат

`dsh plugin --profile laptop remove <пакет>` по одному, или `rm -rf ~/.dsh/profiles/laptop`
— профиль исчезает, сервер не затронут. `~/dsh` (workspace, аудит, логи) удаляется отдельно.

## Открытые долги

- Первый живой прогон на T490 — за владельцем ([backlog](backlog.md), P2).
- Запись тегов с ноутбука — только после туннеля до моста (P3).
- `plane-mcp` — после PAT и `uvx` (P3).
