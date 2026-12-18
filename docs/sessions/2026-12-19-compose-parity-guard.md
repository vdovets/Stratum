---
topic: "S-2026-12-0124: паритет compose по всем ключам + R-30"
branch: fix/compose-parity-guard-1
worktree: .worktrees/dsh-compose-parity-1
pr: —
date: 2026-12-19
last-touched: 2026-12-19
status: в работе
state: active
session: session-e8a742e2-cb2a-47b4-9489-2003f9fcd06a
guards: pending
приёмка: 0 вопросов — долг из промта следующей сессии 18.12
долгов заведено: 0 / в очередь: 0
---
# Сессия 2026-12-19 — S-2026-12-0124: паритет compose по всем ключам
## Цель и контракт
Принять урок S-2026-12-0124 правилом и проверкой: тест паритета по всем ключам сервисов compose, R-30, запись в реестре опыта. Готово, когда проверки зелёные, PR влит; живой стек не трогаем.
## План
1. Preflight, факты, выбор долга 2; тест всех ключей + R-30 + stacks-policy + реестр опыта; инцидент, карточка, история, проверки — done
2. Ревью, стражи, PR — pending; портал: rules-map, tools.md, portal-sync — done
## Сделано
- `infra/dsh/test/compose.test.mjs` — 6-й тест: ключи каждого сервиса и environment dsh.
- `docs/rules/registry.json` — R-30; `docs/portal/rules.md` пересобран; `docs/stacks-policy.md` — п.7; `docs/experience/registry.json` — compose-service-parity.
- `docs/spiral/incidents/2026-12.jsonl` — S-2026-12-0124: fixed, fix = R-30 + тест; `docs/portal/tools.md` — 6 проверок; `docs/history/2026-12-19-compose-parity-guard.md` — что/проверка/откат.
## Проверки
- `node --test infra/dsh/test/compose.test.mjs` — 6/6; `node scripts/rules-check.mjs --quiet` — 0; `node scripts/rules-map.mjs --check` — 30 правил.
- `node scripts/experience.mjs --check` — 14 записей; `node scripts/check-session-card.mjs` — см. лог.
## Открыто
- Выкладка портала — долг 1 после «да»; PR и уборка — после проверок; живой стек, Spiral UI и прод не менялись.
## Сомнения
- Нет: урок закрыт проверкой, повторных карточек того же класса не заводил.
## Публикация
нет
## Дифф
- `infra/dsh/test/compose.test.mjs`, `docs/rules/registry.json`, `docs/portal/rules.md`, `docs/stacks-policy.md`, `docs/experience/registry.json`, `docs/spiral/incidents/2026-12.jsonl`, `docs/portal/tools.md`, карточка.
## Долги
- нет
проверено: сессия 2026-12-19, S-2026-12-0124 закрыт тестом и R-30
Простыми словами: тест ловит пропажу любой строки сервиса в compose, урок записан правилом R-30.
