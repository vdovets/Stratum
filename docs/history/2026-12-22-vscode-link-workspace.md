# VS Code ↔ DSH: рабочая папка, HarcoChen, синхронизация токена (2026-12-22)

## Что сделано

- Стек `code` (Portainer, id 3) обновлён: в контейнер `code` примонтирован
  `/srv/stratum/volume` как `/workspace` (тот же путь, что в `dsh`), чтобы
  code-server и DSH работали с одной папкой. Исходник compose —
  `infra/code/docker-compose.yml`; бэкап и rollback —
  `inbox/backups/20261222T065419Z-vscode-link/`.
- Чувствительные каталоги скрыты в `code` overmount-ами пустого root-only
  `/opt/stacks/code/hidden` (ro): `secrets`, `backups`, `.cache`, `.tmp`, `var`,
  `tmp`, `inbox/backups`, `ops`.
- Для uid 1000 (`coder` в контейнере `code`) выставлены ACL только на рабочие
  каталоги/файлы (docs, scripts, infra, projects, inbox без backups, journal,
  test, .agents, .github, archive, .worktrees, .git, корневые файлы), плюс
  default ACL для новых файлов. Снимок старых ACL и откат:
  `inbox/backups/20261222T065419Z-vscode-link/acl-before.txt` и
  `rollback-workspace-acl.sh`.
- Установлено расширение HarcoChen `harcochen.dsh-vsc-integration@0.12.0`
  (Open VSX, MIT, статический аудит проведён; pin версии).
- Пользовательские настройки code-server:
  `/opt/stacks/code/data/User/settings.json` (uid 1000:1000, 600) —
  `attach-only`, `serverUrl=https://agents.offlinenet.io`, `serverToken`
  синхронизируется скриптом, `jev.enabled=false`, `installWhenMissing=false`,
  `autonomousDebugging=false`.
- Токен синхронизируется автоматически: `scripts/vscode-dsh-token-sync.mjs`
  (источник — последний launch-токен из логов `dsh` через Portainer API; запись
  в settings code-server по ssh, токен передаётся только через stdin) и
  systemd-таймер `vscode-dsh-token-sync.timer` (каждые 60 с; установка —
  `scripts/install-vscode-token-sync.sh`).

## Проверка

- `docker inspect code`: `/srv/stratum/volume -> /workspace rw=true`, скрытые
  каталоги `rw=false`.
- От uid 1000 в `code`: запись в `/workspace/docs` работает; `secrets`, `ops`,
  `inbox/backups` недоступны.
- `code-server` отвечает `302` на `https://code.offlinenet.io/`.
- Расширение установлено: `harcochen.dsh-vsc-integration@0.12.0`.
- Из контейнера `code` обмен launch-токена на cookie DSH: HTTP `303`,
  `dsh-auth-*` cookie получена.
- `node scripts/vscode-dsh-token-sync.mjs --check` → `status: ok`;
  таймер `active/enabled`, сервис отработал `status: ok`.

## Откат

1. Таймер токена: на хосте `sudo bash scripts/install-vscode-token-sync.sh --rollback`.
2. Compose `code` и данные code-server:
   `sudo bash inbox/backups/20261222T065419Z-vscode-link/rollback.sh`
   (вернёт compose `code`, данные code-server и конфиг профиля DSH; профиль DSH
   вступит после рестарта DSH).
3. ACL: на хосте `sudo bash inbox/backups/20261222T065419Z-vscode-link/rollback-workspace-acl.sh`.
4. Расширение: удалить `harcochen.dsh-vsc-integration` из code-server при
   необходимости; настройки вернуть из бэкапа/вручную.
5. Живой тест панели DSH в VS Code и включение `ui-sidebar-browser` в DSH
   требуют рестарта DSH (отдельная сессия/Portainer; активная сессия его не
   делает).

## Примечание

