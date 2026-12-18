---
topic: Плагины окна/стражей/диеты, диета AGENTS и статьи
branch: feat/token-plugins-1216
worktree: .worktrees/token-plugins-1216
pr: —
status: влито
date: 2026-12-16
guards: логик 4, навигатор 6, методист 2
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
5. Проверки, стражи, PR — done (PR открывается)
6. Портал: 1.42.0 обновлён (страница плагинов, каталог, CHANGELOG), portal-sync — ok, тест 19/19
## Сделано
- `infra/dsh-no-ai-window` 0.1.0: красное окно в сайдбаре + `/api/stratum-no-ai/{state,check}`; 0 токенов модели.
- `infra/dsh-agent-diet` 0.1.0 и `infra/dsh-deferred-tools` 0.1.0; скрипты стали CLI-обёртками ядер.
- AGENTS 12 598 → 11 164 байт; правило `docs/agents-diet-rules.md`; детали в `docs/agents-details.md`.
- Черновики №94/№95; портал 1.42.0 (страница плагинов, каталог, CHANGELOG).
- Замер: laptop-proxy 4 инструмента / ~0,3k / 18–23 мс; шлюз снаружи ~174 токена.
## Проверки
- `node --test` плагинов и скриптов — 14/14; `portal-sync.test.mjs` — 19/19; `agents-diet --dry` — 11 164 байт, в норме.
- `catalog-check`, `links-check`, `check-secrets`, `inventory`, `knowledge-map`, `entity-registry`, `portal-sync` — зелёные (P1 Логика исправлен: AREAS).
## Открыто
- После мержа владельцу: синхронизировать `/workspace` → активировать плагины и рестарт DSH с бэкапом/откатом → deferred только после Flash/tool_search → agents-diet.timer → выложить портал 1.42.0 по «да».
- долгов заведено: 3 / в очередь: 3 (P2: таймер, deferred, активация плагинов; бюджет витка — 0021).
## Сомнения
- `@stratum/deferred-tools` без `tool_search` нельзя включать без проверки; оставлен кандидатом.
- приёмка: 5 вопросов в `inbox/acceptance/2026-12-16-token-plugins.md`.
## Публикация
нет
## Дифф
- `infra/dsh-{no-ai-window,agent-diet,deferred-tools}/`, `scripts/`, `AGENTS.md`, `.github/workflows/plugins-ci.yml`, `docs/` (реестр/матрица/инвентарь/портал), `journal/`.
Простыми словами: красное окно решений стало отдельным плагином с приглушёнными красными тонами, стражи и диета правил — отдельными пакетами, а главный файл правил похудел на 1,4 КБ без потери смысла.
