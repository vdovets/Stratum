---
topic: Стандарт цели и плана — видимый на каждом ходу
branch: docs/goal-plan-standard-1
worktree: .worktrees/goal-plan-standard-1
session: session-cc852837-403b-4c6e-bb1c-f94c2e9d29dc
branches: [docs/zodchy-mechanics-1]
pr: "#840"
status: ждёт ревью
date: 2026-12-15
guards: логик 5, навигатор 10, методист 7
---
# Сессия 2026-12-15 — стандарт цели и плана
## Цель и контракт
Цель: цель и план — обязательный стандарт каждого хода; готово, когда правило, скилл, аудит и гейт внедрены и проверены.
Контракт: глобальный `~/.dsh/AGENTS.md`, `AGENTS.md`, скилл, `goal-plan-check`, гейт `session-close` и страница портала; продукт не меняем.
## План и сделано
1. анализ логов — сделан: в 3 из 6 ходов нет goal/todo; 2. стандарт — зафиксирован; 3. правило/скилл/доки — сделаны; 4. аудит и тесты — 25/25; 5. портал — 1.39.1; PR — в работе.
## Проверки
- `node --test scripts/goal-plan-check.test.mjs scripts/install-global-goal-plan.test.mjs scripts/session-close.test.mjs` — 25/25.
- `node scripts/goal-plan-check.mjs --session cc852837` — 8 прямых ходов, 9 нарушений: ходы 2, 4, 5 без цели/плана и ход 7 без плана (историческое и прерванное; после стандарта — чисто).
- `links-check`, `portal-lint`, `registry-check`, `catalog-check`, `portal-map-check`, `knowledge-map --check` — чисто; сборка портала на хосте v1.39.1 и `test_portal.py` — 60 страниц.
## Открыто
- merge после PR #839 и выкладка портала — за владельцем; PR — в работе.
- долгов заведено: 3 / в очередь: 0.
## Сомнения
- исторические сессии до 15.12 аудит считает нарушением; гейт при закрытии старых сессий потребует `--allow-no-goal-plan`.
- приёмка: 3 требования владельца в чате (страница, гейт, глобальный стандарт), до/после: до правок.
## Публикация
нет
## Дифф
- `AGENTS.md`, `.agents/skills/goal-plan/SKILL.md`, `docs/plan-and-goal.md`, `docs/skills.md`.
- `scripts/goal-plan-check.mjs`, `scripts/goal-plan-check.test.mjs`, `scripts/session-close.mjs` (+ тест).
- `docs/portal/dsh.md`, `docs/portal/commands.md`, `docs/portal/build.py` (1.39.1), `CHANGELOG.md`; `docs/backlog.md`, `.github/workflows/plugins-ci.yml`.
Простыми словами: цель и план теперь видны на каждом ходу и проверяются машиной, а не памятью.