`ioainet_io` остаётся отдельным проектом в overlay-слое контейнера `dsh`
(`/root/ioainet_io`); для доступа из `code` его нужно вынести на хост-том и
смонтировать в оба контейнера одинаковым путём. Память проектов не смешивается.

## Обновление после теста панели (2026-12-22, 11:0x MSK)

- Проблема: HarcoChen 0.12.0 показывал `Timed out waiting for dsh web` и `Remote RPC ... requires authentication (HTTP 401)`, хотя обмен токена из контейнера `code` вручную даёт `303` + `dsh-auth-*` и `/api/session/list` — `200`.
- Действия: `dsh.serverToken` удалён из `User/settings.json` (machine scope мог мешать/перекрывать); токен оставлен только в `dsh.serverUrl` как `https://agents.offlinenet.io/?token=…`. [vscode-dsh-token-sync.mjs](/workspace/scripts/vscode-dsh-token-sync.mjs) больше не пишет `dsh.serverToken` и при `--apply` удаляет его; `--apply` → `updated`, `--check` → `ok`.
- Временное диагностическое расширение `stratum-debug.dsh-probe@0.0.1` (VSIX `/workspace/test/dsh-probe-0.0.1.vsix`) при загрузке расширений code-server пишет `/home/coder/.local/share/code-server/dsh-probe.json`: результат обмена токена и RPC из extension host. После разбора удалить.
- Установлены с пинами: `GitHub.vscode-pull-request-github@0.174.0`, `mhutchie.git-graph@1.30.0`, `usernamehw.errorlens@3.30.0`, `redhat.vscode-yaml@2.1.2026121808`, `tamasfe.even-better-toml@0.21.2`, `Gruntfuggly.todo-tree@0.0.215`, `humao.rest-client@0.25.0`, `alefragnani.project-manager@13.2.0`, `christian-kohler.path-intellisense@2.8.0`, `alefragnani.bookmarks@14.2.0`, `bierner.markdown-mermaid@1.32.1`, `shd101wyy.markdown-preview-enhanced@0.8.44`. `GitHub Repositories` (`GitHub.remotehub`) в Open VSX отсутствует — установлен официальный GitHub Pull Requests; при необходимости VSIX вручную.
- Kilo Code и Continue отложены до аудита и ключа DeepSeek этого сервера; GitLens — до отдельной проверки.
- Профиль DSH: [enable-ui-sidebar-browser.mjs](/workspace/scripts/enable-ui-sidebar-browser.mjs) добавлена запись `- id: ui-sidebar-browser / disabled: false`; бэкап `cordis.patch.yml.before-ui-sidebar-browser` в `inbox/backups/20261222T065419Z-vscode-link/`; откат `--rollback`. Рестарт DSH — через Portainer/оператора, активная сессия его не делает.
- Перенос `ioainet_io` на сервер 212.108.82.12 записан в `inbox/duty/ledger.md` как P2-долг.

## Причина таймаута HarcoChen найдена (2026-12-22, ~11:20 MSK)

- Проба из extension host показала: обмен launch-токена `303` + cookie OK; `session/list` с `_request` отвечает `200`, но **за ~2.1–2.5 с** (несколько замеров из `code`: 2112, 2432, 2064, 2561 мс).
- Встроенный health-check HarcoChen 0.12.0 ждёт `session/list` всего **1.5 с** (`dist/dshRuntime.js`, три `setTimeout(..., 1_500)`), поэтому всегда получает abort и пишет `Timed out waiting for dsh web`; проблема не в токене и не в сети.
- Обход: [patch-harcochen-health-timeout.mjs](/workspace/scripts/patch-harcochen-health-timeout.mjs) поднимает три таймаута до 10 с; `--check` → `patched:3, original:0, backupExists:true`; бэкап `/opt/stacks/code/data/backups/harcochen-0.12.0-dshRuntime.js.orig`; откат `--rollback`. Расширение `pinned=true`, обновление затрёт патч — переприменить.
- `ui-sidebar-browser` после рестарта DSH работает: в DSH открывается вкладка Browser и в ней `https://code.offlinenet.io/?folder=/workspace` (видно на скриншоте владельца).
- Todo Tree: ошибка `vscode-ripgrep` исправлена настройкой `todo-tree.ripgrep` → встроенный `/usr/lib/code-server/lib/vscode/node_modules/@vscode/ripgrep-universal/bin/linux-x64/rg` (добавлено в DEFAULTS token-sync).
- Проба `stratum-debug.dsh-probe` и VSIX удалены.

