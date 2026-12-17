---
topic: Перезагрузка хоста stratum — итог и история
branch: docs/host-reboot-1
worktree: .worktrees/host-reboot-1
pr: —
status: в работе
date: 2026-12-17
guards: логик 1, навигатор 1, методист 1
---
# Сессия 2026-12-17 — перезагрузка хоста
## Цель и контракт
Цель: зафиксировать перезагрузку хоста после патчей и проверить сервисы.
Контракт: 42 контейнера Up, unhealthy=0, endpoints 200/401, auditd/NPM/секреты в норме; история с откатом.
## Сделано
- Перезагрузка выполнена (автоподъём сессии сработал): uptime 1 мин, ядро `7.0.0-48-generic`, `reboot_required=no`; 42 Up, unhealthy=0, exited=2 (одноразовые).
- `dsh/npm/portal/tgbridge/beszel/beszel-agent/plane-web/api/db/space` — Up/healthy; HTTP: agents 401, nginx/plane/beszel 200; auditd active rules=6; NPM keepalive 23/23; secrets scan hits=0.
- Перед перезагрузкой 12 `plane-*` с `restart=no` переведены на `unless-stopped` (в repo/live compose политика не записана — долг).
- `docs/history/2026-12-17-host-reboot.md`, обновлён `docs/history/2026-12-17-host-patches.md`.
## Проверки
- `docker ps` (42 Up, unhealthy=0), `auditctl -l` (6), `npm-upstream-keepalive.sh --check` (23/23), `compose-secrets-scan.mjs --check` (hits=0), HTTP-коды 200/401.
- `check-secrets`, `links-check`, `inventory --check`, `portal-sync --check`.
## Открыто
- Ротация секретов plane/beszel; trivy; restore-drill; бренд Spiral UI; P2/P3; записать restart-политику plane в compose.
- долгов заведено: 1 / в очередь: 3.
## Сомнения
- `docker update` не меняет compose — при передеплое plane политика может вернуться к `no`; закрыть синхронизацией compose.
- приёмка: 0 вопросов, до кода; носитель /root/.dsh/attachments/v1/files/a1/a16e28369ed632c03769ad6e6091bc5ed2389f9107ac417cfc8d70f25ce65388/2026-12-17-server-industrial-standard.md (handoff 17.12).
## Публикация
нет
## Дифф
- `docs/history/2026-12-17-host-reboot.md`, `docs/history/2026-12-17-host-patches.md`, карточка.
Простыми словами: хост перезагрузился на новом ядре, все сервисы поднялись, показатели в норме.
