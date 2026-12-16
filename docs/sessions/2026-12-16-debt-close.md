---
topic: Долги журнала, регламента и minimum — закрытие
branch: fix/debt-close-1216-1
worktree: .worktrees/debt-close-1216
pr: '#919'
status: ждёт ревью
date: 2026-12-16
guards: логик 6, навигатор 8, методист 4
приёмка: 0 вопросов, до/после — inbox/acceptance/2026-12-16-debt-close.md
долгов заведено: 3 / в очередь: 3
---
# Сессия 2026-12-16 — долги журнала, регламента и minimum
## Цель и контракт
Цель: закрыть P1/P2 журнала и регламента, снизить цену minimum без ИИ; готово — проверки, стражи, PR и handoff-файл.
Контракт: механические правки — скриптами; чужие ветки/PR не трогаем (PR #903 — только в открытых); прод-рестарт не делаем; секреты не выводим.
## План
1. Сверка соседей и фактов по журналу, регламенту, пресетам — done
2. Журнал/гейты: J-19/J-14, editorial-log, сортировка по time, очередь — done
3. Регламент: analytics-refresh, plane-am/pm, plane-reconcile, host-pulse, github-cycle — разобрано/передано владельцу
4. Пресеты/minimum: tool-restrict `allow: []`, context-budget — done
5. Проверки, стражи, точка сборки: инвентаризация, PR и handoff-файл — в работе
6. Портал: исходник страницы плагинов обновлён, portal-sync зелёный — выкладка после мержа
## Сделано
- Журнал: J-75 в test-plan/journal-check (каждый slug с 02.12 есть в editorial-log), добавлены строки reglament-engine/kingdom/пропуск 15.12, `time` в 16.12 RU/EN, сортировка `(date,time,slug)`, очередь №91–93 «следующий слот», J-19 сверяет заголовки.
- Регламент: analytics-refresh проходит `--allow-no-guards` с причиной; plane-digest по умолчанию SES; DSH API ходит по динамическому IP контейнера (DNS-имя `dsh` даёт 403), plane-reconcile dry-run зелёный; host-pulse разобран (напоминание об антивирусе), github-cycle 137 — разовый рестарт.
- Пресеты: `tool-restrict` с `allow: []` во всех четырёх патчах (скрывает унаследованные глобальные тулы, свои 15/18/18/27 остаются), `context-budget` выбирает свежий header по времени и печатает источник.
## Проверки
- `node scripts/journal-check.mjs` (18:10 МСК): 74 pass, 1 fail (J-19: 42 live vs 41 main — открытый PR #903), 19 notRun, total 75; J-75 pass.
- `node --test infra/spiral-home/test/*.test.mjs` (18:17 МСК) — 29/29; `plane-digest` + `plane-reconcile` + `host-pulse` — 20/20; `preset-report --check`, `context-budget --check`, `links-check`, `check-secrets` (18:22–18:30 МСК) — зелёные.
## Открыто
- Живой профиль: `minimum` уже 10/≈2 942 после deferred/tweaks (ledger:346, сессия 15:23 МСК); вставить `tool-restrict` (бэкап, рестарт DSH) и замерить новую цену (оценка файла 15/2 586, заранее не обещать); PR #903 (finance-tab) — ребейз/мерж, иначе J-19 FAIL.
- Регламент: после мержа `git -C /workspace pull --ff-only`, проверить следующие запуски; владельцу — антивирус (отметка 05.12); хвост — в handoff.
## Сомнения
- Путь `./node_modules/@stratum/spiral-home/presets/tool-restrict/index.js` считается от файла профиля; проверить на новой сессии после установки, откат — удалить строку.
- `run.sh` пишет P2-долг за exit 1 host-pulse; это шум или сигнал — решить в следующей сессии. Пересечение заявок: `docs/portal/plugins.md`, `docs/sessions/`, `docs/recon/` — соседняя заявка `session-73066809` предупреждена заметкой, правки уже в ветке.
## Публикация
нет
## Дифф
- `journal/`, `scripts/`, `infra/spiral-home/presets/`, `docs/token-budget.md`, `docs/experiments/tool-presets.md`, `docs/editorial.md`, `docs/journal.md`, `docs/journal-tests.md`, `docs/prompts/journal-release.md`, `docs/portal/plugins.md`, `docs/portal/releases.json`, `docs/recon/inventory*`, карточки/handoff.
Простыми словами: починили журнал и регламент без ИИ, а пресетам добавили страховку от лишних тулов; живую цену сверим после включения.