## Companion-расширение DSH Sessions Tree (2026-12-22, ~18:30 MSK)

- Добавлено расширение `stratum.dsh-sessions@0.1.0` (`infra/vscode-dsh-sessions/`): view **DSH Sessions** в контейнере `dsh` (правая панель рядом с Chat), группировка сессий по `cwd` (workspace / ioainet_io / crypto), сортировка по `updatedAt`, автообновление раз в 60 с при видимом view, кнопка Refresh, открытие сессии по клику.
- Источник данных: `dsh.serverUrl` (launch token, его обновляет token-sync) → `303` cookie → RC `session/list` с `_request:{}`. На 22.12: 1197 сессий (workspace 1177, ioainet_io 12, crypto 8); загрузка ~2.1–2.5 с.
- Открытие сессии: локальный патч HarcoChen `dist/extension.js` — `dsh.switchSession` принимает `sessionId`, раскрывает боковой Chat и вызывает `switchSession`; без аргумента — прежний QuickPick. Скрипт `scripts/patch-harcochen-open-session.mjs` (`--check/--apply/--rollback`), бэкап `/opt/stacks/code/data/backups/harcochen-0.12.0-extension.js.orig`. Оба патча HarcoChen надо переприменять после ручного обновления; версия pinned=true.
- Сборка/установка: `node scripts/install-vscode-dsh-sessions.mjs --apply` (VSIX собирает `infra/vscode-dsh-sessions/build-vsix.mjs`); проверка `--check` → `installed:true`; откат `--rollback`. Расширение установлено в code-server.
- Проверка: `node --check` всех JS; дымовой тест `extension.js` с подменённым `vscode` — 3 группы, 1177 сессий в workspace, клик вызывает `dsh.switchSession(sessionId)`; пропатченные файлы HarcoChen проходят `node --check`. UI-проверка — после Reload Window в code-server.
- Важно: view добавляется в контейнер `dsh` кросс-расширением; если он окажется ниже Chat, перетащить заголовок выше (VS Code запоминает порядок). При проблеме с отображением — запасной вариант: зарегистрировать view в Explorer/своём контейнере.

## DSH Sessions Tree 0.1.1: галочка архивных сессий (2026-12-22, ~18:50 MSK)

- `session/list` отдаёт все persisted-сессии, но без флага archived; архивные id живут в каталоге HarcoChen (поток `workspace/follow`).
- Добавлен третий локальный патч HarcoChen: `scripts/patch-harcochen-archived-ids.mjs` вставляет команду `dsh.getArchivedSessionIds` → `{ ready, archivedSessionIds }` (через `runtime.getSessionCatalog().snapshot()` и `runtime.getStatus().state === "running"`); бэкап `/opt/stacks/code/data/backups/harcochen-0.12.0-extension.js.before-archived-ids`, `--check/--apply/--rollback`. Синтаксис пропатченного extension.js проверен `node --check`.
- Companion-расширение `stratum.dsh-sessions` обновлено до `0.1.1`: настройка `stratum.dshSessions.showArchived` (default `false`), настоящий TreeItem checkbox «Показывать архивные сессии» в корне view, команда `stratum.dshSessions.toggleArchived`, фильтрация архивных (по умолчанию скрыты), пометка «архив» и иконка archive при показе, сортировка активных раньше архивных, ожидание готовности архива до 8 с с деградацией «архив недоступен».
- Дымовой тест с подменённым VS Code (реальный `session/list`): галочка `скрыто: 3` и группа `1174`, после чекбокса `показано: 3` и `1177` с тремя помеченными «архив», команда скрывает обратно, отсутствие команды даёт «архив недоступен» без падения, `openSession` вызывает `dsh.switchSession`.
- Установка: `node scripts/install-vscode-dsh-sessions.mjs --apply`; после Reload Window в code-server проверить галочку. DSH не перезапускается.
- Установлено в code-server: `stratum.dsh-sessions@0.1.1` (`--apply` → installed:true, `--check` → installed:true); `node --check` установленных `extension.js` и патченного HarcoChen `extension.js` — ОК. Временный `/workspace/test/dsh-sessions.vsix` удалён. Осталась проверка в UI после Reload Window.

