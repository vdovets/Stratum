# @stratum/session-handoff

## 0.2.2 — 2026-12-17
- Бюджет сессии: `state` отдаёт `pressure`, `contextPct`, `cachePct`, `savingsPerStep`, `savingsNext5`, `contextWindow`, `reminder` из `assistant/message.data.usage` и `request/context.data.contextWindow`.
- Рамка в `conversation.composer.dock` с кнопкой «Сделать handoff и перейти» при пороге 65% контекста, 25 запросах с давлением ≥80k или экономии ≥60k токенов на шаг.

## 0.2.1 — 2026-12-16
- Черновик handoff: таймаут 12 с (было 8 с), num_predict 80 — замер CPU 9,2 с на 100 токенов давал вечный фолбэк.

## 0.2.0 — 2026-12-16
- Необязательный черновик handoff локальной мини-ИИ по галке `localAiHandoff`, таймаут 8 с, детерминированный фолбэк.

## 0.1.0 — 2026-12-16
- Вкладка «Переход»: напоминание о коротких сессиях, handoff из лога и долгов, переоткрытие с промтом.
