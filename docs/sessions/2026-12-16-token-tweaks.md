---
topic: Твики экономии, окно перехода и диета AGENTS
branch: feat/token-tweaks-1216
worktree: .worktrees/opt-review-1216
pr: —
status: в работе
date: 2026-12-16
guards: pending
---
# Сессия 2026-12-16 — твики экономии
## Цель и контракт
Цель: внедрить галки ранней компакции/прунера/hot-list, окно перехода с handoff, AGENTS ≤8k/≤4k; проверить и влить.
Контракт: плагины отдельными пакетами, тесты, портал/реестр/матрица, живой замер после установки; откат с бэкапом.
## План
1. Контекст, ветка, заявка, идея диспетчера — done
2. Плагины token-tweaks, session-handoff, deferred 0.3.0 — done
3. AGENTS проекта/глобального, docs/backlog — done
4. Проверки, стражи, PR — in progress
5. Портал: страница плагинов 1.42.3 и portal-sync — done
## Сделано
- `@stratum/token-tweaks` 0.1.0: галки компакции 0.4/0.06, прунера 4096, hot-list; маршруты state/set; настройки var/token-tweaks.json.
- `@stratum/deferred-tools` 0.3.0: читает `deferSkill`/`deferSubagentFork`/`deferSubagent`/`deferWorkflow` на первом шаге новой сессии; skill/subagent_fork скрыты по умолчанию.
- `@stratum/session-handoff` 0.1.0: handoff ≤40 строк из лога и долгов, кнопка «Переоткрыть» с промтом через uiWorkspace.
- AGENTS: проект 11 164 → 7 916 байт; глобальный 6 653 → 2 660 байт; идея диспетчера — docs/backlog.md.
## Проверки
- `node --test` трёх пакетов — 13/13; `catalog-check`, `links-check`, `entity-registry`, `inventory`, `portal-sync` — перед PR.
## Открыто
- Установка новых плагинов и рестарт DSH с бэкапом/проверкой; авто-красное окно хуком — следующий слой.
- Приёмка: /workspace/inbox/acceptance/2026-12-16-token-tweaks.md.
- долгов заведено: 1 / в очередь: 1 (установка/рестарт; бюджет витка — 0021).
## Сомнения
- Компакция 0.4/0.06 и прунер 4096 — A/B на длинных сессиях после установки; галки позволяют откатить.
- Сессия handoff пишет в inbox корня; после синхронизации /workspace проверить путь.
## Публикация
нет
## Дифф
- `infra/dsh-{token-tweaks,session-handoff,deferred-tools}/`, `AGENTS.md`, `docs/`, `.github/workflows/plugins-ci.yml`, `scripts/portal-sync.mjs`.
Простыми словами: появились галки экономии (компакция, прунер, скрытие инструментов), окно перехода с автоматическим handoff и новый короткий AGENTS.
