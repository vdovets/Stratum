---
topic: Handoff 21.12: страж сессий в Диспетчерской (0.10.2) — рестарт, хотелки, парковки
branch: docs/handoff-final-21
worktree: .worktrees/handoff-final-21
pr: #1142, #1143
status: выложено
state: archived
last-touched: 2026-12-21
date: 2026-12-21
guards: логик 5, навигатор 5, методист 3
приёмка: 0 вопросов — правки по handoff, карточкам и таймеру стража
долгов заведено: 2 / в очередь: 0
---
# Handoff 2026-12-21 — страж, хотелки, парковки (сессия)
## Цель и контракт
Включить 0.10.2 в live (блок «Страж сессий»), выполнить хотелки (кольцо в строку, полоска handoff) и разобрать 14 parked-карточек; контракт: live-изменения только скриптами и после «да», заключение T3 по хотелкам — до кода.
## План (статусы)
1. «Да» → рестарт 0.10.2 — сделано: статус ok, verify ok, pub 401.
2. Блок «Страж сессий» — API `/dispatcher`: `watchdog.present=true`; снимок обновлён, `alerts: []`.
3. Хотелки — ADR-lite `docs/decisions/2026-12-21-handoff-indicator.md` (T3, второе мнение в `/workspace/inbox/`); `@stratum/session-handoff` 0.2.4: кольцо+полоска в одной строке, «пора переносить» только на пороге с причиной, порог 400k для окна ≥500k; тесты 11/11.
4. Parked-карточки — 11 закрыты, 3 живых (память Hit@1, P2 475, E6.22 хвост) — `docs/sessions/2026-12-21-parked-review.md`.
5. Live 0.2.4 — сделано: PR https://github.com/vdovets/Stratum/pull/1142 (merge ca276bae), install 20261221-handoff-024, рестарт verify ok; API state: verdict=nudge, reason=window-tokens-nudge, thresholdPct=38.
6. Таймер session-watchdog (5 мин) — сделано: PR https://github.com/vdovets/Stratum/pull/1143 (merge 64b0557d), установлен `scripts/install-session-watchdog-timer.sh --apply` (бэкап 20261221-153456-session-watchdog), enabled/active, ExecMainStatus=0, снимок свежий, `/dispatcher` → `watchdog.stale=false`.
7. Итог сессии: ИИ/математика (анализ без ИИ) — анализ зависания `inbox/session-hangs-analysis-2026-12-21.md` §4, обзор `docs/history/2026-12-21-session-ai-review-sessiondc88d.md`.
8. Портал: `docs/portal/plugins.md`, `docs/admin-scripts.md`, `docs/tasks/registry.json` обновлены; `portal-sync --check` зелёный.
## Проверки
`node --test infra/dsh-session-handoff/test/*.test.mjs` — 11/11; `check-session-card --all`, `sessions-index --check`, `portal-sync --check` зелёные; точка сборки: поставлено на инвентаризацию (`inventory --write` → `inventory --check` перед PR); `bash -n scripts/install-session-watchdog-timer.sh`.
## Сомнения
Порог 400k для 1M — эвристика; стражи (5/5/3) прогонялись до добавления таймера — таймер по «да» и проверен smoke (enabled/active, снимок свежий).
## Публикация
64b0557d
## Дифф
`infra/reglament/session-watchdog.{service,timer}`, `scripts/install-session-watchdog-timer.sh`, `docs/tasks/registry.json`, `docs/admin-scripts.md`, `docs/portal/plugins.md`, `docs/history/2026-12-21-session-watchdog-timer.md`, `docs/sessions/*`.
## Долги
- решён: выкладка `@stratum/session-handoff` 0.2.4 и рестарт DSH — PR https://github.com/vdovets/Stratum/pull/1142 (merge ca276bae), install 20261221-handoff-024; проверено 2026-12-21.
- решён: таймер session-watchdog — PR https://github.com/vdovets/Stratum/pull/1143 (merge 64b0557d), установлен и проверен 21.12 (бэкап 20261221-153456-session-watchdog, `docs/history/2026-12-21-session-watchdog-timer.md`).
- допущение: заявки сессий пусты (`session-claim --list`), пересечение с `journal/2026-12-21-12` по `docs/sessions/active.md` — решить rebase при мерже (2026-12-21).
Простыми словами: 0.10.2 и 0.2.4 в live, страж чист и обновляется каждые 5 минут; 11 парковок закрыты, 3 живых — с триггером.
Без ИИ: рестарт, выкладки, таймер, тесты, проверки, инвентарь и карточки — скриптами; ИИ — суждение по хотелкам и тексты.
