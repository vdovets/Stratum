---
topic: «Простыми словами»: норма ceil(шагов/40) сведена с правилами и тестом
branch: docs/blocks-threshold-1216
worktree: .worktrees/blocks-threshold-1216
pr: —
status: в работе
date: 2026-12-16
guards: логик 5, навигатор 3, методист 4
приёмка: 0 вопросов, до/после — нет (правка правил и теста по факту долга ledger:363)
долгов заведено: 0 / в очередь: 0
---
# Сессия 2026-12-16 — «Простыми словами»: норма и текст правил
## Цель и контракт
Цель: свести текст правила «Простыми словами» с `scripts/lib/blocks-threshold.mjs` (`ceil(шагов/40)`).
Контракт: одна формулировка в AGENTS/plan-and-goal/protocol/agents-details, пояснение про нижнюю границу, тест на 74 шага и 1/2/3 строки.
## План
1. Найти все формулировки правила и расхождение с порогом — done
2. Свести текст в правилах и комментарии модуля — done
3. Добавить тест на пример долга (74 шага) — done
4. Портал: снимок релизов пересобран (запись #930 из main) — done
## Сделано
- `AGENTS.md`, `docs/plan-and-goal.md`, `docs/spiral/protocol.md`, `docs/agents-details.md`: норма — не меньше `ceil(шагов/40)` строк за сессию (минимум одна), «в конце блока» — где ставить строку; ниже порога — предупреждение, отказ только при нуле строк.
- `scripts/lib/blocks-threshold.mjs`: комментарий синхронизирован с правилами.
- `scripts/lib/blocks-threshold.test.mjs`: добавлены 74 шага → 2; 1 строка — ниже нормы, 2–3 — проходят.
- `docs/portal/releases.json`: пересобран снимок (запись #930 пришла из main).
- `scripts/session-close.mjs`, `scripts/recall.mjs`: текст предупреждений приведён к норме `ceil(шагов/40)` (нашёл Методист).
## Проверки
- `node --test scripts/lib/blocks-threshold.test.mjs` — 2/2; `node scripts/context-budget.mjs --check` — 12 инструментов, ядро 4318 токенов; `node scripts/pr-ready.mjs` — чисто; `node scripts/portal-sync.mjs --check` — зелёный; `bash scripts/check-secrets.sh` — чисто.
## Открыто
- Закрыть строку долга в `inbox/duty/ledger.md:363` после мержа PR.
## Сомнения
- Блоки скрипт по-прежнему не считает: порог — нижняя граница; P3-процесс: строки «Простыми словами» после блоков в сессии не было.
## Публикация
нет
## Дифф
- `AGENTS.md`, `docs/plan-and-goal.md`, `docs/spiral/protocol.md`, `docs/agents-details.md`, `scripts/lib/blocks-threshold.{mjs,test.mjs}`, `docs/portal/releases.json`, карточка, `docs/sessions/active.md`.
Простыми словами: правило и скрипт теперь говорят одно и то же — минимум одна строка «Простыми словами» на каждые 40 шагов, а ставить её по-прежнему нужно в конце блока.
