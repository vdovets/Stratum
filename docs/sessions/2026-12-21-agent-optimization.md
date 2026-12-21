---
topic: Оптимизация правил, скилов и плагинов (P0–P2)
branch: fix/agents-skills-plugins-hardening-1
worktree: .worktrees/agents-skills-plugins-hardening-1
pr: "#1121 — влит d8f2b15"
status: влито
state: archived
last-touched: 2026-12-21
date: 2026-12-21
guards: не запускались (субагенты недоступны)
приёмка: 0 вопросов — жёсткий P0–P2 по прямому указанию владельца
долгов заведено: 6 / в очередь: 6
---
# Сессия 2026-12-21 — оптимизация правил, скилов и плагинов (P0–P2)
## Цель и контракт
Убрать поломки и дубли: скилы, один канон плана, ложные отказы guard'а, метрика окна; вырезать/свернуть дубли — остальное в долги.
## План
1. P0: goal-plan/zodchy + skills-check + preflight/pr-ready — готово.
2. P1: канон плана, goal-plan-check, vision-guard, control, no-ai-window — готово.
3. P2: disposed общих wrapper tools.definitions; долги на обёртки и версии.
Портал: `docs/portal/plugins.md`, `docs/portal/rules.md`.
## Проверки
- Тесты плана, скилов, плагинов — 141/141.
- `context-budget --check`; `skills-check`; `pr-ready`; `portal-sync`.
## Сомнения
- Живой профиль до рестарта DSH на старых модулях — активация в тихое окно.
## Публикация
нет
## Дифф
- .agents/skills, scripts, infra-плагины, docs.
## Долги
1. Свернуть плагины-обёртки в Spiral UI — перенесён: docs/sessions/2026-12-21-agent-optimization.md
2. Синхронизировать plugins-live с infra после мержа — перенесён: docs/sessions/2026-12-21-agent-optimization.md
3. Один источник версий плагинов — перенесён: docs/sessions/2026-12-21-agent-optimization.md
4. Строгий YAML-парсер скилов — перенесён: docs/sessions/2026-12-21-agent-optimization.md
5. Классификатор no-ai-window — перенесён: docs/sessions/2026-12-21-agent-optimization.md
6. Baseline старта сессии по пресету — перенесён: docs/sessions/2026-12-21-agent-optimization.md
проверено: агент, тесты и скрипты, 2026-12-21
Простыми словами: скилы снова грузятся, правило плана одно, защита не рубит чтение, окно не врёт про цену, дубли — в долгах.
