---
topic: P2 475 — resolver_timeout 2s в NPM keepalive-скрипте
branch: fix/dns-resolver-timeout-1
worktree: .worktrees/dns-resolver-timeout-1
pr: "#1094 — влит 22628f8"
status: влито
state: archived
last-touched: 2026-12-18
date: 2026-12-18
guards: логик 3 (P1 0), навигатор 4 (P1 0), методист 3 (P1 0)
приёмка: 7 вопросов, написаны до кода (inbox/acceptance/2026-12-18-dns-resolver-timeout.md)
долгов заведено: 0 / в очередь: 0
---
# Сессия 2026-12-18 — resolver_timeout 2s (P2 475)
## Цель и контракт
Цель: `scripts/npm-upstream-keepalive.sh` добавляет и проверяет `resolver_timeout 2s;` в `http_top.conf`.
Контракт: apply/check/rollback/idempotent покрыты тестами; live NPM не менялся.
## План
1. Скрипт/тесты/доки — done; 2. `nginx -T` и замена другого значения — done; 3. стражи/PR/автомердж — pending.
## Сделано
- `npm-upstream-keepalive.sh`: `resolver_timeout 2s;` в `http_top.conf` (apply/замена/откат), `--check` ловит отсутствие/другое значение и внешний `resolver` в `nginx -T` (только 127.0.0.11).
- `docs/npm-upstream-keepalive.md`: директива, проверка, пометка «live ждёт да».
## Проверки
- `node --test scripts/npm-upstream-keepalive.test.mjs` — 16/16; `bash -n` — ок.
- `pr-ready`, `portal-sync`, `inventory`, `scripts-catalog`, `maps-sync` — ок.
## Сомнения
- live-применение NPM не выполнялось (нужно «да»); `docs/network-dns.md` занят соседом (session-3811), не трогал; общие `active.md`/recon свёл после rebase, заявку не расширял (занято соседом).
## Публикация
нет
## Дифф
- `scripts/npm-upstream-keepalive.sh`, тест, `docs/npm-upstream-keepalive.md`, карточка, inventory-снимок.
## Долги
- нет
проверено: агент, 2026-12-18, тесты и `bash -n`
Портал: `portal-sync --check` — по диффу источников, отдельная страница не нужна
Простыми словами: запросы к упавшему бэкенду быстрее переспросят адрес, не зависая на 30 секунд.
