---
topic: E6.1 — вкладки и живая схема Spiral Home; E6.11 — реестр кода
branch: feat/spiral-ui-tabs-1
pr: '#814'
worktree: .worktrees/spiral-ui-tabs-1
date: 2026-12-14
guards: логик 5, навигатор 5, методист 5
status: в работе
---
## Цель
Маленький кусочек UI: вкладки «Обзор»/«Живая схема» в существующем Spiral Home
и честный реестр кода `/code-review.html` с галками тестов, ревьюера и полигона.
## Контракт
Только client.js/тесты/версия/доки @stratum/spiral-home и реестр кода; live профиль не трогаем; сеть только существующий snapshot.
## План
1) вкладки/схема — done; 2) реестр: прогоны/честность — done; 3) портал: страница и portal-sync — done; 4) стражи/PR — в работе.
## Сделано
client.js: вкладки и LiveMap; версия 0.2.1. `ingress`: 22 реальных теста (glob `.test.js`), ложный ✅ убран; `code-review-loop.mjs` не считает 0 тестов зелёным; карточка/бэклог/снимок обновлены.
## Проверки
`node --test infra/spiral-home/test/*.test.mjs` — 11/11; `node --check infra/spiral-home/client.js` — ок; `code-review-loop --all` дважды: 19 ✅, 0 ◐, 1 ❌ (`memory-search`); числа: `node scripts/code-review-loop.mjs --all` · срез 23:06 МСК; `pr-ready` — чисто; `portal-sync --check --base origin/main` — чисто.
## Открыто
`memory-search` ❌ — P2 в `docs/backlog.md` (тест ждёт `command`, стек перешёл на `entrypoint`); ревьюер: 1 findings (`spiral-adapter`), 19 pending; полигон: 20 pending (T490 не запускался); находки стражей — 6 строк в `docs/backlog.md`; PR #814, ветка `feat/spiral-ui-tabs-1`; живой профиль и прод не трогались.
## Сомнения
Токенов пока нет в снимке — не показываем выдуманные цифры.
## Приёмка
приёмка: 5 вопросов, до кода (E6.1) — inbox/acceptance/2026-12-14-spiral-ui-tabs.md; E6.11 — вопросов нет (P2 в `docs/backlog.md`).
## Публикация
нет
долгов заведено: 6 / в очередь: 6
## Дифф
client.js, test, version, docs, plan.json; `docs/portal/build.py`, `code_review_page.py`, `registry.json`, `plugins.md`; `scripts/code-review-loop.mjs`, `scripts/portal-sync.mjs`, `docs/portal/code-review.json`, `docs/portal-map.md`, `docs/recon/registry.md`, `docs/recon/matrix.md`, `docs/backlog.md`, карточка.
Простыми словами: вкладки и схема готовы, а реестр тестов честно показывает, что проверено, а что нет.
## Полигон (14.12)
В реестре кода третья галка «полигон»; статусы pending, пока нет прогона на T490; скрипт умеет `--polygon <id> --status pass|fail|pending`.
## Зелёная галка (14.12)
✅ только после **двух подряд** зелёных прогонов/ревью; ◐ — одна проверка, нужен повтор; провал/замечания сбрасывают серию.
## E6.6 (14.12)
Добавлен `@stratum/spiral-notes` 0.1.0: кнопка «Заметки» в шапке сессии; выделение → заметка (цитата/комментарий/тег/якорь/время); локально, redaction, без сети; 4 теста.
## Код-ревью spiral-notes
Второе мнение: `inbox/second-opinion-code-spiral-notes.md`; критичные правки внесены; ревьюер — findings, нужно повторное.
