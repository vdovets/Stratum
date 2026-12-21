---
topic: Таймер автоцен не пачкает docs/finance-prices.json без изменений
branch: fix/finance-prices-no-dirty-21
worktree: .worktrees/finance-prices-fix
pr: нет
status: выложено
state: archived
last-touched: 2026-12-21
date: 2026-12-21
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — при changed=0 прайс-файл не перезаписывается (только status), при изменении цен пишется; тесты
долгов заведено: 0 / в очереди: 0
---
# Таймер автоцен и чистый git — 2026-12-21
## Цель и контракт
Устранить побочный эффект: `finance-prices-update.mjs --apply` перезаписывал `docs/finance-prices.json` даже при `changed=0` (менялся только `lastSuccessAt`), из-за чего ежедневный таймер пачкал рабочее дерево. Теперь при `changed=0` пишется только `var/finance/prices-update-status.json`; при реальном изменении цен — и прайс-файл.
## Сделано
- `scripts/finance-prices-update.mjs`: условие записи `docs/finance-prices.json` — `Object.keys(fetched).length && next.changed.length`; статус пишется всегда (ok/checkedAt/lastSuccessAt/errors).
- `scripts/finance-prices-update.test.mjs`: новый тест с temp-root и fake fetch — при тех же ценах прайс-файл не меняется (bytes/checkedAt прежние), статус ok; при изменённой цене файл обновляется.
- Проверки: `node --test scripts/finance-prices-update.test.mjs` (4/4), остальные тесты без изменений; карточки/ссылки/структура/секреты зелёные.
- Эффект для live: таймер `finance-prices.timer` (08:10 МСК) при неизменных ценах больше не трогает tracked-файл; при смене цен обновит его (изменение видно в git и должно быть закоммичено отдельно или принято как факт изменения цен).
## Проверки
`node --test scripts/finance-prices-update.test.mjs`; `node --test scripts/finance-export.test.mjs infra/spiral-finance/test/finance.test.mjs`; links/структура/секреты.
## Сомнения
При реальном изменении цен таймер всё ещё обновляет tracked `docs/finance-prices.json` (это ожидаемо: новая цена должна попасть в репозиторий; отдельный PR/коммит — по факту изменения); runtime-файл для прайсов не вводили, чтобы не менять контракт finance-snapshot/1 и не требовать рестарта DSH. В `var/finance/prices-update-status.json` lastSuccessAt обновляется всегда — он вне git.
## Публикация
нет
## Дифф
scripts/finance-prices-update.mjs, scripts/finance-prices-update.test.mjs, docs/sessions/2026-12-21-finance-timer-clean.md, docs/sessions/active.md, docs/recon/inventory.json, docs/recon/inventory-report.md
## Долги
- нет; проверено: агент 2026-12-21, тест changed=0/changed>0.
Простыми словами: таймер автоцен больше не трогает файл цен, если цены не изменились — рабочее дерево остаётся чистым; если цены реально поменялись, файл обновится как положено.
Без ИИ: правка условия, тест с fake fetch, проверки — скриптами (0 токенов модели).
