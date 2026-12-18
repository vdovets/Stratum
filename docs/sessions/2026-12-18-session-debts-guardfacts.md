---
topic: Долги сессии — guard-facts «Портал» в плане + live resolver_timeout
branch: fix/session-debts-guardfacts-1
worktree: .worktrees/session-debts-guardfacts-1
pr: "#1100 — влит 4b35315"
status: влито
state: archived
last-touched: 2026-12-18
date: 2026-12-18
guards: ревью Standards 2, Spec 3; логик 2 (P1 1), навигатор 4 (P1 1), методист 3 (P1 0) — исправлено
приёмка: 6 вопросов, написаны до кода (inbox/acceptance/2026-12-18-session-debts-guardfacts.md)
долгов заведено: 0 / в очередь: 0
---
# Сессия 2026-12-18 — долги сессии: guard-facts + live resolver_timeout
## Цель и контракт
Цель: закрыть S-2026-12-0126 (`guard-facts` ищет «Портал» вне плана) и зафиксировать live resolver_timeout.
Контракт: `planPortal` только по секции `## План`; тест; docs с фактами live; live NPM проверен.
## План
1. `guard-facts.mjs`: `planPortal` только внутри `## План` + тест — done
2. `docs/npm-upstream-keepalive.md` и `docs/network-dns.md`: факты live-применения 18.12 — done
3. Стражи/PR/автомердж/закрытие — pending
Портал: `portal-sync --check` — по диффу источников
## Проверки
- Live NPM применён 18.12: `--check` ок (23/23, resolver_timeout 2s, resolver только 127.0.0.11); `nginx -T` строки 210/801. Тесты: guard-facts 7/7, keepalive 16/16; сеть-dns согласован.
## Сомнения
- live-бэкап `20261218T181501Z-npm-upstream`; откат `--rollback`/`rollback.sh` в нём; `active.md` держит сосед session-f019 (общий сгенерированный), правил свою строку, заметка отправлена.
## Публикация
нет
## Дифф
- `scripts/guard-facts.mjs`, тест, `docs/npm-upstream-keepalive.md`, `docs/network-dns.md`, карточка, снимок.
## Долги
- нет
проверено: агент, 2026-12-18, live-проверки ssh/docker и тесты
Простыми словами: гейт «Портал» больше не обмануть строкой вне плана, а live-resolver записан в docs.
