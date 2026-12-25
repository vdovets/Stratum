# VS Code в Stratum

`code.offlinenet.io` — VS Code (code-server 4.146.0 / VS Code 1.146.0) в одном контуре
с DSH. Это рабочее место разработчика: код, терминал, DSH-чат, сессии, плагины,
расширения и вложения в одном окне. Файлы `/workspace` общие с DSH, поэтому правки
видны с обеих сторон сразу.

> Проверено 2026-12-22 20:52 МСК: после Reload 401 ушёл; выявлена отдельная transient-ошибка `invalid JSON` после ответа — `refreshDynamicPlugins` повторно звал `runtime.start()`; патч `dynamic-start` применяется после Reload.
> Companion 0.1.8 и все патчи на месте; финальная UI-проверка — после Reload Window.

## Быстрый старт

1. Открыть `https://code.offlinenet.io/?folder=/workspace`.
2. Слева — Explorer; справа в контейнере **DSH** — Chat, Conversation Outline,
   **DSH Sessions**, **DSH Плагины**, **Расширения VS Code**.
3. Сессию выбрать в DSH Sessions; она откроется в боковом Chat DSH.
4. В DSH Sessions галочка **«Только архивные сессии»**:
   стоит — только архивные; снята — только активные. Смешанного списка нет.
5. В Chat блок `Reasoning · complete` кликабелен: клик раскрывает мысли и глубину
   рассуждения. После завершения потока блок свёрнут.
6. После рестарта DSH один раз сделать **Reload Window** в VS Code: токен
   подхватится, чат HarcoChen переподключится. Дерево сессий читает свежий
   `settings.json` само.

## Что уже внедрено

| Компонент | Версия | Что делает |
|---|---|---|
| code-server | 4.146.0 (VS Code 1.146.0) | браузерная VS Code; общий `/workspace` |
| HarcoChen `dsh-vsc-integration` | 0.12.0, pinned | DSH-чат в сайдбаре: рассуждения, tool-вызовы, картинки, сессии, плагины |
| `stratum.dsh-sessions` | 0.1.8 | три дерева: сессии (active/archive), плагины DSH, расширения VS Code |
| Token-sync | таймер 60 с | пишет свежий launch-токен DSH в `User/settings.json` (mode 600) |
| Todo Tree | 0.0.215 | TODO/FIXME; путь к ripgrep исправлен, ошибка ушла |
| Встроенный Simple Browser | — | открыть URL внутри VS Code (для DSH web не подходит, см. ограничения) |

Токен DSH — только в настройках code-server (mode 600); в портале и документации его нет.

## Где смотреть мысли и ход работы

- **В Chat DSH**: блок `Reasoning · complete` — клик раскрывает/сворачивает; история
  приходит свёрнутой. Это тот же поток, что в DSH web, но в рендерере HarcoChen.
- **Tool-вызовы**: карточки `Tool <имя>` с временем выполнения; todo/goal/subagents/
  schedule/permissions видны в нижних чипах.
- **В DSH web**: `https://agents.offlinenet.io` — точный «родной» вид (компактные ходы,
  карточки, раскрытие). Нужен, когда важна миллиметр-в-миллиметр вёрстка.
- **В VS Code внутри Chat**: полностью заменить рендерер HarcoChen на DSH web нельзя
  настройкой; это отдельный порт/встраивание. iframe с DSH web не работает:
  DSH ставит cookie `SameSite=Strict`, и cross-origin iframe в VS Code не получит
  сессию без изменения DSH. Практичный путь — DSH-чат HarcoChen (что уже есть) или
  DSH web в соседнем окне/браузере.

## Сессии и архив

Дерево читает два свежих источника DSH: RC `session/list` и WebSocket `workspace/follow`
(первый кадр `baseline` — рабочие пространства с `sessionIds` и `archivedSessionIds`).
Токен берётся из свежего `User/settings.json`; при смене `dsh.serverUrl`/`dsh.serverToken`
патч HarcoChen сам перезапускает подключение Runtime, поэтому 401 после рестарта DSH
не должен оставаться до ручного Reload. Для WS используется `ws` из HarcoChen 0.12.0.

