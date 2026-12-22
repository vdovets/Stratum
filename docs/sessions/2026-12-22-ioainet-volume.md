---
topic: Перенос ioainet_io на второй сервер и сетевой mount для текущего DSH
branch: docs/ioainet-volume-34
worktree: .worktrees/ioainet-volume-34
pr: нет
status: в работе
state: active
last-touched: 2026-12-22
date: 2026-12-22
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — ioainet_io локально на втором сервере (DSH /workspace, code /home/coder/workspace), текущий dsh монтирует по SSHFS в /root/ioainet_io; verify Spiral ok (docs/history/2026-12-22-ioainet-volume.md)
долгов заведено: 0 / в очереди: 0
---
# ioainet_io — второй сервер, сетевой mount — 2026-12-22
## Цель и контракт
`ioainet_io` физически на диске второго сервера, местные DSH+VSCode работают с ним локально; текущий сервер монтирует папку по сети; Stratum/API/плагины остаются на текущем сервере.
## Сделано
- Перенос 22 МБ (включая `.git`, `secrets/`, неотслеживаемые) на `/srv/ioainet/volume` второго сервера; git `ba61f81`; второй DSH видит `/workspace`, code — `/home/coder/workspace`.
- Текущий хост: `sshfs`, ключ `/root/.ssh/ioainet_mount` (публичный добавлен на втором сервере), systemd `ioainet-volume.service` (enabled) → `/srv/ioainet_volume`; текущий dsh в Portainer стеке получил bind-mount `/srv/ioainet_volume:/root/ioainet_io` (compose-бэкап и update-stack.py в `.cache/ioainet-move/`).
- Проверки: `findmnt` fuse.sshfs, чтение под uid 1000, `/root/ioainet_io/README.md` и git log, второй сервер `git status` чист; `verify-spiral-0126` ok (state 0.13.0, plugin 0.2.1, API v1 ok).
## Проверки
- `findmnt /srv/ioainet_volume` → fuse.sshfs; чтение под uid 1000; `/root/ioainet_io/README.md` и `git log` (ba61f81); второй сервер: git status чист, dsh видит `/workspace`, code — `/home/coder/workspace`; `node .cache/verify-spiral-0126.mjs` → verify ok (state 0.13.0, plugin 0.2.1, API v1 ok).
## Сомнения
Первый авто-verify упал из-за `DSH_WEB_URL` со слэшем (404 на `//api/...`); fix verify, ручной ok; попытка авто-отката получила 409 и не применилась. На втором сервере git safe.directory для uid 1000 стоит; в новых контейнерах текущего сервера сырой git к `/root/ioainet_io` может попросить safe.directory.
## Публикация
нет
## Дифф
docs/{history/2026-12-22-ioainet-volume.md,portal/dsh.md,program/plan.json,sessions/*}; infra-хост: `/etc/systemd/system/ioainet-volume.service`, `/root/.ssh/ioainet_mount`, Portainer стек dsh.
## Долги
- нет; проверено: агент 2026-12-22, mount+verify ok; P3 контент отдельно.
Простыми словами: ioainet_io теперь живёт на втором сервере как родная папка для его DSH и VSCode, а текущий сервер подключает её по сети.
Без ИИ: перенос, SSHFS, systemd, Portainer, проверки и пересоздание контейнера — скриптами; ИИ — только разбор и документация.
