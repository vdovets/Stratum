# VS Code в Stratum

`code.offlinenet.io` — VS Code (code-server 4.146.0 / VS Code 1.146.0) в одном контуре
с DSH. Это рабочее место разработчика: код, терминал, DSH-чат, сессии, плагины,
расширения и вложения в одном окне. Файлы `/workspace` общие с DSH, поэтому правки
видны с обеих сторон сразу.

> Проверено 2026-12-27: ioainet отвязан от stratum (live-mount снят, ioainet-юниты удалены); в DSH registry остались `workspace`, `Crypto project` (на паузе) и визуальный `ioainet_io (архив · ioainet.io)` (14 архивных сессий, каталог пуст и не смонтирован, только в DSH).
> Companion 0.1.12: все обычные активные/архивные сессии; сессии вне реестра — в группе «Разгруппировано» (не по cwd), ioainet-архив скрыт в VS Code; вложения зеркалируются в `.dsh-attachments`, бандлы переключаются из дерева. GitLens/Kilo/Continue установлены (pinned).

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
| `stratum.dsh-sessions` | 0.1.12 | три дерева: сессии (active/archive), плагины DSH, расширения VS Code; зеркало вложений, переключение бандлов |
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
| снята | все обычные активные сессии (включая вне registry; blank/subagent и ioainet-архив скрыты) |
| стоит | все обычные архивные сессии (включая вне registry; blank/subagent и ioainet-архив скрыты) |

На 27.12.2026 после отвязки ioainet и восстановления её сессий: `session/list` — `1206`,
clean — `243`, blank — `5`, subagent — `958`; обычных активных в дереве — **29**,
архивных — **200**; registry — `243` (workspace 219 + crypto 10 + ioainet 14).
14 ioainet-сессий восстановлены из бэкапа уборки (11 удалённых + 3 остававшихся) и
привязаны к архиву; в VS Code они скрыты. В DSH `ioainet_io (архив · ioainet.io)` —
визуальное напоминание без доступа к данным (каталог пуст); для показа 14 сессий под
плашкой нужен один рестарт DSH (registry уже обновлён). Опция `stratum.dshSessions.showSubagents` (по
умолчанию `false`) добавляет отдельную ветку «Субагентные сессии» только в архивном
режиме; активные субагенты не тянутся.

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
- у бандла есть кнопка `$(power)`: включает/выключает через
  `pluginManager/setBundleEnabled`; read-only и ошибочные бандлы не переключаются,
  после изменения дерево обновляется; кнопка `$(gear)` и пункт «Управление плагинами»
  по-прежнему открывают штатную панель HarcoChen (`DSH: Manage Runtime Plugins`).

## Расширения VS Code

Вид **Расширения VS Code** показывает все пользовательские (не встроенные) расширения.
У каждого раскрываются «Что делает», «Зачем», «Как пользоваться», версия и действия
«Открыть карточку» / «Настройки». В конце списка — ссылка на эту страницу портала.
Все 17 пользовательских расширений установлены закреплёнными версиями (`pinned`); `extensions.autoUpdate` не задан.

| Расширение | Зачем | Как пользоваться |
|---|---|---|
| DSH (`harcochen.dsh-vsc-integration` 0.12.0) | DSH-чат в VS Code | панель DSH; сессии — в DSH Sessions |
| DSH Sessions Tree (`stratum.dsh-sessions` 0.1.12) | дерево сессий/плагинов/расширений, вложения | галочка архива; клик по сессии; «Вложения DSH»; кнопка питания у бандла |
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