Галочка **exclusive**:

| Галочка | Показывается |
|---|---|
| снята | только активные сессии из workspace registry (`sessionIds` минус архив; blank/subagent скрыты) |
| стоит | только архивные (`archivedSessionIds`; blank/subagent скрыты) |

Сессии вне workspace registry не тянутся: на 22.12.2026 `session/list` — 1198,
registry — 218 (199 workspace + 7 crypto + 12 ioainet), archived — 227 (в списке 215,
без blank — 210), активных после исключения blank — **17** (11 + 3 + 3), вне registry —
965 скрыты. Если DSH web показывает 6 строк, это его локальная группировка/папки
(«Регламентные…», «Отложенные…»), а не число активных в реестре; дерево идёт по
реестру и не тащит старый хвост.

В строке видно `показаны только активные/архивные · активных N · архивных M`.
Кнопка `$(archive)` в заголовке, `DSH Sessions: Only Archived` и клик по подписи
дублируют чекбокс. При сбое `workspace/follow` показывается предупреждение и прошлый
снимок (если он был); при первом сбое группы не показываются, запрос повторяется до
6 раз с шагом 5 с. **Все сессии при сбое больше не подставляются.**

Почему был 401 и 1178: DSH перезапустился 22.12 в 17:31 UTC, token-sync записал
новый токен в 17:32 UTC, но HarcoChen держал старый токен (401 на `session/list`).
Companion тогда зависел от команды архива HarcoChen и, потеряв её, показывал все
1178. Теперь архив читается напрямую из `workspace/follow`, а HarcoChen лечится
одним Reload Window для текущего залипшего соединения и автоматически — для
следующих смен токена.

## Плагины DSH

Вид **DSH Плагины** читает `pluginManager/listBundles` и `pluginInventory/list`:

- группы «Установленные плагины» и «Встроенные компоненты»;
- у плагина раскрываются описание, пакет, версия, статус
  (включён/выключен, установлен/встроен, optional/removable, ошибка/read-only);
- пример на 22.12.2026: 51 бандл, 247 записей загрузчика, 9 пресетов агента;
- сам вид read-only; кнопка `$(gear)` и пункт «Управление плагинами» открывают
  штатную панель HarcoChen (`DSH: Manage Runtime Plugins`).

## Расширения VS Code

Вид **Расширения VS Code** показывает все пользовательские (не встроенные) расширения.
У каждого раскрываются «Что делает», «Зачем», «Как пользоваться», версия и действия
«Открыть карточку» / «Настройки». В конце списка — ссылка на эту страницу портала.
Все 14 расширений закреплены (`pinned`), `extensions.autoUpdate` не задан, поэтому
автообновление их не меняет.

| Расширение | Зачем | Как пользоваться |
|---|---|---|
| DSH (`harcochen.dsh-vsc-integration` 0.12.0) | DSH-чат в VS Code | панель DSH; сессии — в DSH Sessions |
| DSH Sessions Tree (`stratum.dsh-sessions` 0.1.8) | дерево сессий/плагинов/расширений | галочка архива; клик по сессии |
| GitHub Pull Requests | PR и issues GitHub | панель GitHub после входа |
| Git Graph | граф веток и коммитов | Command Palette → Git Graph |
| Error Lens | ошибки прямо в строках | открыть файл с проблемой |
| YAML | валидация и схемы YAML | открыть `.yml`/`.yaml` |
| Even Better TOML | поддержка TOML | открыть `.toml` |
| Todo Tree | список TODO/FIXME | панель Todo Tree |
| REST Client | HTTP-запросы из `.http` | написать запрос → Send Request |
| Project Manager | быстрые проекты | Project Manager: Save/List Projects |
| Path Intellisense | автодополнение путей | печатать путь в кавычках |
| Bookmarks | закладки в коде | Bookmarks: Toggle Bookmark |
| Markdown Preview Mermaid | Mermaid в Markdown | preview с блоком `mermaid` |
| Markdown Preview Enhanced | улучшенный Markdown preview | MPE: Open Preview |

