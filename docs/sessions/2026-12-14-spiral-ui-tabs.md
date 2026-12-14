---
topic: E6.1 — вкладки Spiral Home; E6.11 — реестр кода; E6.8 — «Закладки» и контекст возврата
branch: feat/spiral-ui-tabs-1
pr: '#814'
worktree: .worktrees/spiral-ui-tabs-1
date: 2026-12-14
guards: логик 6, навигатор 5, методист 3
status: в работе
---
## Цель
Вкладки/схема Spiral Home, честный реестр кода и закладки сообщений:
цель/план/файлы/цитата в «Продолжить отсюда»; переименование UI-слоя в «Закладки».
## Контракт
Только client.js/тесты/версия/доки Spiral-плагинов и реестр кода; live профиль и прод не трогаем; сеть только существующий snapshot.
## План
1) вкладки/схема — done; 2) реестр: прогоны/честность — done; 3) портал/portal-sync — done; 4) «Закладки» + E6.8 — сделано; 5) стражи/PR — в работе.
## Сделано
Spiral Home 0.2.1 (вкладки/LiveMap); `code-review-loop.mjs` (7/7) и реестр 24 модуля; `@stratum/spiral-notes` 0.1.0 (4 теста); `@stratum/spiral-bookmarks` 0.2.0 (4 теста): закладки, хроношкала, поиск/фильтр, вкладка «Сессии», цель/план из проекций `goal`/`todos`, явные файлы, цитата из выделения, redact, «Продолжить отсюда» показывает контекст; журнал наблюдений остался «Маячки событий». Второе мнение (сенсор, standard): исправлены step/quote/redact/reset/LAST; P2/P3 в бэклог; `review: pending`.
## Проверки
`node --test infra/spiral-bookmarks/test/*.test.mjs` — 4/4 дважды; `node --test scripts/code-review-loop.test.mjs` — 7/7; `code-review-loop --check` — чисто; `node --check client.js`; `portal-sync --check --base origin/main` — чисто; `check-branch` — чисто (после rebase на свежий main); `links-check`, `check-secrets --all` — чисто.
## Открыто
ревьюер: `spiral-bookmarks` — повторное ревью после E6.8; `spiral-notes`/`spiral-adapter` — findings; полигон: 24 pending (T490 не запускался); PR #814 (draft), ветка `feat/spiral-ui-tabs-1`; PR #811 (draft) остаётся открытым, не влит и не трогали; живой профиль и прод не трогались.
## Сомнения
Токенов пока нет в снимке — не показываем выдуманные цифры; авто-закладки (E6.7 opt-in) — следующий кусочек.
## Приёмка
приёмка: 5 вопросов до кода — inbox/acceptance/2026-12-14-spiral-ui-tabs.md (E6.1); 6 вопросов до кода — inbox/acceptance/2026-12-15-spiral-bookmarks.md (E6.8/переименование).
## Публикация
нет
долгов заведено: 11 / в очередь: 7
## Дифф
infra/spiral-bookmarks/* (rename), infra/spiral-notes, infra/spiral-home; docs/portal/{plugins.md,code-review.json,build.py,code_review_page.py}, docs/dsh-plugins.md, docs/recon/{registry.md,matrix.md}, docs/program/plan.json, scripts/{portal-sync,code-review-loop}.mjs, .github/workflows/plugins-ci.yml, docs/backlog.md, карточка.
Простыми словами: закладка теперь возвращает не только место, но и зачем мы там были.
стражи: логик 6, навигатор 5, методист 3
