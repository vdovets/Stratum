---
topic: portal-sync: явный selfPage вместо minLines:0, README и тест без дублей литералов
branch: fix/portal-sync-selfpage-119
worktree: .worktrees/portal-sync-selfpage-119
pr: #1285
status: влито
state: archived
last-touched: 2026-12-24
date: 2026-12-24
guards: логик 5, навигатор 5, методист 3
приёмка: 0 вопросов — область «карта знаний» использует selfPage: true вместо minLines:0; дефолт minLines 1; README поясняет страницу-генератор; тест берёт путь скрипта/карты из AREAS; portal-sync тесты 21/21
долгов заведено: 0 / в очереди: 55 (ledger, вне git)
---
# portal-sync selfPage и README — 2026-12-24
## Цель и контракт
Долг L431 (три P3 из code-review): `minLines:0` был магическим признаком особого случая; правка `scripts/knowledge-map.mjs` требовала карты и спорила с `docs/portal/README.md`; тест дублировал литералы путей AREAS. Контракт: `selfPage: true` явно означает «страница сама источник», `minLines` по умолчанию 1, README описывает исключение, тест использует пути из AREAS.
## План
- [x] `scripts/portal-sync.mjs`: `selfPage: true` у карты знаний, `covered` возвращает true для selfPage, дефолт `minLines ?? 1`.
- [x] `docs/portal/README.md`: абзац про страницу-генератор и selfPage.
- [x] `scripts/portal-sync.test.mjs`: без дублей литералов, проверка `selfPage`.
- [x] `portal-sync` тесты 21/21, `portal-sync --check`, `check-session-card`, `check-secrets`, снимки.
- [ ] PR и зелёный CI; после мержа закрыть L431.
Портал: продуктовая страница не меняется; отдельная страница не нужна.
## Сделано
- Магический `minLines:0` заменён явным selfPage; документация и тест согласованы с поведением.
## Сомнения
- Дефолт minLines 1 для будущих областей без числа — fail-safe: лучше требовать строку, чем случайно пропускать.
## Проверки
- `node --test scripts/portal-sync.test.mjs` — 21/21; `node scripts/portal-sync.mjs --check`.
## Публикация
a4d61222
## Дифф
scripts/portal-sync.mjs; scripts/portal-sync.test.mjs; docs/portal/README.md; карточка; снимки.
## Долги
- нет
проверено: 2026-12-24, тесты 21/21, portal-sync --check
Простыми словами: у страницы «Карта знаний» был скрытый особый случай, который легко было забыть; теперь он назван явно, документация это объясняет, а тест не копирует пути вручную.
Без ИИ: тесты, проверки и снимки — скриптами; ИИ — только код и тексты.
