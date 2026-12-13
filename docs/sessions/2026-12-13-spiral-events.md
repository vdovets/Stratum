---
topic: Спираль: события — контракт и шина
branch: feat/spiral-events-1
worktree: .worktrees/spiral-events-1
date: 2026-12-13
guards: pending
status: в работе
---
## Цель
События пишутся в журнал, панель модулей видна на портале — готово, когда 5
событий в контракте, запись из скриптов и зелёный тест.
## Контракт
Готово, когда 5 событий в `docs/spiral/events.md`, запись из `session-claim`,
`gh-pr`, стражей и деплоя, тест шины зелёный. Не трогаем: AI-прокси,
плагин-обёртку, блокировку записи (этапы 3–5). Риск: шумный журнал — фильтры.
## План
1) контракт — done; 2) журнал и тест — done; 3) интеграции — done; 4) портал —
done, выкладка после «да»; 5) проверки и PR — in-progress; 6) стражи — pending.
## Сделано
- `docs/spiral/events.md`, `scripts/lib/spiral-events.mjs`, `scripts/spiral-event.mjs`,
  `scripts/spiral-events.test.mjs`.
- `session-claim` → `session.start`/`claim.overlap`, `gh-pr` → `diff.touched`/
  `claim.overlap`, деплой → `deploy.ok`; `/spiral.html` — модули и события.
## Проверки
`node --test scripts/*.test.mjs` — 391/391; `scripts/spiral-events.test.mjs` — 9/9;
`portal-lint` — чисто; `links-check` — 590 файлов; `check-branch` — 0/0; `check-secrets` — чисто.
## Открыто
Выкладка портала — после «да»; приёмка 4–5 (`deploy.ok`, панель) закрываются после неё.
Заявка путей — снять в конце.
## Сомнения
Формат `data` может потребовать полей `memory`/`ai-proxy`: версия 1 место
оставляет, но контракт придётся расширять явно.
## Публикация
нет
## Дифф
`git diff --stat origin/main...HEAD` — 23 файла (18 правок, 5 новых); полный дифф в ветке.
приёмка: 8 вопросов, написаны до кода — `inbox/acceptance/2026-12-13-spiral-events.md`
долгов заведено: 0 / в очередь: 0
Простыми словами: у сессии появился общий журнал фактов, и человек видит на
портале, какие части Спирали живут, а какие ещё ждут подключения.
