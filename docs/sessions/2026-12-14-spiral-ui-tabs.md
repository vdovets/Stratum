---
topic: E6.1 — вкладки Spiral Home; E6.5 — плагины как папки; E6.11 — реестр кода; E6.9 — заметки → память; закладки и контекст; реестр сущностей; обязательный ревьюер после прогона; инвентаризация и точка сборки
branch: docs/spiral-ui-plan-1
branches: [feat/spiral-ui-tabs-1, fix/bridge-inventory-tg-1, fix/bridge-inventory-tg-2, feat/spiral-finance-1, feat/spiral-finance-core-1, docs/spiral-rules-1, feat/spiral-finance-ui-1, fix/bookmarks-p2-1, fix/notes-second-opinion-1]
pr: '#869'
prs: [814 (влит), 846 (влит), 847 (влит), 850 (влит), 853 (влит), 858 (влит), 863 (влит), 866 (влит), 867 (влит), 869]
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
1) вкладки/схема — done; 2) реестр — done; 3) портал — done; 4) E6.8 — сделано; 5) E6.7 авто/DOM-якорь — сделано; 6) E6.9 заметки→память — ревьюер прогнан (findings); 7) E6.5 плагины-папки — ревьюер прогнан (findings, P1 0); 8) реестр сущностей — сделано; 9) инвентаризация и деплой — выложены (portal 1.39.0, tgbridge 1.33.2); 10) SMTP/TG — проверены; 11) точка сборки — зелёный; 12) финансы: ядро P0 PL-29/E6.2 — сделано (10 тестов, review pass); 13) PR #853 (infra -> мержит владелец), PR #811 ждёт; 14) портал core — зелёный.
## Сделано
`@stratum/spiral-home` 0.3.0 (12 тестов): вкладка «Плагины» — папки-группы из реестра кода и `package.json`, поиск/фильтр, read-only; `@stratum/spiral-notes` 0.2.0 (6 тестов): заметки + кандидаты в память (карантин, ручное повышение/отклонение, экспорт MD с redaction и экранированием, лимит 200, без авто-правил), якорь DSH; правило реестра сущностей: каждый `infra/*/package.json` имеет PL-строку в registry/matrix, гейт `entity-registry-check` (20 модулей, 29 PL-строк); портал core — постоянный отдельный последний пункт плана; после прогона обязателен ревьюер (`reviewAt`); `/code-review.html` таблица с `thead`/`scope`; инвентаризация: `scripts/inventory.mjs` — L0–L1 (файлы/типы, 29 PL-строк, из них 20 модулей с кодом, 63 страницы, 344 сущности, sha256 проекта/модулей), снимок `docs/recon/inventory.json` + отчёт; портал `/inventory.html` (кнопка «Провести инвентаризацию», галка «Вкл. регламент», расписание, дата) и `/inventory-engine.html`; мост `/inventory/{state,run,schedule}` + TG/почта + таймер; правило «точка сборки: поставлено на инвентаризацию» в AGENTS/goal-plan/plan-and-goal; зарегистрирован PL-29 `@stratum/spiral-finance` (E6.2, `docs/finance-plugin.md`, DC-113) — ядро данных P0 (`core.mjs` 0.1.0, 10 тестов, review pass): токены/модели/цены/МСК/регламент по `sessionTitle`/субагенты/ручные пополнения; вкладки/установки нет.
## Проверки
`node --test infra/spiral-home/test/*.test.mjs` — 12/12; `spiral-notes` 6/6 дважды; `spiral-bookmarks` 7/7 дважды; `entity-registry-check.test.mjs` — 4/4; `entity-registry-check --check` — 20 модулей/29 PL-строк, 0 ошибок; `infra/spiral-finance/test/*.test.mjs` — 10/10; `code-review-loop --check --base origin/main` — spiral-finance review pass (P1/P2 0); `scripts/inventory.test.mjs` — 4/4; `projects/tgbridge/test/inventory-api.test.js` — 6/6; `inventory.mjs --write/--check` — снимок актуален; `recon-run --static`; `code-review-loop.test.mjs` 9/9; `portal-sync --check --base origin/main`, `check-branch`, `links-check`, `check-secrets --all` — чисто.
## Открыто
PR #853 (finance core, infra -> мержит владелец) открыт, CI проверен; PR #811 (draft, dirty) не трогали; внешнее второе мнение E6.9: MCP Perplexity работает, нужен запрос с кодом/тестами; полигон: pending; живой профиль менялся только выкладкой по «да» (portal 1.39.0, tgbridge 1.33.2); финансовая вкладка/установка — следующий срез.
## Сомнения
Финансовое ядро считает токены по живым журналам (смоук 76 сессий/58 субагентских), но таблица цен ещё не заведена — стоимость честно «нет цены»; вкладка/установка не сделаны.
## Приёмка
приёмка: 5 вопросов до кода — inbox/acceptance/2026-12-14-spiral-ui-tabs.md; 6 — 2026-12-15-spiral-bookmarks.md; 5 — 2026-12-15-spiral-bookmarks-auto.md; 5 — 2026-12-15-spiral-bookmarks-dom.md; 6 — 2026-12-15-spiral-notes-memory.md; 5 — 2026-12-15-reviewer-rule.md (после кода); 6 — 2026-12-15-spiral-plugins-folders.md (до кода); 5 — 2026-12-15-entity-registry-rule.md (до кода); 7 — 2026-12-15-inventory-system.md (до кода); 7 — 2026-12-15-spiral-finance.md (до кода плагина).
## Публикация
157e829
долгов заведено: 32 / в очередь: 28
## Дифф
infra/spiral-home/*, infra/spiral-notes/*, infra/spiral-bookmarks/*, infra/spiral-finance/*; docs/portal/{plugins.md,code-review.json,code_review_page.py,inventory_page.py,registry.json,build.py,test_portal.py,README.md,CHANGELOG.md}, docs/dsh-plugins.md, docs/{recon/{registry.md,matrix.md,inventory.json,inventory-report.md,PLAN.md},inventory-system.md,inventory-engine.md,finance-plugin.md,history/2026-12-16-inventory-deploy.md,portal-map.md,knowledge-map.md,plan-and-goal.md}, docs/program/plan.json, scripts/{portal-sync.mjs,code-review-loop.mjs,code-review-loop.test.mjs,entity-registry-check.mjs,entity-registry-check.test.mjs,inventory.mjs,inventory.test.mjs,recon-tg.mjs,recon-mail.mjs,recon-ids.test.mjs}, projects/tgbridge/src/{main.js,features/approvals.js,features/inventory-api.js}, projects/tgbridge/test/inventory-api.test.js, infra/portal/nginx.conf, infra/tgbridge/docker-compose.yml, .agents/skills/recon/SKILL.md, .agents/skills/goal-plan/SKILL.md, AGENTS.md, .github/workflows/plugins-ci.yml, docs/backlog.md, карточка.
Правило: сущность без PL-строки в registry/matrix не проходит гейт; портал core — постоянный отдельный последний пункт каждого плана; точка сборки «поставлено на инвентаризацию» — перед порталом; инвентарь: L0–L1 (файлы/типы/PL/версии/sha256), L2 — следующий слой; E6.10 заблокирован: STT только в telegram-bridge; E6.5 — следующий доступный пункт; ревью правила (Standards+Spec) — 5+5 находок, P1 0; ревью E6.5 ранее 6+5, P1 0; ревью инвентаризации (Standards+Spec) — 8+6 находок, P1 2+1 исправлены, P2/P3 в бэклоге (включая авторизацию портала и L2); ревью регистрации финансов (Standards+Spec) — P1 0, P2 2+3 исправлены (статусы 🕓, числа 29 PL, вкладка Spiral Home, регламент/экономия раздельно), P3 в бэклоге/исправлены.
Простыми словами: заметка может стать кандидатом в память, но сначала лежит в карантине и ждёт ручного «да» владельца.
Простыми словами: в Spiral Home появилась вкладка «Плагины» — папки из реального реестра с поиском, только чтение.
Простыми словами: теперь есть страница-книга и движок учёта всего — можно нажать кнопку, получить отчёт в Telegram и на почту и включить регламент.
Простыми словами: финансовый плагин-вкладка зарегистрирован в плане и реестре, но пока это только замысел — кода и установки нет.
стражи: логик 3, навигатор 5, методист 4
