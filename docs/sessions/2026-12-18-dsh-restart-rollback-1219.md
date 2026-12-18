---
topic: авто-откат Spiral UI при рестарте DSH — скрипт и тест (долг P3 1219)
branch: fix/spiral-restart-rollback-1219
worktree: .worktrees/spiral-rollback-1219
pr: "#1084"
date: 2026-12-18
last-touched: 2026-12-18
status: ждёт ревью
state: active
guards: логик 5, навигатор 7, методист 3
---
# Сессия 2026-12-18 — авто-откат Spiral UI при рестарте DSH
## Цель и контракт
Цель: проверить авто-откат Spiral UI при сбое после рестарта DSH (P3-долг 1219).
Контракт: при ошибке проверки скрипт восстанавливает 0.9.2 из бэкапа `20261218-spiral-home-093` и перезапускает DSH; тест в PR; live DSH без отдельного окна не трогаем.
- приёмка: 6 вопросов, написаны до кода; носитель inbox/acceptance/2026-12-18-dsh-restart-rollback-1219.md.
- долгов заведено: 0 / в очередь: 0
## План
1. Проверка state/health/плагинов после рестарта — done (verify ok, health 401, NPM 23/23, one-gate 0.1.2 state 200); скрипт `scripts/dsh-spiral-restart.sh` + тест — done (10/10, ревью и стражи P1/P2 исправлены; повторное ревью Spec P1 — контейнер лежит — исправлен)
2. Симуляция отката с реальным бэкапом 093 — done (0.9.3→0.9.2, diff identical, 2 restart)
3. ledger: закрыть старые строки про pwm3/one-gate/тихое окно — done (строки 410/438/449 → [x], факты 518–520)
4. итог сессии: ИИ/математика — done (финальный ответ)
5. Портал: `docs/admin-scripts.md` + maps-sync — done в PR (tools.md, 51 операция; live-портал — после мержа и выкладки по «да»)
## Сделано
- `scripts/dsh-spiral-restart.sh` — рестарт DSH с проверкой стража, verify и безопасным авто-откатом (tmp+mv; при лежащем контейнере откатный рестарт без стража — живых ходов нет); `scripts/dsh-spiral-restart.test.mjs` — 10 тестов (успех, откат, abort версии/стража/бэкапа, ожидание, неполный аргумент, контейнер лежит, сбой восстановления, /srv); CI-шаг.
- `docs/admin-scripts.md` + `docs/portal/tools.md`, `docs/scripts/registry.json`, строка в AGENTS.md и `docs/history/2026-12-18-spiral-093-portal-1471.md`; хост-копия скрипта и обёртка `.cache/dsh-restart-093.sh` (убраны пути снесённого worktree; verify-cmd обязателен).
- проверено после рестарта 16:54:44Z: state 0.9.3/noAi R-27/session-ai-review, health 401, NPM 23/23, one-gate 0.1.2 state 200; клиент 0.9.3 содержит «Без ИИ» и «Повторить» (economy/updates).
## Проверки
- `node --test scripts/dsh-spiral-restart.test.mjs` — 10/10; `bash -n` ok; `node /workspace/.cache/verify-spiral-093.mjs` — ok:true; `curl` public 401; NPM `--check` 23/23.
- Симуляция на хосте с реальным бэкапом `20261218-spiral-home-093` (временная копия live, подменные docker/curl, FAKE_VERIFY_EXIT=1): live_after 0.9.2, diff_vs_backup=identical, restarts=2, status rolled_back/rollback_ok=true; живой DSH не тронут.
## Дифф
- `scripts/dsh-spiral-restart.sh`, `scripts/dsh-spiral-restart.test.mjs`, `.github/workflows/plugins-ci.yml`, `docs/admin-scripts.md`, `docs/portal/tools.md`, `docs/scripts/registry.json`, `AGENTS.md`, `docs/history/2026-12-18-spiral-093-portal-1471.md`, `docs/sessions/active.md`, карточка.
## Сомнения
- нет; откат проверен симуляцией с реальным бэкапом без рестарта живого DSH.
## Публикация
c68ee6be
## Долги
- нет — проверено: агент, 2026-12-18, `node --test scripts/dsh-spiral-restart.test.mjs` и симуляция на хосте.
Простыми словами: при сбое после рестарта Spiral UI возвращается к 0.9.2 и DSH перезапускается, это проверено тестом и симуляцией.
Без ИИ: проверки — готовыми скриптами (verify, curl, npm --check, node --test), без модели.
