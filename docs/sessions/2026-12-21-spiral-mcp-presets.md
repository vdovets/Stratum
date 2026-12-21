---
topic: Spiral UI E6.14: тумблеры MCP-шлюза и пресет «Почта-Календарь»
branch: docs/mcp-presets-live-record-21
worktree: .worktrees/mcp-presets-live-record
pr: #1149
status: выложено
state: archived
last-touched: 2026-12-21
date: 2026-12-21
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — E6.14 закрыт: шлюз и Spiral UI 0.10.5 в live, 5 пресетов
долгов заведено: 1 / в очередь: 0
---
# Spiral UI E6.14 — 2026-12-21
## Цель и контракт
Закрыть E6.14: тумблеры только управляемых серверов MCP-шлюза (без смены схемы шлюза и prefix-кэша), пресеты «Админ/Почта-Календарь/Планер/Разработчик/Без MCP» с MCP внутри пресета, кнопка новой сессии с предупреждением о кэше, падение сервера не блокирует, секреты только на шлюзе.
## План (статусы)
1. Шлюз — сделан и в live: `infra/spiral-home/gateway/index.mjs` — `GET/POST /admin/servers` (только серверы конфига; чужие/не-boolean → 400), выключенный сервер «выключен» в `mcp_servers`/`mcp_tools`, `mcp_call` — ошибка; падение upstream не блокирует; тесты 9/9.
2. Spiral UI 0.10.5 — сделано и в live: `mcp-servers.mjs`, маршруты `/api/stratum-spiral-home/mcp-servers` и `/mcp/toggle`, блок «Твики → MCP-серверы шлюза» (3 мета-инструмента/≈174 токена, prefix-кэш не сбрасывается, настройка до рестарта шлюза); тесты 95/95.
3. Пресеты — сделано и в live: `presets/mail.patch.yml` («Почта-Календарь», id mail, order 25, MCP-шлюз); 5 пресетов: minimum (он же «Без MCP»), admin, mail, planner (MCP), developer (без MCP); тесты 12/12.
4. Выкладка 21.12 — PR https://github.com/vdovets/Stratum/pull/1149 (squash 31929fb2); бэкапы `.cache/backups/20261221-spiral-gateway-0114/gateway-index.mjs` и `.cache/backups/20261221-spiral-home-0105/spiral-home`; шлюз перезапущен скриптом (ok:true, ts 15:30:06Z, `gateway-check ok { tools: 3, servers: 9 }`); пресеты применены (`--check` актуально, 5); DSH 0.10.5 (ok:true, ts 15:32:01Z, pub 401).
5. Живая проверка — verify-spiral-0105 ok (presets 5, gatewayServers 9, gatewayTools 3, tiers 38475/57982/73417); `/state` 0.10.5, presets `[minimum,admin,mail,planner,developer]`; `/mcp-servers` 9; toggle `search` off→on: «выключен», `mcp_call` — ошибка, затем enabled:true; `token-report --schema`: 12 инструментов ≈3.9k токенов (MCP 0 в standard; в пресетах admin/mail/planner — 3 мета-инструмента шлюза).
6. Следующий шаг — E6.15 Deferred loading для DeepSeek Flash (эксперимент); план: current E6.15, next E6.16.
7. Итог сессии: ИИ/математика — классификация серверов/ошибок, схема шлюза, тесты и замеры; без ИИ — скрипты, рестарт, проверки и замер `token-report --schema`.
8. Портал: docs/portal/plugins.md и docs/portal/mcp.md — live-факты E6.14; `portal-sync --check`.
## Проверки
`node --test infra/spiral-home/test/*.test.mjs` 95/95; `scripts/dsh-spiral-gateway-restart.test.mjs` 4/4; `scripts/dsh-profile-presets.test.mjs` + `preset-report.test.mjs` 12/12; `preset-report --check` 5; check-session-card/sessions-index/inventory/portal-sync/counters-guard — перед PR; точка сборки: инвентарь и индекс пересобраны.
## Сомнения
Тумблеры живут в памяти шлюза до рестарта (P3 в backlog; UI предупреждает); `/admin/servers` только во внутренней сети proxy_net, секретов не отдаёт; рестарт шлюза не трогал конфиг/секреты; `mail` совпадает по набору MCP-инструментов с admin/planner (3 мета-инструмента шлюза).
## Публикация
31929fb2
## Дифф
`infra/spiral-home/*` (0.10.5, gateway, presets, tests), `scripts/dsh-spiral-gateway-restart.*`, `scripts/dsh-gateway-check.mjs`, `scripts/dsh-profile-presets.mjs`, docs/portal/*, docs/dsh-plugins.md, docs/admin-scripts.md, docs/experiments/tool-presets.md, docs/history/2026-12-21-spiral-mcp-presets.md, docs/program/plan.json, docs/spiral-ui-plan.md.
## Долги
- решён: E6.14 — PR https://github.com/vdovets/Stratum/pull/1149 (merge 31929fb2), живая выкладка и проверка 2026-12-21; проверено 2026-12-21 (docs/history/2026-12-21-spiral-mcp-presets.md).
Простыми словами: E6.14 закрыт — MCP-серверы шлюза включаются и выключаются тумблерами в Spiral UI без смены схемы и кэша, добавлен пресет «Почта-Календарь», всё проверено в live.
Без ИИ: тесты, каталоги, рестарт шлюза, проверки, инвентарь и портал — скриптами; ИИ — код тумблеров, UI и тексты.
