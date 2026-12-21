---
topic: E6.21 Финансы — автоцены, бюджет, ROI, алерты, аномалии, экспорт
branch: feat/finance-extras-21
worktree: .worktrees/spiral-e621-finance
pr: нет
status: в работе
state: active
last-touched: 2026-12-21
date: 2026-12-21
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — E6.21: автоцены официальных источников (source/checkedAt/последний прайс), бюджет «не задан»/2× медианы, ROI/кэш (плагин «не измерено»), аномалии 2× медианы, экспорт CSV/JSON МСК, тесты/пустые
долгов заведено: 0 / в очереди: 0
---
# E6.21: Финансы — автоцены, бюджет, ROI, алерты, аномалии, экспорт — 2026-12-21
## Цель и контракт
Закрыть E6.21: автообновление прайсов только по официальным источникам (DeepSeek docs + OpenRouter models API), на хосте, ключи не в браузере; сохранять source/checkedAt и последний проверенный прайс; при недоступности — честно «нет цены»/последний с датой; бюджет/алерты (без заданного — «не задан», 2× медианы — ориентир 0019); ROI/экономия; аномалии по сессиям; экспорт; периоды МСК; тесты и честные пустые.
## Сделано
1. `scripts/finance-prices-update.mjs`: официальные DeepSeek docs (peak-таблица) + OpenRouter models API (per-token→per-1M, только известные ключи); на хосте; source/checkedAt/lastSuccessAt/previousCheckedAt/sources; прежние цены сохраняются; при сбое — последний прайс с датой + `var/finance/prices-update-status.json` (ok:false + ошибки), без выдуманных цен; `--apply` пишет `docs/finance-prices.json` только при fetched-ценах. Живой `--apply`: checkedAt 2026-12-21, lastSuccessAt 16:49:59Z, DeepSeek без изменений, OpenRouter deepseek-v4.1-flash-1214 0.034/0.0165/0/0.6 (было 0.3/0.006/0/1.2), qwen4-35b-a3b 0.02/0/0/0.15 (было 0.024/0.0012/0/0.144), claude-haiku без изменений; оба источника ok.
2. Таймер: `infra/reglament/finance-prices.{service,timer}` (05:10 UTC = 08:10 МСК, Persistent, RandomizedDelaySec 5m), задача `finance-prices` в `docs/tasks/registry.json`, README регламента; на хосте unit ставится/включается после мержа.
3. `infra/spiral-finance/extras.mjs`: `buildExtras` — бюджет из `var/finance/budget.json` (monthlyUsd); без него `status:'не задан'`, `referenceUsd=2× медианы дневной стоимости` (0019, не бюджет), `spentUsd:null` при нет данных; заданный — remaining/usedShare/runwayDays, алерты ≥80%/превышен; `savings` (эффект кэша, плагин «не измерено», доли регламента/вне/субагентов); аномалии дни/сессии >2× медианы (до 50, честные пустые); `buildExport` CSV/JSON с МСК-датами, экранированием, from/to/days, meta.period timezone Europe/Moscow.
4. `core.mjs`: `cacheSavingsUsd` по запросу с ценой = cacheRead × max(0, input−cacheRead)/1e6 (эффект кэша провайдера); totals/сессия; additive, тесты прежние зелёные.
5. `scripts/finance-export.mjs`: CLI CSV/JSON по периодам МСК из `var/finance/snapshot.json` или свежего снимка; без сети/ключей.
6. API Spiral UI 0.11.0: `/finance` → `extras`, `pricing.status/lastSuccessAt/sources`, `export`; новый `GET /api/stratum-spiral-home/finance/export?format=csv|json&days&from&to` (text/csv|application/json, no-store), routes 24; вкладка «Финансы» — блок `data-spiral-finance-extra` «Бюджет, ROI, аномалии и экспорт» (статус/2× медианы, алерты, ROI/эффект кэша/плагин «не измерено», аномалии, ссылки CSV/JSON + CLI).
7. Тесты: Spiral UI 104/104, finance core 10/10, finance-prices 3/3, finance-export 5/5 — 122/122; новые тесты в CI; dry-run цен (ok, changed 2) и apply; CSV-экранирование/пустой период/JSON meta/МСК; бюджет/пустые/аномалии.
8. Документы: docs/finance-prices.json (обновлён), docs/finance-plugin.md (E6.21), docs/portal/plugins.md (секция E6.21, 0.11.0 в PR), docs/dsh-plugins.md (0.11.0 в PR), docs/spiral-ui-plan.md (Финансы — E6.21 в PR), docs/program/plan.json (E6.21 doing; current E6.21 next E6.22), docs/tasks/registry.json + infra/reglament/README.md, карточка; каталоги/active/инвентарь.
9. Следующий шаг — E6.22 (после live E6.21; gate в plan.json).
10. Итог сессии: ИИ/математика — формулы/медианы/2× ориентир и честные пустые; без ИИ — парсеры официальных источников, CLI, API/UI, тесты (0 токенов модели).
11. Портал: docs/portal/plugins.md — секция «Финансы: автоцены, бюджет, ROI, алерты, аномалии, экспорт» (E6.21, 21.12.2026).
## Проверки
`node --test infra/spiral-home/test/*.test.mjs infra/spiral-finance/test/finance.test.mjs scripts/finance-prices-update.test.mjs scripts/finance-export.test.mjs` 122/122; `node scripts/finance-export.mjs --format csv --days 7`; `finance-prices-update.mjs --apply` живой (checkedAt 2026-12-21, источники ok, changed 2); links/структура/каталоги/стражи/секреты — перед PR; live после рестарта 0.11.0 (verify, GET /finance extras/export, CSV, таймер).
## Сомнения
OpenRouter pricing deepseek-v4.1-flash-1214 изменился в 8.8× (0.3→0.034/M) против файла 16.12 — официальный API OpenRouter 21.12, причина не выяснялась; off-peak DeepSeek вдвое дешевле в файл не пишется (примечание); cacheSavingsUsd — оценка по прайсу (не заслуга плагина); экономия плагина — «не измерено» без baseline; 2× медианы — ориентир 0019, не бюджет; бюджет на хосте не задан (владелец не задавал); лимиты/политики провайдеров не перепроверялись; live-балансы — best-effort (ошибка — «нет данных»).
## Публикация
нет
## Дифф
infra/spiral-finance/{core.mjs,extras.mjs}, scripts/{finance-prices-update.mjs,finance-prices-update.test.mjs,finance-export.mjs,finance-export.test.mjs}, infra/spiral-home/{index.js,client.js,package.json,CHANGELOG.md,test/state.test.mjs,test/spiral-home.test.mjs,test/finance.test.mjs,test/memory.test.mjs,test/noai.test.mjs}, infra/reglament/{finance-prices.service,finance-prices.timer,README.md}, docs/tasks/registry.json, docs/finance-prices.json, docs/finance-plugin.md, docs/portal/plugins.md, docs/dsh-plugins.md, docs/spiral-ui-plan.md, docs/program/plan.json, docs/history/2026-12-21-finance-extras.md, docs/sessions/2026-12-21-finance-extras.md, .github/workflows/plugins-ci.yml, docs/scripts/registry.json, docs/sessions/active.md, docs/recon/inventory.json.
## Долги
- нет; проверено: агент 2026-12-21, E6.21 без новых долгов (изменение OR-цены/оценка cacheSavings/2× медианы — в сомнениях).
Простыми словами: финансы теперь сами обновляют официальные цены (DeepSeek docs + OpenRouter API) с датой/источником и честным статусом при сбое, показывают бюджет (пока «не задан», ориентир 2× медианы), эффект кэша как ROI (заслугу плагина не выдумывают — «не измерено»), аномалии дней/сессий >2× медианы и экспорт CSV/JSON по периодам МСК; всё в Spiral UI → «Финансы».
Без ИИ: парсинг официальных страниц/API, расчёт медиан/долей/CSV, снимок/экспорт/API/UI и тесты — скриптами (0 токенов модели); сеть — только за прайсами на хосте.
