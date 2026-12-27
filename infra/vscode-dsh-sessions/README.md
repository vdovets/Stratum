# DSH Sessions Tree (companion VS Code extension)

Companion-расширение для `harcochen.dsh-vsc-integration` 0.12.0.
Добавляет в контейнер **DSH** боковой панели три представления.

## DSH Sessions (0.1.11)

Дерево строится по **двум** свежим источникам DSH (оба читают актуальный
`dsh.serverUrl` из `User/settings.json` и новый launch-токен):

1. RC `session/list` — все сохранённые сессии.
2. WebSocket `workspace/follow` → `baseline` — рабочие пространства с их
   `sessionIds` и `archivedSessionIds` (плюс `pinnedSessionIds`). Для WebSocket
   используется модуль `ws`, уже входящий в установленный HarcoChen 0.12.0.

Что показывается:

- **галочка снята (по умолчанию)** — все обычные активные сессии (не архивные),
  включая сессии вне workspace registry; `blank` и subagent скрыты;
- **галочка стоит** — все обычные архивные сессии (включая архивные вне registry);
  `blank` и subagent скрыты;
- визуальный архив ioainet (`/root/ioainet_io`) в VS Code скрыт: он остаётся только
  в DSH как напоминание; активные/архивные ioainet-сессии в дерево не тянутся;
- опция `stratum.dshSessions.showSubagents` (по умолчанию `false`): отдельная ветка
  «Субагентные сессии» только в архивном режиме (только архивные; активные субагенты
  не тянутся);
- смешанного списка нет; в строке видно `активных N · архивных M` и режим;
- клик по сессии открывает её через `dsh.switchSession(sessionId)`; кнопка
  `$(archive)` в заголовке и `DSH Sessions: Only Archived` дублируют чекбокс;
- обновление раз в 60 с; при сбое `workspace/follow` показывается предупреждение
  и **прошлый снимок** (если он был), а не все сессии; при первом сбое группы не
  показываются, запрос повторяется до 6 раз с шагом 5 с.

На 27.12.2026 после отвязки ioainet и параллельной уборки: `session/list` — 1193,
clean — 232, blank — 5, subagent — 956; нормальных активных — **29**, архивных — **200**
(ioainet-архив скрыт в VS Code); registry — 229 (workspace 219 + crypto 10 + ioainet
placeholder 0). Три оставшиеся ioainet-сессии переведены в архив; 11 старых удалены
параллельной уборкой. В DSH workspace `ioainet_io (архив · ioainet.io)` остаётся
визуальным напоминанием, но `/root/ioainet_io` пуст и не смонтирован.

Почему раньше было 1178 и 401: DSH перезапустился в 17:31 UTC, token-sync записал
новый токен в 17:32 UTC, но HarcoChen держал старый токен и получал
`Session/list 401`; companion тогда зависел от его команды архива и показывал все
1178. Теперь дерево читает `workspace/follow` само (свежим токеном), а для
HarcoChen добавлен патч авто-переподключения при смене `dsh.serverUrl`/
`dsh.serverToken` — после Reload Window новые рестарты DSH не должны оставлять 401.

## DSH Плагины

Дерево runtime-плагинов DSH из RC `pluginManager/listBundles` и
`pluginInventory/list`:

- группы «Установленные плагины» и «Встроенные компоненты»;
- раскрываются описание, пакет, версия, статус (вкл/выкл, установлен/встроен,
  optional/removable, ошибка/read-only причина);
- пункт «Управление плагинами» и кнопка `$(gear)` открывают штатную панель
  HarcoChen (`dsh.managePlugins`); в дереве у бандла есть кнопка `$(power)` для
  включения/выключения (`pluginManager/setBundleEnabled`), read-only и ошибочные
  бандлы не переключаются.

## Расширения VS Code

Дерево пользовательских (не встроенных) расширений code-server с NLS-разворотом
имён, «Что делает / Зачем / Как пользоваться / Версия», действиями «Открыть
карточку» и «Настройки». В конце — ссылка на `https://core.offlinenet.io/vscode.html`.
Список обновляется при изменении набора расширений.

