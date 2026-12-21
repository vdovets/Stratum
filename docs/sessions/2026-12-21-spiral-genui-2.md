---
topic: Spiral UI E6.13 шаг 2: персональный GenUI-тир сессии
branch: feat/spiral-genui-2
worktree: .worktrees/spiral-genui-2
pr: —
status: в работе
state: active
last-touched: 2026-12-21
date: 2026-12-21
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — персональный тир сессии + UI 0.10.4, live после выкладки
долгов заведено: 1 / в очередь: 0
---
# Spiral UI E6.13 шаг 2 — 2026-12-21
## Цель и контракт
Добавить персональный GenUI-тир (Off/Mini/Standard/Plus/как глобально) для сессии отдельным плагином @stratum/genui-session без изменения рендерера dsh-genui; в Spiral UI — выбор сессии и тира, подтверждение, предупреждение о сбросе prefix-кэша, аудит; live — после мержа PR и выкладки с бэкапом.
## План (статусы)
1. Плагин — сделан: `infra/dsh-genui-session` (index.js, cordis.patch.yml, package.json, CHANGELOG.md), хук `system-prompt/assemble`, извлечение текстов тиров из dsh-genui с fallback, хранилище `var/spiral/genui-sessions.json`, аудит `genui-sessions.jsonl`, маршруты `/api/stratum-genui-session/{state,set}` (`confirm: true`); 5 тестов.
2. Spiral UI 0.10.4 — сделан: в «Твики» блок «GenUI-тир для сессии» (список сессий из session/list, Off/Mini/Standard/Plus/Как глобально, подтверждение, предупреждение о кэше); 90/90 тестов.
3. Установщик — сделан: `scripts/dsh-genui-session-install.mjs` (бэкап → dsh plugin add link → dependency+bundles+симлинк → dump-config → авто-откат); тест 2/2.
4. Документы — docs/dsh-plugins.md, docs/portal/plugins.md, docs/admin-scripts.md, docs/history/2026-12-21-spiral-genui-session.md, plan.json, backlog P3.
5. Live — после мержа PR: `node scripts/dsh-genui-session-install.mjs --apply <stamp>`, выкладка Spiral UI 0.10.4 (бэкап/рестарт с verify), проверка API и UI; откат `--rollback <stamp>`.
6. Следующий шаг — E6.14 MCP-шлюз.
7. Итог сессии: ИИ/математика — персональный тир, извлечение текстов, подтверждение/аудит; без ИИ тесты и выкладка.
8. Портал: docs/portal/plugins.md обновлён (pre-live); после live — отметка live; `portal-sync --check`.
## Проверки
`node --test infra/spiral-home/test/*.test.mjs` — 90/90; `node --test infra/dsh-genui-session/test/*.test.mjs` — 5/5; `node --test scripts/dsh-genui-session-install.test.mjs` — 2/2; `node --test scripts/dsh-remove-spiral-wrappers.test.mjs` — 2/2; `plugin-versions --check`; точка сборки: инвентарь/индекс/каталоги/portal-sync/counters-guard — перед PR.
## Сомнения
Тексты тиров извлекаются из внутреннего apply `dsh-genui` (хрупко к обновлению — P3 в бэклоге; при сбое глобальный тир, Off работает всегда); живая выкладка меняет профиль (только скриптом с бэкапом/откатом) и требует рестарта; рендерер не тронут.
## Публикация
нет
## Дифф
`infra/dsh-genui-session/*`, `infra/spiral-home/{client.js,index.js,package.json,CHANGELOG.md,test/*}`, `scripts/dsh-genui-session-install.{mjs,test.mjs}`, docs.
## Долги
- решён: E6.13 шаг 2 — плагин, UI и установщик готовы в PR; проверено 2026-12-21 (docs/history/2026-12-21-spiral-genui-session.md).
- допущение: live-выкладка (установка @stratum/genui-session и Spiral UI 0.10.4) — сразу после мержа PR скриптом с бэкапом и рестартом (2026-12-21).
Простыми словами: у сессии теперь может быть свой GenUI-тир, а не только общий; в Spiral UI можно выбрать сессию, тир и подтвердить, сброс кэша предупреждается и пишется в журнал.
Без ИИ: тесты, установщик, инвентарь и портал — скриптами; ИИ — только код хука, UI и тексты.