## Диагностика после рестарта DSH (2026-12-22, ~19:00 MSK)

- DSH был перезапущен в 18:46:06 MSK; новый launch-токен записан token-sync в `User/settings.json` в 18:46:33, но extension host code-server стартовал в 18:46:14 — до обновления токена. Поэтому и HarcoChen, и companion получили 401 при первом запросе; прямой тест из `code` в 18:54 уже проходит (`auth 303`, `session/list 200`, ~3 с). Достаточно Reload Window после обновления токена.
- Companion `0.1.2`: `fetchSessions()` теперь читает `dsh.serverUrl`/`dsh.serverToken` из `/home/coder/.local/share/code-server/User/settings.json` (fallback — конфиг VS Code), чтобы обновление токена внешним token-sync подхватывалось без перезагрузки; автообновление раз в 60 с идёт без оглядки на `treeView.visible`, добавлено обновление при появлении view (`onDidChangeVisibility`). Это устраняет залипание «Не удалось загрузить сессии» после рестарта DSH; HarcoChen по-прежнему требует Reload Window (его onDidChangeConfiguration не реагирует на serverUrl).
- Todo Tree: правильный ключ настройки — `todo-tree.ripgrep.ripgrep` (не `todo-tree.ripgrep`); исправлено в `scripts/vscode-dsh-token-sync.mjs` (DEFAULTS + удаление старого ключа), применено; уведомление о vscode-ripgrep после Reload Window должно исчезнуть, поиск работает.
- Автообновление: все 14 установленных расширений в `extensions.json` имеют `metadata.pinned=true`; версии зафиксированы (CLI-установка с точными версиями). HarcoChen закреплён из-за трёх локальных патчей; обновлять осознанно и переприменять патчи. `extensions.autoUpdate` в настройках не задан.
- Установлено: `stratum.dsh-sessions@0.1.2`; в `User/settings.json` теперь только правильный ключ `todo-tree.ripgrep.ripgrep` (старый удалён token-sync). Прямой тест из `code`: auth 303, session/list 200 (~2.9 с). Для текущего состояния нужен один Reload Window в code-server; после него HarcoChen и companion читают актуальный токен. Временный VSIX удалён.

## Галочка архивных удалена; фикс картинок из DSH (2026-12-22, ~19:20 MSK)