GitLens, Kilo Code и Continue сознательно не ставились: первые требуют отдельного
решения по лицензии/аккаунту, вторые — внешнего ключа и аудита. GitHub Repositories
(`GitHub.remotehub`) в Open VSX нет; PR-расширение установлено.

## Картинки, вложения и файлы

**Почему были «Retry image».** HarcoChen 0.12.0 звал `session/attachment` со старым
контрактом `{ sessionId, attachmentId }`, а DSH 0.2.2-rc.5 ждёт
`{ sessionId, attachment: ImageAttachmentRef }`. Старая форма даёт
`gateway/input-invalid`, новая — `ok:true` с base64. Патч
`scripts/patch-harcochen-image-attachment.mjs` исправляет оба места; после Reload
картинки из DSH web должны открываться в Chat.

**Тест вложений 22.12.2026.** В запущенной workspace-сессии загружен тестовый PNG
через `/api/session/uploadFileBinary?...&mediaType=image/png`; DSH нормализовал его
в `image/webp` 1×1 (44 байта), затем `session/attachment` с полным
`ImageAttachmentRef` прочитал те же 44 байта; id совпал. Это проверяет цепочку
«загрузка в DSH → чтение в VS Code»; картинки из VS Code уходят в DSH inline в
`session/prompt` (контракт `type:image, mediaType, data`), без отдельного upload.

**Файлы.** `/workspace` — общий rw-том для DSH и code-server, правки идут в обе
стороны. В code-server намеренно скрыты `secrets/`, `backups/`, `.cache/`, `.tmp/`,
`var/`, `tmp/`, `inbox/backups/`, `ops/` (read-only пустые заглушки). `/root/ioainet_io`
живёт только в слое DSH и в `/workspace` не виден.

**Вложения DSH** лежат в `/root/.dsh/attachments` внутри контейнера DSH. В `/workspace`
они автоматически не копируются и в code-server не монтируются: это отдельное
приватное хранилище. В чате они читаются через RPC; файловой синхронизации
«вложения как файлы» нет. Если она нужна — отдельный экспорт/read-only выдача с
явным согласием, потому что это откроет скриншоты в браузерной VS Code.

## Настройки

| Ключ | Значение | Зачем |
|---|---|---|
| `dsh.connectionMode` | `attach-only` | HarcoChen подключается к DSH, не запускает свой runtime |
| `dsh.autoStart` | `true` | поднять runtime, если его нет |
| `dsh.serverUrl` | launch-ссылка DSH | обновляет token-sync; токен не в портале |
| `dsh.autoOpenReasoning` | `true` | раскрывать reasoning во время потока, сворачивать после |
| `dsh.completionNotification` | `true` | уведомление о завершении, если VS Code не в фокусе |
| `dsh.inlineCompletion.automatic` | `false` | отключить автоматические inline-подсказки |
| `dsh.autonomousDebugging` | `false` | агент не управляет дебаггером VS Code |
| `dsh.jev.enabled` | `false` | Jev-петля выключена |
| `chat.disableAIFeatures` | `true` | встроенный ИИ VS Code/Copilot отключён |
| `todo-tree.ripgrep.ripgrep` | путь к ripgrep | Todo Tree не ругается |
| `extensions.autoUpdate` | не задан | все расширения `pinned` |

Осознанно **не включаем**: Copilot/встроенный AI VS Code, автономный debugging,
Jev-петлю и быстрый inline-completion. DeepSeek-ключ и тарифы модели в code-server
не прописаны автоматически: ключ — через статус-бар **DeepSeek: Set Key** (секрет
вводит владелец), ставки — командой **DSH: Configure Model Cost Rates**; без ставок
стоимость не выдумывается.

## Как видеть механику