Дополнительно установлены (27.12.2026, pinned): **GitLens** `eamodio.gitlens@2026.12.240408`,
**Kilo Code** `kilocode.kilo-code@7.11.3`, **Continue** `continue.continue@2.1.0`.
Ключи/провайдеры в их настройках не задавались; секреты в git не хранятся. GitHub
Repositories (`GitHub.remotehub`) в Open VSX нет; PR-расширение установлено.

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
на stratum отвязан 27.12.2026: live-mount снят, ioainet-юниты удалены; в DSH остался
визуальный placeholder `ioainet_io (архив · ioainet.io)` с пустым каталогом и 14
архивными сессиями; в VS Code он скрыт. В registry — `/workspace`, `/workspace/projects/crypto`
(Crypto на паузе) и этот placeholder. 14 ioainet-сессий восстановлены из бэкапа уборки
(11 удалённых + 3 остававшихся) и привязаны к архиву; после рестарта DSH видны под плашкой.

**Вложения DSH** лежат в `/root/.dsh/attachments` внутри DSH и теперь автоматически
зеркалируются в `/workspace/.dsh-attachments` (виден в DSH и code-server). Таймер
`dsh-attachments-sync.timer` на хосте обновляет зеркало каждые 30 с:

- `files/<xx>/<hash>/<имя>` — 72 загруженных файла с исходными именами;
- `media/<xx>/<hash>.<ext>` — 1010 объектов, расширение по magic (png/jpg/webp/pdf/zip/txt/json/bin…);
- `README.md` и `index.json` — описание и счётчики; права 644/755.

В дереве DSH Sessions есть пункт **«Вложения DSH (файлы)»** и команда
`stratum.dshSessions.openAttachments`; папка добавлена в `.gitignore`. Это копии:
исходный стор DSH не меняется. Откат — `infra/dsh-attachments/install.sh --rollback`.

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
`docs/history/2026-12-22-vscode-link-workspace.md`, `docs/history/2026-12-27-ioainet-detach-vscode.md`, `infra/dsh-attachments/`.

## Ограничения и честные границы

- Панель HarcoChen — не копия DSH web; 1:1 рендер требует порта/встраивания, а не
  настройки. DSH web внутри VS Code через iframe не работает из-за `SameSite=Strict`.
- Вложения DSH теперь зеркалируются в `.dsh-attachments` (копии, не ссылки);
  это открывает скриншоты/файлы в браузерной VS Code. `secrets/`, `backups/` и т.п.
  в code-server по-прежнему скрыты намеренно.
- `/root/ioainet_io` на stratum отвязан, live-bind снят; в DSH остался визуальный
  placeholder `ioainet_io (архив · ioainet.io)` с пустым каталогом и 14 архивными сессиями.
  В Portainer stack `dsh` (id 4) всё ещё есть bind на пустой `/srv/ioainet_volume` — убрать
  при следующем безопасном рестарте DSH. 14 ioainet-сессий восстановлены из бэкапа уборки
  и привязаны к архиву; в VS Code скрыты; после рестарта DSH видны под плашкой.
- Бандлы DSH включаются/выключаются из дерева; установка/удаление бандлов — через
  штатную панель. Расширения VS Code ставятся через code-server/Open VSX; ключи
  GitLens/Kilo/Continue в настройках не заданы.
- Дерево сессий зависит от `workspace/follow` по WebSocket и модуля `ws` из
  HarcoChen 0.12.0; при сбое baseline показывает предупреждение/прошлый снимок, а не
  все сессии. Показываются все обычные активные/архивные сессии; blank/subagent и
  ioainet-архив скрыты. Субагенты — только опциональной веткой в архиве. Текущий
  залипший 401 HarcoChen лечится одним Reload Window; следующие смены токена
  обрабатывает патч `patch-harcochen-token-refresh.mjs`.
- В логах HarcoChen остаётся отдельный долг: `schedule/list`/`schedule/catalog`
  возвращают `invalid value` — DSH 0.2.2 отдаёт новый формат расписаний
  (`{items, shown, total, limit, offset}`, `kind:"rrule"`), а HarcoChen 0.12.0 ждёт
  старый массив видов `after/at/every/daily/weekly`. На чат это не влияет; фикс —
  отдельным патчем/портом.
- UI-проверка фильтра/картинок/деревьев/кнопки питания после Reload Window — за владельцем; если
  что-то не так, смотреть Output **DeepSeek Harness** и `DSH Sessions: Refresh`.