- По решению владельца функция «Показывать архивные» убрана полностью: `stratum.dsh-sessions@0.1.3` больше не содержит чекбокс, настройку `stratum.dshSessions.showArchived` и команду toggle; `stratum.dshSessions.showArchived` удалена из `User/settings.json`; `getArchivedSessionIds`-патч откатан (`patch-harcochen-archived-ids.mjs --rollback`, скрипт удалён); дерево снова показывает все сессии: 1177 workspace, 8 crypto, 12 ioainet_io. Улучшения 0.1.2 (свежий `settings.json`, автообновление 60 с, refresh при появлении view) сохранены.
- Причина «Retry image» в VS Code: HarcoChen 0.12.0 вызывает `session/attachment` со старой формой `{ sessionId, attachmentId }`, а DSH 0.2.2-rc.5 требует `{ sessionId, attachment: ImageAttachmentRef }`. Проверено: старая форма → `gateway/input-invalid`, новая → `ok:true` с base64. Патч `scripts/patch-harcochen-image-attachment.mjs`: `dshRuntime.js` передаёт полный `ImageAttachmentRef`, `chatView.js` извлекает ref (attachmentId/mediaType/bytes/width/height/name) из сообщений/превью; бэкапы `harcochen-0.12.0-{dshRuntime,chatView}.js.before-image-attachment`; `--check` → `status:ok`; оба файла проходят `node --check`. После Reload Window картинки из DSH web должны отображаться в VS Code.
- Синхронизация: DSH web и HarcoChen — два клиента одного runtime/сессии, поэтому текст, tool-вызовы, reasoning-фолды и история общие (различия только в рендере оболочки). Файлы `/workspace` — общий двусторонний том. Вложения DSH лежат в приватном `/root/.dsh/attachments` и не монтируются в code (осознанно); в чате VS Code их читает через RPC (теперь исправлено). Загрузка из VS Code идёт через `/api/session/uploadFileBinary` (маршрут в DSH есть). Автоматического копирования вложений в `/workspace` нет.
- Требуемые для UI проверки: один Reload Window в code-server (новая версия расширения, патчи HarcoChen и ключ Todo Tree подхватятся вместе).

## Галочка архива восстановлена и стала exclusive; вложения, плагины, портал (2026-12-22, ~20:15 MSK)

- `stratum.dsh-sessions@0.1.7` (установлено): три дерева в контейнере DSH — DSH Sessions, DSH Плагины, Расширения VS Code. Галочка «Только архивные сессии» теперь exclusive: стоит — только архивные, снята — только активные; в строке видны счётчики `активных N · архивных M`; кнопка `$(archive)` в заголовке и клик по подписи дублируют чекбокс. Патч `scripts/patch-harcochen-archived-ids.mjs` возвращён (`--check`: commands 1, anchor 1); при недоступном HarcoChen дерево показывает предупреждение и все сессии, затем автоматически повторяет запрос (до 6 раз с шагом 5 с) и переключается в exclusive. Дымовой тест (фейковый vscode, реальные session/list + fake archive ids): active-режим исключает архивные, checked показывает только их; обработчик чекбокса пишет настройку; клик по заголовку переключает.
- DSH Плагины читает `pluginManager/listBundles` + `pluginInventory/list` (на 22.12: 51 бандл, 247 записей, 9 пресетов); группы «Установленные»/«Встроенные», раскрытие описания/статуса/ошибок; управление по-прежнему через `dsh.managePlugins`, дерево read-only. Расширения VS Code: 14 закреплённых пользовательских расширений, NLS-имена (`%…%`) разворачиваются из `package.nls.json`; у каждого «Что делает / Зачем / Как пользоваться / Версия / Открыть карточку / Настройки»; ссылка на портал.
- Вложения: round-trip проверен в рабочей сессии — PNG загружен через `/api/session/uploadFileBinary?...&mediaType=image/png`, DSH нормализовал в webp 1×1 (44 байта), `session/attachment` с `ImageAttachmentRef` вернул те же 44 байта и тот же id. Чтение из DSH в VS Code исправлено патчем `patch-harcochen-image-attachment.mjs` (старая форма `{sessionId,attachmentId}` → `gateway/input-invalid`, новая `{sessionId,attachment}` → `ok:true`). UI-проверка картинок/новых деревьев — после Reload Window.
- Настройки: `dsh.autoOpenReasoning=true`, `dsh.completionNotification=true` (добавлены в DEFAULTS token-sync), `dsh.inlineCompletion.automatic=false`, `dsh.autonomousDebugging=false`, `dsh.jev.enabled=false`, `chat.disableAIFeatures=true`; `dsh.billingRates` не заданы и DeepSeek-ключ не вводился (это делает владелец; ставки не выдумывались). Проверено: 14 расширений, 14 pinned, `extensions.autoUpdate` не задан; `vscode-dsh-token-sync.timer` active/enabled (правильное имя юнита; ранее смотрел не тот).
- Размышления: в панели HarcoChen уже есть сворачиваемый блок `Reasoning · complete`; клик раскрывает. Точную копию DSH web в том же чате сделать настройкой нельзя; iframe с DSH web блокируется cookie `SameSite=Strict` (проверено: HttpOnly, SameSite=Strict; CSP/X-Frame-Options пустые). Для 1:1 остаётся DSH web; портить security-cookie DSH не стал.
- Портал: добавлена страница `docs/portal/vscode.md` + `docs/portal/vscode_page.py`, запись в `registry.json`, `portal-map.md`, `docs/recon/registry.md` (PR-77), VERSION портала 1.48.0. Сборка на хосте и `test_portal.py` — 70 страниц, JS только на 5 разрешённых, `test_rc=0`; `registry-check` и `portal-map-check` зелёные. Выложено на `core.offlinenet.io/vscode.html` из рабочего дерева по прямому указанию владельца (в обход `build-from-main`), с бэкапом `/opt/stacks/portal/html.bak-vscode-20261222T171527Z`; без входа отвечает 401 (Access List — норма). Для воспроизводимости изменения портала/VS Code ещё нужно оформить PR/мерж.
- Требует действия владельца: один Reload Window в code-server; проверить (1) галочку: снята — только активные, стоит — только архивные; (2) картинки вместо Retry image; (3) новые виды DSH Плагины/Расширения VS Code; (4) Reasoning раскрывается. При сбое — Output `DeepSeek Harness` и `DSH Sessions: Refresh`.