| Что | Где |
|---|---|
| Ход сессии, рассуждения, инструменты | Chat DSH в VS Code; reasoning-фолд кликабелен |
| Трасса запросов | Command Palette → **DSH: Open Session Trace** |
| Лог расширения | Output → **DeepSeek Harness** |
| Список сессий | **DSH: Open Session Center**; дерево **DSH Sessions** |
| Точный вид DSH | `https://agents.offlinenet.io` (веб) |
| Браузер в DSH | панель Browser в DSH web/UI |
| Git | Git Graph; GitHub Pull Requests |
| Ошибки/линтер | Error Lens, Todo Tree |
| HTTP API | REST Client (`.http`) |
| Конфиг code-server | `~/.local/share/code-server/User/settings.json` (path на стороне code-server) |

## Доработки и откат

Локальные патчи HarcoChen 0.12.0 (все через скрипты, с бэкапами):

| Скрипт | Что меняет | Откат |
|---|---|---|
| `scripts/patch-harcochen-health-timeout.mjs` | health-check 1.5 → 10 с | `--rollback` |
| `scripts/patch-harcochen-open-session.mjs` | `dsh.switchSession(sessionId)` + reveal | `--rollback` |
| `scripts/patch-harcochen-image-attachment.mjs` | полный `ImageAttachmentRef` в `session/attachment` | `--rollback` |
| `scripts/patch-harcochen-token-refresh.mjs` | при смене `dsh.serverUrl`/`serverToken` — автоматический restart подключения Runtime | `--rollback` |
| `scripts/patch-harcochen-dynamic-start.mjs` | `refreshDynamicPlugins` не повторяет `runtime.start()`, если Runtime уже running (убирает transient invalid JSON / красный баннер после ответа) | `--rollback` |

Проверки: `node scripts/patch-harcochen-*.mjs --check`,
`node scripts/install-vscode-dsh-sessions.mjs --check`,
`node scripts/vscode-dsh-token-sync.mjs --check`.

Порядок полного отката: сначала `image-attachment`, `token-refresh` и `dynamic-start`, затем
`health-timeout`; установка/снятие companion — `scripts/install-vscode-dsh-sessions.mjs`
(`--apply` / `--rollback`).

Патч `dsh.getArchivedSessionIds` больше не нужен и откатан; архив и активные идут из
`workspace/follow`.

Контекст и история: `infra/vscode-dsh-sessions/README.md`,
`infra/code/docker-compose.yml`, `scripts/vscode-dsh-token-sync.mjs`,
`docs/history/2026-12-22-vscode-link-workspace.md`.

## Ограничения и честные границы

- Панель HarcoChen — не копия DSH web; 1:1 рендер требует порта/встраивания, а не
  настройки. DSH web внутри VS Code через iframe не работает из-за `SameSite=Strict`.
- Вложения DSH доступны в чате, но не как файлы в Explorer и не синхронизируются
  автоматически в `/workspace`.
- `/root/ioainet_io` не общий; `secrets/`, `backups/` и т.п. в code-server скрыты
  намеренно.
- Включение/выключение плагинов и установка расширений — только через штатные
  панели; боковые деревья показывают состояние, но не меняют его.
- Дерево сессий зависит от `workspace/follow` по WebSocket и модуля `ws` из
  HarcoChen 0.12.0; при сбое baseline показывает предупреждение/прошлый снимок, а не
  все 1178 сессий. Сессии вне workspace registry скрыты (пункта «Разгруппировано»
  нет). Текущий залипший 401 HarcoChen лечится одним Reload Window; следующие смены
  токена обрабатывает патч `patch-harcochen-token-refresh.mjs`.
- В логах HarcoChen остаётся отдельный долг: `schedule/list`/`schedule/catalog`
  возвращают `invalid value` — DSH 0.2.2 отдаёт новый формат расписаний
  (`{items, shown, total, limit, offset}`, `kind:"rrule"`), а HarcoChen 0.12.0 ждёт
  старый массив видов `after/at/every/daily/weekly`. На чат это не влияет; фикс —
  отдельным патчем/портом.
- UI-проверка фильтра/картинок/деревьев после Reload Window — за владельцем; если
  что-то не так, смотреть Output **DeepSeek Harness** и `DSH Sessions: Refresh`.
