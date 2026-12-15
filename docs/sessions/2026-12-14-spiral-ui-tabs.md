---
topic: E6.1 — вкладки Spiral Home; E6.5 — плагины как папки; E6.11 — реестр кода; E6.9 — заметки → память; закладки и контекст; обязательный ревьюер после прогона
branch: feat/spiral-ui-tabs-1
pr: '#814'
worktree: .worktrees/spiral-ui-tabs-1
date: 2026-12-14
guards: логик 3, навигатор 5, методист 4
status: в работе
---
## Цель
Вкладки/схема Spiral Home, реестр кода, закладки с контекстом и заметки:
кандидаты в память проходят карантин и ручное повышение владельцем.
## Контракт
Только client.js/тесты/версия/доки Spiral-плагинов и реестр кода; live профиль и прод не трогаем; сеть только существующий snapshot.
## План
1) вкладки/схема — done; 2) реестр — done; 3) портал — done; 4) E6.8 — сделано; 5) E6.7 авто/DOM-якорь — сделано; 6) E6.9 заметки→память — ревьюер прогнан (findings); 7) E6.5 плагины-папки — ревьюер прогнан (findings, P1 0); 8) стражи/PR — в работе.
## Сделано
`@stratum/spiral-home` 0.3.0 (12 тестов): вкладка «Плагины» — папки-группы из реестра кода и `package.json`, поиск/фильтр, read-only; `@stratum/spiral-notes` 0.2.0 (6 тестов): заметки + кандидаты в память (карантин, ручное повышение/отклонение, экспорт MD с redaction и экранированием, лимит 200, без авто-правил), якорь DSH; правило: после прогона обязателен ревьюер (`reviewAt`), гейт `--check --base origin/main` в CI; ревью PR (две оси) 6+7 находок, P1 исправлены, P2/P3 в бэклоге; `/code-review.html` таблица с `thead`/`scope`.
## Проверки
`node --test infra/spiral-home/test/*.test.mjs` — 12/12; `spiral-notes` 6/6 дважды; `spiral-bookmarks` 7/7 дважды; `code-review-loop.test.mjs` 9/9; `code-review-loop --check --base origin/main`, `portal-sync --check --base origin/main`, `check-branch`, `links-check`, `check-secrets --all` — чисто.
## Открыто
ревьюер: PR #814 прогнан (findings, reviewAt записан), внешнее второе мнение E6.9 ждёт владельца (сенсор недоступен); полигон: 24 pending; PR #814 (draft), PR #811 (draft) не трогали; живой профиль и прод не трогались; harness — в бэклоге.
## Сомнения
Токенов пока нет в снимке — не показываем выдуманные цифры; плагин не установлен, поэтому живой DOM проверен по исходникам DSH.
## Приёмка
приёмка: 5 вопросов до кода — inbox/acceptance/2026-12-14-spiral-ui-tabs.md; 6 — 2026-12-15-spiral-bookmarks.md; 5 — 2026-12-15-spiral-bookmarks-auto.md; 5 — 2026-12-15-spiral-bookmarks-dom.md; 6 — 2026-12-15-spiral-notes-memory.md; 5 — 2026-12-15-reviewer-rule.md (после кода); 6 — 2026-12-15-spiral-plugins-folders.md (до кода).
## Публикация
нет
долгов заведено: 29 / в очередь: 25
## Дифф
infra/spiral-home/*, infra/spiral-notes/*, infra/spiral-bookmarks/*; docs/portal/{plugins.md,code-review.json,code_review_page.py}, docs/dsh-plugins.md, docs/recon/{registry.md,matrix.md}, docs/program/plan.json, scripts/{portal-sync.mjs,code-review-loop.mjs,code-review-loop.test.mjs}, AGENTS.md, .github/workflows/plugins-ci.yml, docs/backlog.md, карточка.
E6.10 заблокирован: STT есть только в telegram-bridge, у Spiral UI нет STT/сети; E6.5 — следующий доступный пункт. Ревью E6.5 (Standards+Spec, 6f571f3..HEAD) — 6+5 находок, P1 0, P2/P3 в бэклоге; ревью E6.9 ранее 6+7, P1 исправлены.
Простыми словами: заметка может стать кандидатом в память, но сначала лежит в карантине и ждёт ручного «да» владельца.
Простыми словами: в Spiral Home появилась вкладка «Плагины» — папки из реального реестра с поиском, только чтение.
стражи: логик 3, навигатор 5, методист 4