## Разбор 401, «все 1178» и фикс источника сессий (2026-12-22, ~20:40 MSK)

- Факты из логов/состояния: DSH перезапущен 2026-12-22 17:31:36 UTC; `User/settings.json` обновлён token-sync в 17:32:44 UTC (mtime), таймер `vscode-dsh-token-sync.timer` active/enabled (второй раз проверено; `is-active` для неверного имени `vscode-token-sync.timer` ранее давал inactive/not-found). Свежий HTTP-тест из code: auth 303, `session/list` 200. Лог HarcoChen `1-DeepSeek Harness.log`: `Failed to rebaseline ... DSH Runtime is not connected`; панель показывает `Remote RPC session/list requires authentication (HTTP 401)`. Вывод: HarcoChen держал старый токен, companion — свежий.
- Companion 0.1.8: источник active/archive — не команда HarcoChen, а собственная WebSocket-подписка `workspace/follow` (первый кадр `baseline`): `items[].sessionIds` (218: 199 workspace + 7 crypto + 12 ioainet) и `archivedSessionIds` (227; в `session/list` 215, без blank 210). `session/list` даёт 1198. Активные = accounted − archived − blank/subagent = **17** (11 + 3 + 3); вне registry 965 скрыты. `showArchived` даёт только архив (210). При недоступном baseline показывается предупреждение + прошлый снимок; все 1178 больше не подставляются (ранее был fallback на все сессии). Для WS используется `ws` из HarcoChen 0.12.0. `fetchArchivedIds`/`dsh.getArchivedSessionIds` удалены из companion; патч archived-ids откатан и скрипт удалён.
- UI-логика: blank/subagent не показываются; группы по `workspace.path` (`/workspace`, crypto, ioainet_io). Реальный `ws`-тест в code: baseline archived 227; active 17, archive 210; фейковый vscode-смоук: active groups 11/3/3, переключение чекбокса → archive 199/2/9 (итого 210), счётчики в строке 17/210.
- 401 на будущее: новый патч `scripts/patch-harcochen-token-refresh.mjs` — в `onDidChangeConfiguration` HarcoChen при изменении `dsh.serverUrl`/`dsh.serverToken` и состоянии running/error вызывает `runtime.restart(workspaceRoot())` (очищает authCookie/baseUrl и перечитывает настройки). Синтаксис extension.js проверен, `--check` → patched 1. Текущее залипшее соединение лечится одним Reload Window; после него новые рестарты DSH должны переподключаться сами. Проверить на следующем рестарте (логи `DeepSeek Harness`, state running).
- Почему в DSH web «6»: в `workspace/follow` registry 218 и active 17; 6 видимых строк в сайдбаре — локальная группировка/папки («Регламентные…», «Отложенные…») и recent-строки; это не счётчик active из registry. Точный UI DSH web не менялся.
- Портал: страница `vscode.html` обновлена (0.1.8, source workspace/follow, разбор 401, 17/210/965, патч token-refresh вместо archived-ids); `VERSION` 1.48.1, changelog; сборка/`test_portal.py` на хосте — 70 страниц; выложено в `/opt/stacks/portal/html`, бэкап `html.bak-vscode-<stamp>` (см. вывод скрипта). Исходники по-прежнему из рабочего дерева, PR/мерж не оформлены.
- Требует действия: Reload Window в code-server; затем проверить: чат без 401, DSH Sessions active 17 (workspace 11/crypto 3/ioainet 3), галочка → archive 210, картинки, плагины/расширения; после следующего рестарта DSH — 401 не должен вернуться (Output: `endpoint/token changed; reconnecting to Runtime`).

