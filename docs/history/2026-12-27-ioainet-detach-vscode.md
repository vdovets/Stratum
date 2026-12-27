# 2026-12-27 — ioainet отвязан от stratum; вложения, плагины и расширения VS Code

## Отвязка ioainet

- По решению владельца всё, что связано с `ioainet`, переезжает на `ioainet.io`; на stratum в рабочих пространствах DSH/code-server остаются только `workspace` (`/workspace`) и `Crypto project` (`/workspace/projects/crypto`, на паузе).
- Сделано скриптом `infra/ioainet-migration/detach-stratum.sh --apply` (бэкап: `/opt/stacks/dsh/home/backups/20261227T191111Z-ioainet-detach`):
  - live-mount `/root/ioainet_io` в DSH снят без рестарта контейнера (setns + umount2; текущая сессия не прервана);
  - регистрация workspace `ioainet_io` удалена через RPC `workspace/delete` (id `00ea9b18-9421-41c7-b05e-e566b0968447`); **сессии и файлы не удалялись** — 14 сессий остались в `session/list` и на диске;
  - `ioainet-volume.service`, `ioainet-peer-check.service/timer` остановлены, disabled, затем активные unit-файлы и remount-hook удалены; бэкапы сохранены;
  - хост-том `/srv/ioainet_volume` отмонтирован и пуст; `/srv/stratum/volume:/workspace` смонтирован в `dsh` и `code` (проверено `test -d /workspace` в обоих).
- Итог: workspace registry — 2 (`/workspace`, `/workspace/projects/crypto`); `session/list` — 1276, из них 14 старых ioainet-сессий (данные сохранены для переезда), 956 subagent, 14 blank; активных по registry — 25, архивных в дереве — 225; вне registry — 81 (25 архивных видны в архивном режиме, 56 активных скрыты).
- Остаток: Portainer stack `dsh` (id 4) всё ещё содержит bind `/srv/ioainet_volume:/root/ioainet_io` и label `ioainet_io`; живой путь снят, а хост-каталог пуст, поэтому данные недоступны. Убрать строку из Portainer compose при следующем безопасном рестарте DSH (рестарт из активной сессии не делался). Исходные данные/ключи ioainet на stratum не удалялись; удалённая миграция — отдельная задача на ioainet.io.

## Вложения DSH как файлы

- Добавлено зеркало `infra/dsh-attachments/sync-dsh-attachments.py` + systemd `dsh-attachments-sync.timer` (каждые 30 с). Источник — `/opt/stacks/dsh/home/attachments/v1`; результат — `/workspace/.dsh-attachments` (виден в DSH и code-server):
  - `files/<xx>/<hash>/<имя>` — 72 загруженных файла с исходными именами;
  - `media/<xx>/<hash>.<ext>` — 1010 объектов, расширение по magic (png/jpg/webp/pdf/zip/txt/json/bin…);
  - `README.md`, `index.json`; права файлов 644, каталогов 755; копии, не ссылки — исходный стор DSH не меняется.
- Установка/откат: `infra/dsh-attachments/install.sh --apply|--check|--rollback`; `.dsh-attachments/` добавлен в `.gitignore`.
- Companion `stratum.dsh-sessions` 0.1.10: добавлен пункт «Вложения DSH (файлы)» и команда `stratum.dshSessions.openAttachments` (открывает README зеркала и показывает папку в Explorer).

## Плагины и расширения VS Code

