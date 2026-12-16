---
topic: автообновление карт портала (инструменты, правила, каталог админ-скриптов)
branch: feat/maps-auto-refresh-1216
worktree: .worktrees/maps-auto-refresh-1216
pr: —
status: в работе
date: 2026-12-16
guards: логик 1, навигатор 1, методист 1
---
# Сессия 2026-12-16 — автообновление карт портала
## Цель и контракт
Цель: карты инструментов, правил и каталог админ-скриптов обновляются без ручного `--write` — при выкладке и ежедневным таймером analytics-refresh.
Контракт: `scripts/maps-sync.mjs` (`--check`/`--write`) + тест; выкладка пересобирает карты в архиве origin/main; таймер включает их в PR/деплой; 0 токенов, без кнопок.
## План
1. main и session-claim, PR #931 влит и портал 1.43.0 выложен — done
2. maps-sync + тест — done
3. выкладка и analytics-refresh пересобирают карты — done
4. точка сборки: поставлено на инвентаризацию — сущности/страницы/файлы внесены в реестр и снимок, `node scripts/inventory.mjs --check` зелёный — done
5. портал core: страница под изменение обновлена, проверка зелёная — done
6. карточка, приёмка, PR #935, one-gate, ревью — в работе
## Сделано
- `scripts/maps-sync.mjs`: tools-map + admin-scripts-catalog + rules-map (`--check`/`--write`); тест 3/3.
- `scripts/deploy-tgbridge.sh`: перед сборкой портала в PBUILD вызывает `maps-sync --write`.
- `scripts/analytics-refresh-run.sh`: `maps-sync --write`, изменения карт в PR и деплое.
- `docs/tools/registry.json` (16), `docs/admin-scripts.md` (21), `AGENTS.md`, `docs/tasks/registry.json`, `docs/portal/README.md`, CHANGELOG, build.py 1.43.1.
## Проверки
- node --test scripts/maps-sync.test.mjs scripts/tools-map.test.mjs scripts/admin-scripts-catalog.test.mjs scripts/rules-map.test.mjs — 13/13; maps-sync --check; bash -n.
- check-secrets (до коммита), one-gate 14/14, pr-ready — зелёные; bash -n; maps-sync --check 3/3.
## Открыто
- PR и merge; выкладка портала 1.43.1 — после «да» владельца.
- долгов заведено: 0 / в очередь: 0.
## Сомнения
- если maps-sync отсутствует в origin/main, шаг выкладки пропускается (fail-safe для старого main).
- приёмка: 0 вопросов, носитель inbox/acceptance/2026-12-16-maps-auto-refresh-1216.md (до кода).
## Публикация
нет
## Дифф
- scripts/maps-sync.mjs, scripts/maps-sync.test.mjs, scripts/deploy-tgbridge.sh, scripts/analytics-refresh-run.sh, AGENTS.md, docs/admin-scripts.md, docs/tools/registry.json, docs/portal/, docs/tasks/registry.json, docs/sessions/, docs/history/, docs/recon/.
Простыми словами: карты портала теперь пересобираются сами при выкладке и ежедневно по таймеру, ручной шаг не нужен.