## Ошибка invalid JSON после ответа и её фикс (2026-12-22, ~20:55 MSK)

- После Reload (17:44–17:46 UTC) в логе `1-DeepSeek Harness.log`: `[dsh:dynamic-plugins] inventory failed: Configured dsh Runtime returned invalid JSON from its RPC endpoint.` (2 раза), плюс 11× `schedule/list returned an invalid value` и `schedule/catalog returned an invalid value`; 401 в логе больше нет, `[dsh:remote] connection connected` есть. Прямой HTTP-тест `dynamicCordisRunner/inventory` и `schedule/list` из code вернул 200 JSON; auth/session/list — 303/200. Значит, ошибка — не постоянный отказ DSH, а гонка/повторный `runtime.start()`.
- Причина invalid JSON: `refreshDynamicPlugins()` в HarcoChen 0.12.0 всегда делает `await this.runtime.start(this.workspaceRoot())` перед `dynamicPluginInventory()`; `runtime.start()` в attach-режиме вызывает `waitForReady(..., failFast=true)` → `isHarnessHealthy`; при transient не-JSON health-check бросает `Configured dsh Runtime returned invalid JSON...`, и `dynamicPlugins.error` остаётся в состоянии, показывая красный баннер в чате после ответа. `schedule/list` ошибки — отдельная несовместимость формата (DSH 0.2.2 отдаёт `{items, shown, total, limit, offset}` и `kind:"rrule"`, HarcoChen ждёт массив старых видов `after/at/every/daily/weekly`); их пока не чинил, только зафиксировал как долг.
- Патч `scripts/patch-harcochen-dynamic-start.mjs` (применён, `--check` patched 1, backup `.before-dynamic-start`): в `refreshDynamicPlugins` теперь `if (this.runtime.getStatus().state !== "running") await this.runtime.start(...)`. При running Runtime health-check не повторяется, inventory идёт сразу; при реальном рестарте start всё ещё вызывается. Требуется Reload Window для загрузки патча; UI-проверка — после.
- Заодно проверено: `vscode-dsh-token-sync.timer` active; `settings.json` менялся в 17:48–17:49 UTC из-за пользовательских переключений `stratum.dshSessions.showArchived` (token-sync затем нормализует файл, `changed:true`), токен DSH при этом не менялся; 401 от этого не зависит.
- Companion остаётся `stratum.dsh-sessions@0.1.8`; новых изменений в нём нет. Все патчи: health-timeout, open-session, image-attachment, token-refresh, dynamic-start. Портал: VERSION 1.48.2, страница обновлена, сборка/тест/выкладка — см. вывод следующего шага.
