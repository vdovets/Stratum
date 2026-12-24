# @stratum/session-handoff 0.2.7

Кнопка «Переход» в сайдбаре DSH: напоминает, что короткая сессия (1 вопрос —
1–3 шага) дешевле, собирает handoff ≤40 строк из последнего диалога и долгов,
открывает новую сессию с готовым промтом в поле ввода.

- Маршруты `/api/stratum-session-handoff/state` и `/make`.
- `make` читает лог сессии (zstd JSONL), берёт последнюю просьбу и последний ответ,
  последние открытые долги из `inbox/duty/ledger.md`, пишет `inbox/handoff-*.md`.
- Кнопка создаёт новую сессию через `uiWorkspace.startSession` с промтом
  «Прочитай … и продолжай» (нужно нажать Enter). Модель не вызывается, если галка `localAiHandoff` выключена (по умолчанию); при включённой — qwen, таймаут 12 с и фолбэк.
- **Локальная ИИ (0.2.1):** если в `var/token-tweaks.json` включены `localAiEnabled` и `localAiHandoff`, `makeHandoff` делает необязательный черновик «Что сделано» через qwen2.5:1.5b с таймаутом 12 с (num_predict 80); при сбое/выключенной галке — детерминированный handoff.
- **Бюджет сессии (0.2.2):** `state` читает `assistant/message.data.usage` (последний шаг) и `request/context.data.contextWindow`; `pressure = inputTokens + cacheReadTokens + cacheWriteTokens`, `contextPct = pressure / contextWindow * 100`, `cachePct = cacheReadTokens / pressure * 100`, `savingsPerStep = max(0, pressure − 26000)`, `savingsNext5 = savingsPerStep * 5`. Рамка в `conversation.composer.dock` (id `session-handoff-budget`, опрос раз в 15 с) появляется при `contextPct ≥ 65%` ИЛИ (`requests ≥ 25` и `pressure ≥ 80 000`) ИЛИ `savingsPerStep ≥ 60 000`; кнопка «Сделать handoff и перейти».
- Тесты: `node --test test/*.test.mjs`.

**0.2.7 (23.12.2026):** «Следующий шаг» handoff больше не берёт первый старый долг из ledger — явный `next`, затем последняя метка в последнем ответе («Следующий шаг»/«Next step»/«TODO», а «Дальше»/«Далее»/«Что дальше»/«Осталось»/«Остаётся» — с двоеточием/тире или заголовком/болдом; нумерация и эмодзи снимаются), иначе цель сессии (короткие «продолжай/да/ок» пропускаются); долги остаются в «Сомнениях»/«Долги». Клиент показывает версию 0.2.7.

**0.2.6 (23.12.2026):** сообщения в handoff — только реальные пользовательские (source.kind user/без source), инъекции агента/цели/времени/сжатия не попадают в «Цель» и счётчик; считаются turn/start, шаги с usage и сжатия контекста (compact-checkpoint). Сжатие контекста — самостоятельный firm-триггер `verdict=time` (`reason=compacted`), поэтому индикатор не исчезает после авто-сжатия DSH; `requests>=25` работает и после сжатия. Кнопка в клиенте проверяет uiWorkspace до POST /make (нет orphan-карточки).
