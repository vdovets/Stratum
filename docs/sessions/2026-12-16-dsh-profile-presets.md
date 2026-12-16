---
topic: пресеты Spiral Home в живой профиль DSH — скрипт вставки с бэкапом и откатом
branch: feat/dsh-profile-presets-1216
worktree: .worktrees/dsh-profile-presets-1216
pr: —
status: в работе
date: 2026-12-16
guards: pending
приёмка: 0 вопросов — решения владельца из handoff 16.12
долгов заведено: 0 / в очередь: 0
---
# Сессия 2026-12-16 — пресеты Spiral Home в живой профиль DSH
## Цель и контракт
Цель: вставить патчи 4 пресетов Spiral Home в живой `cordis.patch.yml` профиля web.
Контракт: `scripts/dsh-profile-presets.mjs` — `--check` dry-run, `--apply` (бэкап 600 →
запись → проверка YAML → авто-откат), `--rollback`; старый `preset-minimum` заменяется
без дубля, чужой YAML цел, рестарт DSH скрипт не делает. Тесты — `scripts/dsh-profile-presets.test.mjs`.
## План
1. Факты, скрипт, тесты, dry-run — done; 2. применить на профиле, рестарт по guard, замер — в работе; 3. доки/портал/инвентарь — в работе
## Сделано
- Скрипт: секции YAML, замена/вставка, YAML-проверка с `!!js`, бэкап `*.bak-presets-*` (600), tmp+rename.
- Тесты 8/8; шаг в `.github/workflows/plugins-ci.yml`; документация в `docs/experiments/tool-presets.md` и `infra/spiral-home/presets/README.md`.
## Проверки
- `node --test scripts/dsh-profile-presets.test.mjs` — 8/8
- `--check` на живом профиле: заменить `preset-minimum`, вставить `admin/planner/developer`; YAML разбирается; exit 1
- Прочее (portal-sync, pr-ready, code-review) — после правок
## Открыто
- Применение на живом профиле и рестарт DSH — скриптами (`--apply`, `dsh-restart-guard.mjs --apply`), затем `token-report --schema`.
- `docs/portal/plugins.md` занят соседней сессией (`session-d7d7a719…`) — строка о скрипте по договорённости.
## Сомнения
- `--check` = 1 при нужных изменениях (gate); откат не восстанавливает prefix-кэш.
## Публикация
нет
## Дифф
- `scripts/dsh-profile-presets.mjs`, `scripts/dsh-profile-presets.test.mjs`, `docs/experiments/tool-presets.md`, `infra/spiral-home/presets/README.md`, `.github/workflows/plugins-ci.yml`, карточка.
Простыми словами: скрипт проверяет и вставляет пресеты в профиль DSH с бэкапом и откатом; тесты и dry-run это подтверждают.
