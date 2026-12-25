# DSH Sessions Tree (companion VS Code extension)

Companion-расширение для `harcochen.dsh-vsc-integration` 0.12.0.
Добавляет в контейнер **DSH** боковой панели три представления.

## DSH Sessions (0.1.8)

Дерево строится по **двум** свежим источникам DSH (оба читают актуальный
`dsh.serverUrl` из `User/settings.json` и новый launch-токен):

1. RC `session/list` — все сохранённые сессии.
2. WebSocket `workspace/follow` → `baseline` — рабочие пространства с их
   `sessionIds` и `archivedSessionIds` (плюс `pinnedSessionIds`). Для WebSocket
   используется модуль `ws`, уже входящий в установленный HarcoChen 0.12.0.

Что показывается:

- **галочка снята (по умолчанию)** — только **активные** сессии из workspace
  registry: `sessionIds` минус `archivedSessionIds`; пустые (`blank`) и subagent
  скрыты; сессии вне workspace registry (старый «хвост» из 1178) не тянутся;
- **галочка стоит** — только **архивные** сессии из `archivedSessionIds` (также без
  blank/subagent);
- смешанного списка нет; в строке видно `активных N · архивных M` и режим;
- клик по сессии открывает её через `dsh.switchSession(sessionId)`; кнопка
  `$(archive)` в заголовке и `DSH Sessions: Only Archived` дублируют чекбокс;
- обновление раз в 60 с; при сбое `workspace/follow` показывается предупреждение
  и **прошлый снимок** (если он был), а не все сессии; при первом сбое группы не
  показываются, запрос повторяется до 6 раз с шагом 5 с.

На 22.12.2026 после DSH restart: `session/list` — 1198, workspace registry — 218
(199 workspace + 7 crypto + 12 ioainet), archived — 227 (в списке 215, без blank —
210), активных по registry после исключения blank — 17 (11 workspace + 3 crypto +
3 ioainet), вне registry — 965 (скрыты). Если DSH web показывает меньше строк, это
его локальная группировка/папки; дерево следует registry, а не числу видимых строк.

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
  HarcoChen (`dsh.managePlugins`); дерево read-only.

## Расширения VS Code

Дерево пользовательских (не встроенных) расширений code-server с NLS-разворотом
имён, «Что делает / Зачем / Как пользоваться / Версия», действиями «Открыть
карточку» и «Настройки». В конце — ссылка на `https://core.offlinenet.io/vscode.html`.
Список обновляется при изменении набора расширений.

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
