---
topic: Маячки — механика по второму мнению
branch: docs/beacons-mechanics-1
branches: [fix/beacons-debts-1, docs/beacons-visible-1]
worktree: .worktrees/beacons-mechanics-1
session: session-3eb95055-dfdb-4463-ac32-03c0666e782b
date: 2026-12-14
guards: логик 5, навигатор 5, методист 1
prs: [792, 795, 796, 799]
pr: —
status: в работе
---
## Цель
Механика маячков уточнена по второму мнению: возможность, два знака раздельно, гашение, порог Уилсона.
## Контракт
Готово, когда в `docs/spiral/beacons.md` и `docs/prompts/beacons-1.md` закреплены возможность, два знака, гашение, порог и петля/P1; устав и `AGENTS.md` не трогаем, порог согласован 14.12.
## План
1) приёмка до кода — done; 2) `beacons.md` — done; 3) промт `beacons-1` — done; 4) README и карточка — done; 5) стражи, проверки, PR — in-progress; 6) портал — исходники 1.38.1 обновлены, CI на PR, выкладка после мержа.
## Сделано
- `docs/spiral/beacons.md`: служебные поля (`exposure`, `repeat`, `status`, `reason`, `applied_at`, `answer_version`, `expires`), «возможность была, повтора нет», раздельный счёт двух знаков, гашение/мера, Уилсон и условия порога, P1 отдельным маршрутом, слияние ключей, затухание цены.
- `docs/prompts/beacons-1.md`: поля, CLI `add`, `report`, тесты и раздел «Согласовано с владельцем 14.12» обновлены под новые правила.
- `docs/spiral/README.md` и `docs/portal/spiral.md` — краткое описание и новый черновик порога; `docs/portal/build.py` — 1.38.1, `CHANGELOG.md`.
## Проверки
- `node scripts/links-check.mjs` — чисто; `node scripts/portal-lint.mjs` — чисто; `bash scripts/check-secrets.sh --all` — чисто; `node scripts/knowledge-map.mjs --check` — 268/268; `portal-sync` до коммита — «продуктовых правок нет» (не покрывает незакоммиченные `docs/portal` — S-2026-12-0109), после коммита — см. прогон; `node scripts/check-docs-structure.mjs --quiet` — ок; `node scripts/check-session-card.mjs` — зелёный; портал CI — после PR; числа: прогон 17:15 МСК.
## Открыто
- долгов заведено: 1 / в очередь: 0 — S-2026-12-0109 (P2 tooling, повтор S-2026-12-0091).
## Сомнения
- нижняя граница Уилсона и «2–3 подтверждённых повтора для факта» остаются черновиком L3; точное число не захардкожено.
- приёмка: 8 вопросов, написаны до кода — `inbox/acceptance/2026-12-14-beacons-mechanics.md`.
## Публикация
нет
## Дифф
`docs/spiral/beacons.md`, `docs/prompts/beacons-1.md`, `docs/spiral/README.md`, `docs/portal/spiral.md`, `docs/portal/build.py`, `docs/portal/CHANGELOG.md`, `docs/spiral/incidents/2026-12.jsonl`, `docs/sessions/2026-12-14-beacons-debts.md`, `active.md`.
Простыми словами: механика маячков стала конкретной — что считать повтором, как считать доли и почему нельзя складывать доставку с памятью.
