---
topic: P2 475 — безопасная часть и отложенные хвосты DNS
branch: —
worktree: —
status: handoff
state: parked
last-touched: 2026-12-21
date: 2026-12-21
guards: не запускались
приёмка: 0 вопросов — handoff, приёмка не требуется
долгов заведено: 0 / в очередь: 0
---
# Handoff 2026-12-21 — P2 475 после счётчиков
## Цель и контракт
P2 475: сначала только безопасная часть — read-only аудит и `--check`, без правок Caddy/
tgbridge/systemd; рискованные хвосты — после staging и тихого окна.
## Что уже есть
- Черновик `.worktrees/dns-resilience-tails-1` (`fix/dns-resilience-tails-1`, `e4767336`, 18.12):
  `scripts/dns-resilience-audit.mjs` (+тест), `scripts/plane-proxy-retry.mjs` (+тест),
  `scripts/install-dns-resilience-timer.sh`, `infra/reglament/dns-resilience.{service,timer}`,
  `infra/plane/proxy/Caddyfile`, `infra/plane/docker-compose.yml`, tgbridge `src/dsh/{api,client}.js`
  + тест, `docs/dns-resilience.md`; не PR, не влит.
- Счётчики уже починены: портал читает ledger, `deriveState`, `status.json`, страж
  `scripts/counters-guard.mjs`; не ломать.
## План
1. Прочитать `docs/dns-resilience.md` черновика и инциденты 475; отделить безопасное.
2. Новый PR на свежем `origin/main`: только read-only аудит + `--check` + тесты; Caddy/ tgbridge/compose/timer не включать.
3. Проверки/ревью/стражи, автомерж, ledger, handoff; затем отдельный staging-шаг.
Портал: `portal-sync --check`; страница «Долги» — ledger-канон.
## Проверки
- `node scripts/counters-guard.mjs --check`; `pr-ready`; тесты аудита; `--check` без сети.
## Сомнения
- Caddy/tgbridge/таймер — T3-риск (прод/прокси/сеть): staging + тихое окно, не в этот PR.
## Публикация
нет
## Дифф: нет (handoff)
## Долги
- нет
проверено: агент, подготовлено по итогам сессии счётчиков, 2026-12-21
Простыми словами: следующая сессия сначала делает безопасный аудит 475, опасные хвосты — после стенда и «да».
