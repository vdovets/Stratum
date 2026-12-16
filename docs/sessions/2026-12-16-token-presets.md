---
topic: Экономия токенов — пресеты, вкладка, скиллы
branch: feat/token-presets-1216
worktree: .worktrees/token-presets-1216
prs: []
pr: '#894'
status: ждёт ревью
date: 2026-12-16
guards: логик 6, навигатор 5, методист 3
---
# Сессия: экономия токенов — хвост 4–8
## Цель и контракт
Цель: пресеты «Админ»/«Планер»/«Разработчик» с MCP только в них, вкладка «Твики → Пресеты» в Spiral Home, ленивые скиллы и токен-бюджет; готово, когда тесты, замеры и PR зелёные. Контракт: MCP-клиенты не в минимуме и разработчике; смена пресета — только новой сессией; секреты не в коде.
## План
1. Пресеты admin/planner/developer и замер каждого — done
2. Вкладка «Твики → Пресеты» и снимок Spiral Home — done
3. Ленивые скиллы и токен-бюджет контекста — done
4. Deferred Flash/Gemini, проверки, точка сборки — done
5. Портал: docs/portal/plugins.md обновлена, portal-sync зелёный — done
6. Handoff-ветка docs/handoff-ekonom-1216: карточка, стражи, PR — pending
## Сделано
- `presets/{admin,planner,developer}.patch.yml` + `catalog.json`: цены minimum 2586, admin/planner 2774, developer 5289 токенов; MCP-клиент (`spiral_gateway`) только в admin/planner; `preset-report --check` зелёный.
- Spiral Home 0.5.0: вкладка «Твики → Пресеты» (цена, состояние ростера, предупреждение о prefix-кэше, «Новая сессия в режиме X» → `uiWorkspace.startSession` с `agentPreset`); снимок отдаёт `presets`.
- Скиллы: 12 описаний сокращены (каталог 4004→2709 симв.); `context-budget.mjs --check` (AGENTS 3,8k + скиллы 0,2k + ядро ~11–12k + шлюз 188 ≈16,0k, оценка); CI-шаг добавлен.
- Deferred Flash ждёт ядра DSH; Gemini — `inbox/duty/ledger.md:310`; портал `docs/portal/plugins.md`, карта/реестр/инвентарь обновлены.
## Проверки
- `node --test infra/spiral-home/test/*.test.mjs` — 25/25; `scripts/check-session-card.test.mjs`, `inventory.test.mjs`, `recon-ids.test.mjs` — 20/20.
- `preset-report --check`, `context-budget --check`, `inventory --check`, `links-check`, `portal-sync --check --base origin/main` (страницы обновлены) — чисто; `check-secrets.sh --all` — чисто.
- `ui-review` Spiral Home «Твики»: кнопки/подписи/`aria-live` ок; вкусовое — цель 32px < 44px как у старых кнопок; P1 нет.
## Открыто
- Владелец: включить патчи в профиль/рестарт DSH и живой замер; Deferred Flash — ждёт ядра DSH; Gemini env/отзыв — владелец.
- долгов заведено: 2 / в очередь: 2 (P3 в docs/backlog.md).
## Сомнения
- Цены пресетов — оценка по tool-catalog DSH (JSON/4, Linux), не живой замер; каталог 4004→2709 симв. — замер журнала, токены по bytes/3.8.
- приёмка: 10 вопросов, написаны до кода (inbox/acceptance/2026-12-16-token-presets.md).
## Публикация
нет
## Дифф
- presets + Spiral Home + skills + scripts + docs.
Простыми словами: появились готовые режимы с ценой, кнопка новой сессии в нужном режиме и короткий каталог скиллов, чтобы не платить за лишний контекст.
