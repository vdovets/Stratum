---
topic: Плагины окна/стражей/диеты, диета AGENTS и статьи
branch: feat/token-plugins-1216
worktree: .worktrees/token-plugins-1216
pr: —
status: в работе
date: 2026-12-16
guards: pending
---
# Сессия 2026-12-16 — плагины экономии токенов
## Цель и контракт
Цель: отдельные плагины красного окна, диеты AGENTS и deferred, диета правил, замеры тоннеля/минимума, статьи в копилку.
Контракт: плагины и тесты зелёные, AGENTS похудел по правилу, статьи №94–95 в очереди, портал/portal-sync зелёные; активация/рестарт — после синхронизации /workspace.
## План
1. Контекст, PR #907 влит, портал 1.41.1, замеры тоннеля — done
2. Плагины no-ai-window, agent-diet, deferred-tools — done
3. Диета AGENTS и правило размещения — done
4. Статьи №94–95 — done
5. Проверки, стражи, PR — pending
6. Портал: 1.42.0 обновлён (страница плагинов, каталог, CHANGELOG), portal-sync — pending
## Сделано
- `infra/dsh-no-ai-window` 0.1.0: красное окно в сайдбаре + `/api/stratum-no-ai/{state,check}`; 0 токенов модели.
- `infra/dsh-agent-diet` 0.1.0 и `infra/dsh-deferred-tools` 0.1.0; скрипты стали CLI-обёртками ядер.
- AGENTS 12 598 → 11 164 байт; правило `docs/agents-diet-rules.md`; детали в `docs/agents-details.md`.
- Черновики №94/№95; портал 1.42.0 (страница плагинов, каталог, CHANGELOG).
- Замер: laptop-proxy 4 инструмента / ~0,3k / 18–23 мс; шлюз снаружи ~174 токена.
## Проверки
- `node --test` плагинов и скриптов — 14/14; `agents-diet --dry` — 11 164 байт, в норме.
- `catalog-check`, `links-check`, `check-secrets`, `inventory`, `knowledge-map`, `portal-sync` — перед PR.
## Открыто
- Активация плагинов, включение deferred (после tool_search/теста Flash) и рестарт DSH с бэкапом — после синхронизации /workspace.
- долгов заведено: 2 / в очередь: 2 (бюджет витка — 0021).
## Сомнения
- `@stratum/deferred-tools` без `tool_search` нельзя включать без проверки; оставлен кандидатом.
- приёмка: 5 вопросов в `inbox/acceptance/2026-12-16-token-plugins.md`.
## Публикация
нет
## Дифф
- `infra/dsh-{no-ai-window,agent-diet,deferred-tools}/`, `scripts/`, `AGENTS.md`, `docs/`, `journal/`.
Простыми словами: красное окно решений стало отдельным плагином с приглушёнными красными тонами, стражи и диета правил — отдельными пакетами, а главный файл правил похудел на 1,4 КБ без потери смысла.
