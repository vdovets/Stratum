---
topic: Регламент — один открытый долг на задачу (шум host-pulse)
branch: fix/reglament-dedup-1216
worktree: .worktrees/reglament-dedup-1216
pr: —
status: в работе
date: 2026-12-16
guards: логик 4, навигатор 5, методист 3
приёмка: 0 вопросов — фикс по handoff (docs/sessions/2026-12-16-dolgi-next.md)
долгов заведено: 0 / в очередь: 0
---
# Сессия: регламент — без дублей долгов
## Цель и контракт
Цель: убрать ежедневный шум P2-долгов host-pulse, сохранив сигнал.
Контракт: пока открыт долг `регламент <id> упал: код <rc>`, повтор с тем же
кодом пишется только в лог и runs.jsonl; другой код/задача — новая строка.
## План
1. run.sh: дедупликация по задаче и коду, env-пути для теста — done
2. Тест 5 сценариев, README + `/engine.html` (портал 1.42.13) — done
3. Стражи: логик 4, навигатор 5, методист 3 — done; PR, затем `pull --ff-only` — ждёт
Портал: `/engine.html` обновлён (1.42.13), выкладка — после «да»
## Что сделано
- `infra/reglament/run.sh`: дедупликация; `scripts/reglament-run.test.mjs` (5 тестов).
- `infra/reglament/README.md`, `docs/tasks/README.md`, `docs/portal/engine_page.py`.
- Закрыта карточка #923 (`docs/sessions/2026-12-16-journal-finance.md`).
## Проверки
- `node --test scripts/reglament-run.test.mjs` — 5/5; `bash -n run.sh`; `portal-sync --check`.
- `journal-check` на main — 75/75 (J-19 закрыт PR #923), `links-check` чисто.
## Открыто
- После мержа: `git -C /workspace pull --ff-only`, выкладка портала 1.42.13 (после «да»).
## Сомнения
- Правило общее: повтор того же кода не плодит долг, но новый код заводит строку.
## Публикация
нет
## Дифф
- `infra/reglament/run.sh`, `infra/reglament/README.md`, `scripts/reglament-run.test.mjs`,
  `docs/tasks/README.md`, `docs/portal/{engine_page.py,build.py,CHANGELOG.md}`,
  `docs/recon/inventory*`, `.github/workflows/plugins-ci.yml`, карточки сессий.
Простыми словами: повторное падение той же задачи с тем же кодом не дублирует
долг в ledger, пока прошлый открытый долг не закрыт.
