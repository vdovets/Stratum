---
topic: P2 475 — офлайн-аудит DNS/IP-устойчивости
branch: fix/dns-audit-offline-475
worktree: .worktrees/dns-audit-offline-475
pr: "#1120 — влит 7bb0444"
status: влито
state: archived
last-touched: 2026-12-21
date: 2026-12-21
guards: не запускались (субагенты в сессии недоступны)
приёмка: 0 вопросов — безопасный офлайн-режим, приёмка не требуется
долгов заведено: 0 / в очередь: 0
---
# Сессия 2026-12-21 — офлайн-аудит DNS/IP-устойчивости (P2 475)
## Цель и контракт
Отделить из черновика 18.12 (`fix/dns-resilience-tails-1`) только read-only аудит и
офлайн-режим `--check`/`--offline`; Caddy Plane, tgbridge retry, compose и systemd-таймер
не включать (T3, после staging и «да»).
## План
1. Аудит: офлайн по умолчанию, живой только `--live`, `--alert` только с `--live` — готово.
2. Тесты на фикстурах и CLI без сети — 8/8.
3. Документация: `docs/dns-resilience-audit.md`, строка в `docs/admin-scripts.md`,
   портал `docs/portal/tools.md`, каталог скриптов, карта знаний, инвентарь.
4. PR/ревью/проверки — по факту.
Портал: `portal-sync --check`.
## Проверки
- `node --test scripts/dns-resilience-audit.test.mjs` — 8/8.
- `node scripts/dns-resilience-audit.mjs --check --json` — `mode=offline`, `ok: true`.
- `node scripts/counters-guard.mjs --check`; `pr-ready`; `links-check`; `check-secrets`.
## Сомнения
- Живой `--live` не запускался: это прод-SSH/HTTP, только с «да» владельца.
## Публикация
нет
## Дифф
- scripts/dns-resilience-audit.mjs, scripts/dns-resilience-audit.test.mjs, docs.
## Долги
- нет
проверено: агент, офлайн-тесты и CLI, 2026-12-21
Простыми словами: аудит сети теперь безопасно проверяется без сети, а прод-проверки — только явной кнопкой.
