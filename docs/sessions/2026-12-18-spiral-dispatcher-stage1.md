---
topic: "Диспетчерская Spiral UI — этап 1: порядок, фильтры, переход в сессию"
branch: feat/spiral-dispatcher-stage1-1
worktree: .worktrees/spiral-dispatcher-stage1-1
pr: "#1057"
date: 2026-12-18
last-touched: 2026-12-18
status: ждёт ревью
state: active
session: session-aab0986e-83eb-4232-917a-adb63030d46b
guards: логик 4, навигатор 4, методист 3
приёмка: 0 вопросов (до/после — не требуется)
долгов заведено: 0
---
# Диспетчерская Spiral UI — этап 1
## Цель
Очередь закрытия 1..N по порядку (`order`), активные фильтры PR/Заявки/Вопросы, переход в чат сессии по явному id; только чтение, без записи карточек и промтов (этап 2 — отдельно).
## Контракт
- `/api/stratum-spiral-home/dispatcher`: `works[].order` (1..N, порядок из `--advice`), `rank` сохранён; `session` из карточки/заявки; `prs`, `claims`, `questions` с `options`/`recommend`, `questionsTotal`; счётчики и списки — из одного среза.
- Клиент: кнопки «Все / PR / Заявки / Вопросы» (`aria-pressed`), явная кнопка «Открыть сессию» + двойной клик → `uiWorkspace.openSession(sessionId)`; без id — ручной выбор похожей сессии через `session/list` (без автоперехода/новой сессии/записи); ошибки текстом.
- `scripts/session-dispatcher.mjs`: `session` в строке inventory из `card.session` или живой заявки.
## Проверки
- `node --test infra/spiral-home/test/*.test.mjs` — 52/52; `node --test scripts/session-dispatcher.test.mjs` — 13/13; `node --check client.js` — ок.
- Живые данные (read-only, рабочее дерево): `dispatcherData({root})` → ok true, 0 ошибок, 215 работ (с двумя новыми карточками), 7 PR, 1 живая заявка, в срезе 30 работ, 3 с id сессии.
- `portal-sync --check`, `links-check`, `claim-evidence`, `inventory --write`, `session-ai-review --write` — после правок; выкладка в живой контур — отдельным шагом после мержа (не в этом PR).
- Проверено: 18.12 — тесты и смоук `dispatcherData`; UI-обработчики проверены модульным тестом (mock React): фильтр, двойной клик, `openSession`, список кандидатов, разбор и ошибка `session/list`.
- Портал: `docs/portal/plugins.md` и `docs/dsh-plugins.md` обновлены; `portal-sync --check` и `links-check` — зелёные.
## Дифф
- `infra/spiral-home/{client.js,dispatcher.mjs,index.js,package.json,CHANGELOG.md,README.md}` + тесты; `scripts/session-dispatcher.mjs`; `docs/portal/plugins.md`, `docs/portal/code-review.json`, `docs/dsh-plugins.md`, `docs/decisions/2026-12-18-spiral-dispatcher-ui.md`, `docs/sessions/active.md`, `docs/recon/inventory*.{json,md}`, `docs/history/2026-12-18-session-ai-review-sessionaab09.md`, handoff `2026-12-18-spiral-dispatcher-stage2.md`.
## Сомнения
- В живом профиле остаётся 0.9.0 до выкладки; живое дерево `/workspace/infra/spiral-home` — не origin/main (лишние вкладки), обновлять после мержа с бэкапом и без перезаписи.
- `session:` записан только в части карточек (3 из 30 в срезе); для остальных — ручной выбор кандидатов, не автопереход.
## Публикация
нет
проверено: 18.12 — тесты 52/52 и 13/13, смоук dispatcherData, ревью-цикл; выкладка не выполнялась, PR #1057 открыт.
- PR: https://github.com/vdovets/Stratum/pull/1057; после мержа — убрать дерево/ветку/заявку; журнал не требуется; после выкладки — `docs/history/2026-12-18-spiral-dispatcher-stage1.md`.
## Долги
- Нет (долгов заведено: 0).
проверено: 2026-12-18, проверки 52/52 и 13/13, смоук dispatcherData (agent, node --test)
Простыми словами: в Диспетчерской работы идут по номерам 1, 2, 3, кнопки PR/Заявки/Вопросы стали фильтрами, а кнопка «Открыть сессию»/двойной клик возвращает в чат нужной сессии; если id сессии в карточке нет — показывается ручной список похожих сессий, без самовольного выбора.