## Вложения DSH как файлы

В workspace автоматически синхронизируется зеркало вложений DSH в папку
`.dsh-attachments` (systemd-таймер `dsh-attachments-sync.timer` на хосте,
`infra/dsh-attachments/`):

- `files/` — загруженные файлы с исходными именами: `files/<xx>/<hash>/<имя>`;
- `media/` — объекты вложений (картинки/PDF/…), расширение определяется по
  содержимому: `media/<xx>/<hash>.<ext>`;
- `.dsh-attachments/README.md` и `index.json` — описание и счётчики.

В DSH Sessions есть пункт **«Вложения DSH (файлы)»** и команда
`DSH: Открыть папку вложений` (`stratum.dshSessions.openAttachments`), которая
открывает README зеркала и показывает папку в Explorer. Копии доступны и в DSH
(`/workspace/.dsh-attachments`), и в code-server; исходный стор DSH не меняется.
Папка добавлена в `.gitignore`. Для отката: `infra/dsh-attachments/install.sh --rollback`.

## Требования

1. `harcochen.dsh-vsc-integration@0.12.0` (закреплён).
2. Пять локальных патчей HarcoChen (все с бэкапами и `--rollback`):
   - `scripts/patch-harcochen-health-timeout.mjs` — health-check 1.5 → 10 с;
   - `scripts/patch-harcochen-open-session.mjs` — `dsh.switchSession(sessionId)`
     и открытие сессии в боковом чате;
   - `scripts/patch-harcochen-image-attachment.mjs` — полный `ImageAttachmentRef`
     в `session/attachment` (иначе «Retry image»);
   - `scripts/patch-harcochen-token-refresh.mjs` — при смене `dsh.serverUrl`/
     `dsh.serverToken` автоматически перезапускать подключение Runtime (убирает
     401 после рестарта DSH без ручного Reload; текущий залипший 401 лечится одним
     Reload Window).
   - `scripts/patch-harcochen-dynamic-start.mjs` — не вызывать `runtime.start()`
     в `refreshDynamicPlugins`, когда Runtime уже running; иначе transient invalid JSON
     оставляет красный баннер в чате. Патч применяется после Reload Window.
3. `dsh.serverUrl` с launch-токеном (обновляет `scripts/vscode-dsh-token-sync.mjs`).

Патч `dsh.getArchivedSessionIds` больше не нужен и откатан: дерево берёт архив из
`workspace/follow` напрямую. Модуль `ws` не дублируется в VSIX: используется
`node_modules/ws` установленного HarcoChen (расширение и так требует его для чата).

## Сборка и установка

```bash
node scripts/install-vscode-dsh-sessions.mjs --apply
node scripts/install-vscode-dsh-sessions.mjs --check
```

Откат: `node scripts/install-vscode-dsh-sessions.mjs --rollback`.
Патчи HarcoChen откатываются своими `--rollback`; порядок полного отката: сначала
`image-attachment`, `token-refresh` и `dynamic-start`, затем `health-timeout`.

Токен DSH не печатается и не сохраняется расширением: он читается из настроек
`dsh.*` только в памяти extension host.

## Ограничения

- Панель HarcoChen — не копия DSH web; для точного вида открой DSH web. Встроить
  его в чат через iframe нельзя: DSH ставит cookie `SameSite=Strict`, cross-origin
  iframe в VS Code не получит сессию без изменения DSH.
- Reasoning в Chat HarcoChen — сворачиваемый блок `Reasoning · complete`; клик
  раскрывает мысли.
- Сессии вне workspace registry скрыты намеренно, чтобы не тянуть старый хвост;
  для них нет пункта «Разгруппировано». При необходимости источник легко вернуть,
  но по умолчанию дерево показывает только registry-сессии.
- Дерево плагинов read-only; изменение состояния — через штатную панель HarcoChen.
