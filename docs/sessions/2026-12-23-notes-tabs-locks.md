---
topic: P2 — заметки: блокировка вкладок (spiral-notes 0.3.0)
branch: fix/notes-tabs-locks-65
worktree: .worktrees/notes-tabs-locks-65
pr: #1229
status: влито
state: archived
last-touched: 2026-12-23
date: 2026-12-23
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — чтение-изменение-запись заметок и кандидатов сериализуется navigator.locks (fallback очередь вкладки); под замком массив перечитывается; конкурентные mutateNotes не теряют сохранение/удаление; тесты notes 7/7
долгов заведено: 0 / в очереди: 0
---
# P2 — заметки: блокировка вкладок — 2026-12-23
## Цель и контракт
Закрыть долг notes-tabs-locks: две вкладки DSH не должны терять заметки/кандидатов из-за read-modify-write всего массива; сеть и сервер не добавляются, localStorage остаётся хранилищем.
## Сделано
- `infra/spiral-notes/client.js`: `withStoreLock` (navigator.locks, fallback — очередь операций вкладки), `mutateNotes` и `mutateCandidates` перечитывают массив под замком, проверяют isNote/isCandidate и дубли id; `save`, `remove`, `addCandidate`, `promote`, `reject`, `removeCand`, `resetCandidates` переведены на мутаторы.
- Версия `@stratum/spiral-notes` 0.3.0 (package.json, CHANGELOG.md, README.md).
- Тест: notes 7/7, добавлен конкурентный `mutateNotes` (два параллельных сохранения и сохранение+удаление), проверка дублей fail-closed.
- Доки: `docs/portal/plugins.md`, `docs/backlog.md`, `docs/program/plan.json` (долг `notes-tabs-locks` → done).
## Сомнения
В `@stratum` профиля web `spiral-notes` не установлен, поэтому live-выкладка/рестарт не требовались; фикс проверен тестами пакета. Без navigator.locks (старый браузер) остаётся гонка между вкладками — fallback сериализует только операции внутри вкладки.
## Проверки
- `node --test infra/spiral-notes/test/*.test.mjs` — 7/7; `node --check client.js`; `node scripts/pr-ready.mjs --scope=own`, `check-secrets.sh`, `links-check.mjs`, `check-session-card.mjs --all` — чисто.
## Публикация
8f638166
## Дифф
infra/spiral-notes/{client.js,package.json,CHANGELOG.md,README.md,test/notes.test.mjs}; docs/{portal/plugins.md,backlog.md,program/plan.json,sessions/2026-12-23-notes-tabs-locks.md,sessions/active.md}.
## Долги
- нет
проверено: 2026-12-23, `node --test infra/spiral-notes/test/*.test.mjs` (7/7).
Простыми словами: две открытые вкладки больше не затирают заметки и кандидатов друг друга — запись сериализуется блокировкой браузера.
Без ИИ: тесты и проверки — скриптами; ИИ — только код блокировки и документация.
