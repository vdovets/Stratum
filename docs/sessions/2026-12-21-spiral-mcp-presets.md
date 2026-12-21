---
topic: Spiral UI E6.14: тумблеры MCP-шлюза и пресет «Почта-Календарь»
branch: feat/spiral-mcp-presets-21
worktree: .worktrees/spiral-mcp-presets-21
pr: —
status: в работе
state: active
last-touched: 2026-12-21
date: 2026-12-21
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — тумблеры управляемых серверов шлюза в Spiral UI 0.10.5, пресет mail, live после выкладки
долгов заведено: 1 / в очередь: 0
---
# Spiral UI E6.14 — 2026-12-21
## Цель и контракт
Закрыть E6.14: тумблеры только управляемых серверов MCP-шлюза (без смены схемы шлюза и prefix-кэша), пресеты «Админ/Почта-Календарь/Планер/Разработчик/Без MCP» с MCP внутри пресета, кнопка новой сессии с предупреждением о кэше, падение сервера не блокирует, секреты только на шлюзе.
## План (статусы)
1. Шлюз — сделан: `infra/spiral-home/gateway/index.mjs` — `GET/POST /admin/servers` (только серверы конфига; чужие/не-boolean → 400), выключенный сервер «выключен» в `mcp_servers`/`mcp_tools`, `mcp_call` — ошибка; падение upstream не блокирует; тесты 9/9 (включая `gateway-toggles.test.mjs`).
2. Spiral UI 0.10.5 — сделан: модуль `mcp-servers.mjs` (прокси, ошибки шлюза не бросают), маршруты `/api/stratum-spiral-home/mcp-servers` и `/mcp/toggle`, блок «Твики → MCP-серверы шлюза» с предупреждением: 3 мета-инструмента/≈174 токена, prefix-кэш не сбрасывается, настройка до рестарта шлюза; тесты 95/95 (+прокси 3/3).
3. Пресеты — сделан: `presets/mail.patch.yml` («Почта-Календарь», id mail, order 25, MCP-шлюз); 5 пресетов: minimum (он же «Без MCP»), admin, mail, planner (MCP), developer (без MCP); `dsh-profile-presets.mjs` ORDER, README, `catalog.json`, тесты 12/12.
4. Выкладка — сделан скрипт: `scripts/dsh-spiral-gateway-restart.sh` (бэкап обязателен, синтаксис, restart, verify, авто-откат) + `scripts/dsh-gateway-check.mjs`; тест 4/4; живой шаг — после мержа PR: бэкап `gateway-index.mjs`, pull, gateway-restart, `dsh-profile-presets.mjs --apply`, рестарт DSH 0.10.5 с verify.
5. Документы — docs/portal/mcp.md, docs/portal/plugins.md, docs/dsh-plugins.md, docs/admin-scripts.md, docs/experiments/tool-presets.md, docs/history/2026-12-21-spiral-mcp-presets.md, plan.json, backlog P3.
6. Следующий шаг — E6.15 Deferred loading для DeepSeek Flash (эксперимент); E6.16, E6.21 и др. по плану.
7. Итог сессии: ИИ/математика — классификация серверов/ошибок, схема шлюза, тесты и замеры; без ИИ — скрипты, рестарт, проверки и замер `token-report --schema`.
8. Портал: docs/portal/mcp.md и docs/portal/plugins.md обновлены (pre-live); после live — отметка live; portal-sync --check.
## Проверки
`node --test infra/spiral-home/test/*.test.mjs` — 95/95; `node --test scripts/dsh-spiral-gateway-restart.test.mjs` — 4/4; `node --test scripts/dsh-profile-presets.test.mjs scripts/preset-report.test.mjs` — 12/12; `preset-report --check` — 5; `admin-scripts-catalog --check`, `scripts-catalog --check`; точка сборки: инвентарь/индекс/counters-guard/portal-sync/check-session-card.
## Сомнения
Тумблеры живут в памяти шлюза до рестарта (P3 в backlog; UI предупреждает); `/admin/servers` доступен только во внутренней сети proxy_net, секретов не отдаёт; рестарт шлюза меняет только код репозитория (конфиг/секреты не тронуты); `preset/mail` разделяет назначение, но набор MCP-инструментов совпадает с admin/planner (3 мета-инструмента шлюза).
## Публикация
нет
## Дифф
`infra/spiral-home/{gateway/index.mjs,mcp-servers.mjs,index.js,client.js,README.md,CHANGELOG.md,package.json,presets/*,test/*}`, `scripts/dsh-spiral-gateway-restart.{sh,test.mjs}`, `scripts/dsh-gateway-check.mjs`, `scripts/dsh-profile-presets.mjs`, docs, `.github/workflows/plugins-ci.yml`.
## Долги
- решён: E6.14 код/тесты/доки готовы в PR; проверено 2026-12-21 (docs/history/2026-12-21-spiral-mcp-presets.md).
- допущение: живая выкладка (gateway-restart, пресеты, DSH 0.10.5) — после мержа PR скриптами с бэкапами и verify (2026-12-21).
Простыми словами: E6.14 готов в PR — MCP-серверы шлюза теперь можно включать и выключать тумблерами в Spiral UI, схема шлюза и кэш не меняются, добавлен пресет «Почта-Календарь»; живая выкладка после мержа.
Без ИИ: тесты, каталоги, страж-события, инвентарь и портал — скриптами; ИИ — код тумблеров, UI и тексты.