- Companion 0.1.10: в дереве **DSH Плагины** у бандла появилась кнопка `$(power)` — `pluginManager/setBundleEnabled` (`{ name, enabled }`); read-only и ошибочные бандлы не переключаются, после изменения дерево обновляется. Проверка контракта: запрос с несуществующим именем вернул `ok:true` и `application:"failed"` с `unknown bundle` (аргументы приняты), реальное переключение не выполнялось.
- В code-server установлены (pinned): GitLens `eamodio.gitlens@2026.12.240408`, Kilo Code `kilocode.kilo-code@7.11.3`, Continue `continue.continue@2.1.0`. Ключи/провайдеры в их настройках не задавались; секреты не сохранялись. Всего пользовательских расширений — 17; `extensions.autoUpdate` не задан.
- Архивная логика companion: активный режим — только активные из registry; архивный режим — все архивные из `archivedSessionIds`, включая архивные вне registry; subagent и blank скрыты всегда. Поэтому архивная галка показывает часть старого «хвоста» (25 архивных вне registry), но не 956 subagent и не 56 активных вне registry.
- Проверка: `node --check infra/vscode-dsh-sessions/extension.js`; `scripts/install-vscode-dsh-sessions.mjs --check`; `code-server --list-extensions --show-versions`; в code читается `.dsh-attachments/README.md`. UI после Reload Window — за владельцем (новая версия companion и установленные расширения требуют Reload).

## Дополнение 22:45 МСК — визуальный архив и Companion 0.1.11

- По просьбе владельца в DSH оставлен визуальный placeholder `ioainet_io (архив · ioainet.io)` (workspace id `c6ebd651-ff7d-42fc-b031-c9558df7456f`, путь `/root/ioainet_io`, 0 привязанных сессий, каталог пуст и не смонтирован; live-bind снят повторно после рестарта DSH). В VS Code этот путь скрыт companion.
- В DSH осталось 3 старые ioainet-сессии (все переведены в архив); 11 старых удалены параллельной уборкой `scripts/dsh-sessions-ungrouped.mjs` (это не наш скрипт). Бэкап workspace registry перед placeholder: `/opt/stacks/dsh/home/backups/20261227T1945Z-ioainet-archive-placeholder/workspace.json`.
- Companion **0.1.11**: дерево показывает все обычные активные сессии без галки и все обычные архивные с галкой (включая вне registry); `blank` и subagent скрыты; скрыт путь `/root/ioainet_io`; опция `stratum.dshSessions.showSubagents` (по умолчанию false) добавляет отдельную ветку «Субагентные сессии» только в архивном режиме (сейчас архивных субагентов 0; активные не тянутся).
- Актуальные счётчики после уборки: `session/list` 1193, clean 232, blank 5, subagent 956; обычных активных в дереве 29, архивных 200; registry 229 (workspace 219 + crypto 10 + ioainet placeholder 0).
- Blank — пустые/черновые сессии (`blank: true`), без содержательного пользовательского хода; 5 штук (часть в архиве); они не показываются.
- Portainer stack `dsh` (id 4) всё ещё содержит bind `/srv/ioainet_volume:/root/ioainet_io`; живой bind снят, но при рестарте DSH он возвращается пустым. Убрать строку при следующем безопасном обновлении stack; рестарт из активной сессии не делался.


## Дополнение 27.12.2026 22:59 MSK — возврат 14 ioainet-сессий

- По просьбе владельца восстановлены 11 ioainet-сессий из бэкапа параллельной уборки `inbox/backups/20261227T193111Z-dsh-sessions-ungrouped` (вместе с 3 остававшимися — 14); каталог `/root/.dsh/sessions/--root-ioainet_io--` снова содержит 14 сессий. Скрипт: `infra/ioainet-migration/restore-sessions.py` (бэкап текущих 3 и workspace.json: `/opt/stacks/dsh/home/backups/20261227T195904Z-ioainet-sessions-restore`).
- `workspace.json` placeholder `c6ebd651-ff7d-42fc-b031-c9558df7456f`: `sessionIds` = 14 (новые первыми), все 14 добавлены в `archivedSessionIds` (284). Запись читается файлом; работающий DSH держит старую in-memory привязку 0 до рестарта. Живой `session/list` уже видит 14 сессий: total 1206, clean 243, blank 5, subagent 958; обычные active 29 / archive 200, ioainet 14 скрыты в VS Code.
- После рестарта DSH 14 сессий будут под `ioainet_io (архив · ioainet.io)`; VS Code их по-прежнему скрывает. Данные не смонтированы, каталог пуст.
- PR #1346: CI-падения `versions` (active.md превышал лимит 2) и `plugins` (новые infra-каталоги не были в карте portal-sync) исправлены; карточка переведена в handoff, active.md пересобран; портал v1.48.6.
