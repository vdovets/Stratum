---
topic: notes-confirm-handshake — граница подтверждения кандидатов заметок
branch: docs/notes-confirm-boundary-74
worktree: .worktrees/notes-confirm-boundary-74
pr: —
status: в работе
state: active
last-touched: 2026-12-23
date: 2026-12-23
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — решение 2026-12-23-notes-confirm-boundary: promoted в localStorage = намерение UI, не граница доверия; host пуст, кандидаты не становятся правилами; при появлении пути в правило — обязателен серверный handshake и fail-closed переподтверждение; добавочный тест notes.test.mjs; долг закрыт условно
долгов заведено: 0 / в очереди: 0
---
# notes-confirm-handshake — решение по границе — 2026-12-23
## Цель и контракт
Оформить `notes-confirm-handshake`: кандидаты в память не являются правилами, `localStorage` не граница доверия; зафиксировать условие, при котором обязателен серверный handshake.
## Сделано
- `docs/decisions/2026-12-23-notes-confirm-boundary.md`: решение + fail-closed условие для будущего пути «кандидат → правило» (аутентифицированный серверный one-shot, подтверждение вне браузера, существующие promoted — неподтверждены).
- `infra/spiral-notes/README.md`, `docs/portal/plugins.md`: граница описана; `notes.test.mjs` проверяет, что host пуст (нет candidates/localStorage/promoted/rule) и клиент без fetch; решение содержит «серверный handshake» и fail-closed.
- `docs/program/plan.json`: долг `notes-confirm-handshake` → done (условно, по решению); pulse/updated.
## Сомнения
Серверный handshake сейчас не реализован сознательно: кандидаты не становятся правилами, host пуст, плагин заметок не в live; решение фиксирует обязательный контракт на будущее. Если владелец захочет handshake заранее — это отдельная задача с серверным маршрутом и переподтверждением.
## Проверки
- `node --test infra/spiral-notes/test/notes.test.mjs`; `pr-ready --scope=own`, `check-secrets.sh`, `links-check.mjs`, `inventory --check`, `change-record --check`, `sessions-index --check`, `check-session-card --all`.
## Публикация
нет
## Дифф
docs/{decisions/2026-12-23-notes-confirm-boundary.md,portal/plugins.md,program/plan.json,sessions/2026-12-23-notes-confirm-boundary.md}; infra/spiral-notes/{README.md,test/notes.test.mjs}.
## Долги
- нет
проверено: 2026-12-23, `node --test infra/spiral-notes/test/notes.test.mjs`.
Простыми словами: мы честно зафиксировали, что отметка «повышено» в браузере — только пожелание, а не разрешение; правила из кандидатов не делаются; если когда-то начнут — без серверного подтверждения это будет запрещено.
Без ИИ: тест границы, проверки и индексы — скриптами; ИИ — решение и тексты.
