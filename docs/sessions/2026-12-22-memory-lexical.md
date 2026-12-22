---
topic: P3 BM25 — CJK-биграммы и латинская диакритика в memory-search
branch: feat/memory-cjk-47
worktree: .worktrees/memory-cjk-47
pr: #1210
status: влито
state: archived
last-touched: 2026-12-22
date: 2026-12-22
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — tokenize режет Han на биграммы, café→cafe, кириллица не ломается; тесты 30/30
долгов заведено: 0 / в очереди: 0
---
# P3: BM25 CJK/диакритика — 2026-12-22
## Цель и контракт
Лексический слой (BM25) должен работать не только для русских/английских слов: Han-строки без словаря режутся на биграммы (общие токены для запроса и текста), латинская диакритика нормализуется, кириллица сохраняет й/ё для стеммера.
## Сделано
- `scripts/memory-search.mjs tokenize`: Han-сегмент -> биграммы (одиночный иероглиф -> один токен), латиница NFD без combining marks, кириллица как раньше; стоп-слова и стеммер не менялись.
- `scripts/memory-search.test.mjs`: проверки `数学和算法` -> биграммы, `数学`/`算法`, `café` == `cafe`; content-lang + memory-search — 30/30.
- Доки: `docs/memory-search.md`, `docs/portal/memory.md`, план, карточка; закрыта карточка content-translations (410615ab).
## Сомнения
Биграммы — не словарная сегментация; для точных китайских терминов возможны лишние совпадения. Словарь/ICU-токенизация — при необходимости. UI языка/переводов остаётся.
## Проверки
- `node --test scripts/content-lang.test.mjs scripts/memory-search.test.mjs` — 30/30; `node scripts/pr-ready.mjs`, `check-secrets.sh` — чисто; live не требуется.
## Публикация
c1000c93
## Дифф
scripts/{memory-search.mjs,memory-search.test.mjs}; docs/{memory-search.md,portal/memory.md,program/plan.json,sessions/2026-12-22-content-translations.md,sessions/2026-12-22-memory-lexical.md}; ledger вне git.
## Долги
- P3 UI языка/переводов и словарная сегментация — перенесён в docs/sessions/2026-12-22-content-lang.md.
Простыми словами: поиск по памяти теперь нормально ловит китайские иероглифы и не путает café с cafe.
Без ИИ: токенизатор, тесты, проверки — скриптами; ИИ — только оформление.
