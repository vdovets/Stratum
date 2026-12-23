## 0.2.6 — 2026-12-23
- Метрики сессии: считаются только реальные пользовательские сообщения (без agent-instructions/runtime-context/skill-catalog/time-context/no-ai-window/goal/compact-checkpoint), добавлены turns/steps/compactions; компакция контекста — firm-триггер `time` (`reason=compacted`), поэтому после авто-сжатия DSH «пора переносить» не пропадает; `requests>=25` сохраняется и после сжатия; клиент проверяет uiWorkspace до POST /make.

# @stratum/session-handoff

## 0.2.5 — 2026-12-21
- E6.16: handoff по умолчанию — карточка `docs/sessions/YYYY-MM-DD-<тема>.md` (≤40 строк, проходит `check-session-card`: цель/контракт, сделано, ветка/PR, следующий шаг, не трогать, проверки, дифф, сомнения, публикация «нет», долги); короткий промт «Прочитай файл docs/sessions/... и продолжай»; имя файла — транслит темы, без перезаписи (`-2`, `-3`); `parseHandoffCard`/`readHandoff` восстанавливают состояние по файлу. Старый `inbox/handoff-*.md` доступен при `target: 'inbox'`.
- `state` честно помечает источник метрики: `metricSource: session-log-usage`, `tokenMeter: false` (DSH не отдаёт `/context/token-meter`; процент — из последнего `usage` и `request/context.contextWindow`).

## 0.2.4 — 2026-12-21
- Кольцо процента и полоска handoff — в одной строке дока: убран `DOCK_CSS` с `flex-wrap:wrap` и полноширинным баннером; компактная inline-полоска заполнения контекста с меткой порога, подпись «пора переносить» только на пороге.
- `state` отдаёт `verdict`/`reason`/`nudge`/`thresholdPct`/`largeWindowTimeTokens`; для окон ≥500k абсолютный порог 400k токенов, мягкая ступень с 50% / 250k; причина срабатывания называется в подписи.

## 0.2.3 — 2026-12-17
- Рамка «Бюджет сессии»: динамическая ширина/высота по тексту (перенос строк, `[data-composer-dock]` wrap), видимое «попадание в кеш», подсказка о порогах; переход — по кнопке, не автоматически.

## 0.2.2 — 2026-12-17
- Бюджет сессии: `state` отдаёт `pressure`, `contextPct`, `cachePct`, `savingsPerStep`, `savingsNext5`, `contextWindow`, `reminder` из `assistant/message.data.usage` и `request/context.data.contextWindow`.
- Рамка в `conversation.composer.dock` с кнопкой «Сделать handoff и перейти» при пороге 65% контекста, 25 запросах с давлением ≥80k или экономии ≥60k токенов на шаг.

## 0.2.1 — 2026-12-16
- Черновик handoff: таймаут 12 с (было 8 с), num_predict 80 — замер CPU 9,2 с на 100 токенов давал вечный фолбэк.

## 0.2.0 — 2026-12-16
- Необязательный черновик handoff локальной мини-ИИ по галке `localAiHandoff`, таймаут 8 с, детерминированный фолбэк.

## 0.1.0 — 2026-12-16
- Вкладка «Переход»: напоминание о коротких сессиях, handoff из лога и долгов, переоткрытие с промтом.
