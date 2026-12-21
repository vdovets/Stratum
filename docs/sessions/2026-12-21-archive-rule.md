---
topic: Уточнение правила «(архив)»: закрыть, архивировать, открыть новую
branch: feat/session-archive-next-1
worktree: .worktrees/session-archive-next
status: в работе
state: active
last-touched: 2026-12-21
date: 2026-12-21
guards: не запускались
приёмка: 3 вопроса — см. раздел «Приёмка»
долгов заведено: 0 / в очередь: 0
---
# Правило «(архив)» — закрыть, архивировать, открыть новую
## Цель и контракт
Изменить правило: на `(архив)` агент создаёт новую сессию с handoff-промтом, архивирует текущую с задержкой и отвечает `ок` + ссылкой; без вопросов. Живой профиль не трогаем.
## План
1) правило и скрипт — done; 2) тесты/портал/PR — в работе.
## Сделано
- `scripts/session-archive-next.mjs`: `session/create` → `rename`/`prompt` → отложенный `workspace/archiveSession` (`stopActivity: true`); `--dry-run` без API; handoff только `docs/sessions/*.md` или `inbox/handoff/*.md`.
- `scripts/session-archive-next.test.mjs`: промт, разбор аргументов, создание+промт+расписание без немедленного архива, архив с задержкой.
- Обновлены `AGENTS.md`, `docs/agents-details.md`, `docs/session-archive.md`, `docs/portal/rules.md`, `docs/portal/build.py`, `docs/admin-scripts.md`.
## Проверки
`node --test scripts/session-archive-next.test.mjs`; `node scripts/session-archive-next.mjs --dry-run ...`; `pr-ready`; `portal-sync`; `inventory`.
## Долги
- нет
проверено: git, тесты и dry-run агентом 2026-12-21
## Сомнения
Новая сессия создаётся и получает промт; фокус браузера не гарантируется — в ответе ссылка на неё. Открытие вкладки — решение GUI, не API.
## Приёмка
3 вопроса: 1) на `(архив)` создаётся новая сессия с промтом; 2) текущая архивируется с задержкой; 3) ответ содержит `ок` и ссылку, при сбое — честно.
## Публикация
нет
## Дифф
AGENTS.md, docs/*, scripts/session-archive-next.mjs + test, card.
Простыми словами: на «(архив)» агент сам создаст новую сессию с промтом, старую положит в архив и даст ссылку.
Без ИИ: создание/архив и проверки — скриптом; ИИ — только правило и текст.
