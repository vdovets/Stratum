---
topic: E6.1 — вкладки Spiral Home; E6.11 — реестр кода; E6.7/E6.8 — «Закладки», авто и контекст
branch: feat/spiral-ui-tabs-1
pr: '#814'
worktree: .worktrees/spiral-ui-tabs-1
date: 2026-12-14
guards: логик 5, навигатор 4, методист 6
status: в работе
---
## Цель
Вкладки/схема Spiral Home, честный реестр кода и закладки сообщений: контекст
возврата, авто-закладка ответа opt-in, реальный DOM-якорь DSH.
## Контракт
Только client.js/тесты/версия/доки Spiral-плагинов и реестр кода; live профиль и прод не трогаем; сеть только существующий snapshot.
## План
1) вкладки/схема — done; 2) реестр — done; 3) портал — done; 4) E6.8 — сделано; 5) E6.7 авто/DOM-якорь — сделано; 6) стражи/PR — в работе.
## Сделано
Spiral Home 0.2.1; `code-review-loop.mjs` (7/7), реестр 24 модуля; `@stratum/spiral-notes` 0.1.0; `@stratum/spiral-bookmarks` 0.3.0 (7 тестов): закладки/хроношкала/поиск/сессии/контекст, авто-закладка после ответа opt-in (default off, дедуп только auto, цитата без кнопок), якорь — `data-chat-flow-key`/`data-chat-flow-kind` (reasoning исключён; `data-chat-node-key`/`data-message-id` fallback); render smoke и гейт сеттеров; redact, сброс повреждённых, «Продолжить отсюда».
## Проверки
`node --test infra/spiral-bookmarks/test/*.test.mjs` — 7/7 дважды; `node --check client.js`; `code-review-loop --check`, `portal-sync --check --base origin/main`, `check-branch`, `links-check`, `check-secrets --all` — чисто.
## Открыто
ревьюер: `spiral-bookmarks` — повторное ревью; `spiral-notes`/`spiral-adapter` — findings; полигон: 24 pending; PR #814 (draft), PR #811 (draft) не трогали; живой профиль и прод не трогались; поведенческий harness — в бэклоге.
## Сомнения
Токенов пока нет в снимке — не показываем выдуманные цифры; плагин не установлен, поэтому живой DOM проверен по исходникам DSH.
## Приёмка
приёмка: 5 вопросов до кода — inbox/acceptance/2026-12-14-spiral-ui-tabs.md; 6 — 2026-12-15-spiral-bookmarks.md; 5 — 2026-12-15-spiral-bookmarks-auto.md; 5 — 2026-12-15-spiral-bookmarks-dom.md.
## Публикация
нет
долгов заведено: 13 / в очередь: 9
## Дифф
infra/spiral-bookmarks/*, infra/spiral-notes, infra/spiral-home; docs/portal/{plugins.md,code-review.json}, docs/dsh-plugins.md, docs/recon/{registry.md,matrix.md}, docs/program/plan.json, scripts/{portal-sync,code-review-loop}.mjs, .github/workflows/plugins-ci.yml, docs/backlog.md, карточка.
Стражи 2 (15.12): P1 «auto/setAuto не объявлены» исправлен; DOM-якорь уточнён до flow-key (reasoning исключён); render smoke добавлен; P2/P3 в бэклоге; review pending.
Простыми словами: закладка нашла настоящие сообщения, а авто-закладка сама отмечает готовый ответ, если её включить.
стражи: логик 5, навигатор 4, методист 6
