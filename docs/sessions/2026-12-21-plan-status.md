---
topic: Фикс статусов E6.14–E6.21 в plan.json
branch: docs/e6-plan-status-21
worktree: .worktrees/plan-status-close
pr: #1165
status: выложено
state: archived
last-touched: 2026-12-21
date: 2026-12-21
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — статусы E6.14–E6.21 done, current E6.22, next —, program-check чист
долгов заведено: 0 / в очереди: 0
---
# Фикс статусов plan.json — 2026-12-21
## Цель и контракт
Исправить план: E6.14–E6.21 фактически закрыты (live/PR), но в plan.json остались todo из-за пропущенного вызова walk() в патч-скриптах; E6.22 done, current E6.22, next —; E6.2 doing/E6.3/E6.4 todo/E6.10 blocked/E2.4 doing — вне текущей цели.
## Сделано
- `docs/program/plan.json`: E6.14–E6.21 status done + краткие live-факты в summary + updated 2026-12-21; E6.22 done; current E6.22; next —; pulse.next — E6-план закрыт, перечислены остальные открытые пункты (E6.2 doing, E6.3/E6.4 todo, E6.10 blocked, E2.4 doing).
- Факты: E6.14 PR #1149, E6.15 #1151, E6.16 #1153, E6.17 #1155/#1156, E6.18 #1157/#1158, E6.19 #1159/#1160, E6.20 #1161/#1162, E6.21 #1163/#1164, E6.22 #1145; live-факты E6.19–E6.21 в pulse и history.
- Проверено: `node scripts/program-check.mjs` — «карта программы: чисто»; statuses all done (перебором); check-session-card/links/структура/секреты — зелёные.
- Причина инцидента: в патч-скриптах e619/e620/e621 walk() объявлялся, но не вызывался, поэтому менялись только current/next/pulse; статусы и summary оставались старыми. В этом фиксе walk(pj) вызван явно, проверка перебором подтверждает done.
## Проверки
`node scripts/program-check.mjs`; `node scripts/check-session-card.mjs --all`; `node scripts/links-check.mjs`; `node scripts/check-docs-structure.mjs --check`; `bash scripts/check-secrets.sh`; перебор статусов E6.14–E6.22 = done.
## Сомнения
E6-план закрыт, но в общем плане остаются E6.2 (doing), E6.3/E6.4 (todo), E6.10 (blocked), E2.4 (doing) — они вне цели «E6.22 live (0.10.3 + снятие обёрток) и далее E6.13 шаг 2» и не входили в этот длинный проход; не выдаём их за сделанные.
## Live
PR https://github.com/vdovets/Stratum/pull/1165 влит: squash `7a7f480d`; статусы E6.14–E6.21 done, current E6.22, next —; program-check чисто; карточка закрыта 21.12.

## Публикация
7a7f480d
## Дифф
docs/program/plan.json, docs/sessions/2026-12-21-plan-status.md, docs/sessions/active.md, docs/recon/inventory.json, docs/recon/inventory-report.md
## Долги
- нет; проверено: агент 2026-12-21, program-check + перебор статусов E6.14–E6.22 = done, карточки/ссылки/структура/секреты.
Простыми словами: план снова показывает правду — E6.14–E6.22 закрыты, следующий пункт E6 отсутствует; причина старой ошибки (забытый вызов walk) записана в карточке.
Без ИИ: сверка статусов и summary, program-check, карточка и PR — скриптами (0 токенов модели).
