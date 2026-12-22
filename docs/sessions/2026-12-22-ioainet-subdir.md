---
topic: ioainet_io в подпапку на втором сервере, пустой /workspace, переподключение текущего dsh
branch: docs/ioainet-subdir-35
worktree: .worktrees/ioainet-subdir-35
pr: #1198
status: влито
state: archived
last-touched: 2026-12-22
date: 2026-12-22
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — второй сервер: /workspace содержит только ioainet_io; текущий dsh: /root/ioainet_io = fuse.sshfs на /srv/ioainet/volume/ioainet_io; verify ok
долгов заведено: 0 / в очереди: 0
---
# ioainet_io — подпапка и пустой workspace — 2026-12-22
## Цель и контракт
Второй сервер: `/workspace` больше не заполнен файлами проекта, в нём только папка `ioainet_io`; текущий сервер монтирует именно её.
## Сделано
- Второй сервер: все файлы и скрытые папки перенесены из `/srv/ioainet/volume` в `/srv/ioainet/volume/ioainet_io`; в корне `volume` остался только `ioainet_io`; DSH второго видит `/workspace/ioainet_io`, code — `/home/coder/workspace/ioainet_io`.
- Текущий хост: `ioainet-volume.service` переведён на источник `...:/srv/ioainet/volume/ioainet_io` (резерв юнита `.bak-20261222-subdir`), SSHFS перемонтирован; Portainer стек `dsh` (id 4) пересоздан с меткой `ioainet_io` (bind-mount `/srv/ioainet_volume:/root/ioainet_io` остался; бэкап — `dsh-stack-backup2/compose.yml`).
- `scripts/portainer-stack.mjs`: повтор PUT при 409 (до 12 раз, пауза 5 с) — закрывает долг «авто-откат получил 409».
- Проверка: `/root/ioainet_io` — fuse.sshfs с источником `ioainet@212.108.82.12:/srv/ioainet/volume/ioainet_io`; `README.md`/`git log ba61f81`; `node .cache/verify-spiral-0126.mjs` — verify ok (Spiral 0.13.0, plugin 0.2.1, API v1 3 пути, old 405); второй сервер `/workspace` — только `ioainet_io`.
## Сомнения
verify-скрипт остаётся в `.cache` (вне git); wrapper-обёртка тоже — перенести в tracked scripts при следующем касании. Git safe.directory для `/root/ioainet_io` выставляется вручную после пересоздания контейнера.
## Проверки
- `findmnt /srv/ioainet_volume`, `git -C /root/ioainet_io log -1`, `node .cache/verify-spiral-0126.mjs` — ok; второй сервер `docker exec dsh ls /workspace` → `ioainet_io`; `node --check scripts/portainer-stack.mjs` — ok.
## Публикация
2771e816
## Дифф
docs/{history/2026-12-22-ioainet-volume.md,portal/dsh.md,program/plan.json,sessions/*}; scripts/portainer-stack.mjs; инфраструктура: unit sshfs, Portainer stack dsh.
## Долги
- нет; проверено: агент 2026-12-22, mount/verify/второй сервер; verify-скрипт в .cache — остаток.
Простыми словами: папка проекта ioainet_io теперь отдельная подпапка на втором сервере, его /workspace пуст, а текущий сервер подключает именно ioainet_io.
Без ИИ: перенос, перемонтирование, Portainer, проверки — скриптами; ИИ — код retry и документация.
