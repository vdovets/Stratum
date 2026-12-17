# @stratum/token-tweaks 0.2.1

Галки «Экономия» в сайдбаре DSH: включение/выключение оптимизаций токенов.

- **Ранняя компакция** — `compaction.thresholdRatio 0.4`, `retainRatio 0.06` (база 0.6/0.1); применяется сразу.
- **Короткая обрезка выводов** — `toolResultPruner` 4096 символов (head 2048 / tail 512); применяется сразу.
- **Hot-list** — `deferSkill`, `deferSubagentFork` (по умолчанию включены), `deferSubagent`, `deferWorkflow` (по умолчанию выключены); читаются `@stratum/deferred-tools` 0.3.0 на первом шаге новой сессии.
- Настройки — `var/token-tweaks.json`; маршруты `/api/stratum-token-tweaks/state` и `/set`.
- Откат: снять плагин или вернуть галки; базовые значения сервисов запоминаются при запуске.
- **ИИ-разгрузка (0.2.1):** вторая вкладка «ИИ-разгрузка» с галками `localAiEnabled`, `localAiHandoff`, `localAiDebts`, `localAiFacts`, `localAiExplain`, `localAiReport`; по умолчанию задачи выключены (мастер включён). `ai.mjs` — задачи qwen2.5:1.5b с таймаутом 30 с (handoff 12 с), num_predict 120 и детерминированным фолбэком; маршрут `POST /api/stratum-token-tweaks/ai/run`, CLI `node scripts/local-ai-tasks.mjs <handoff|debts|facts|explain|report>`; A/B и handoff читают те же галки.
- Тесты: `node --test test/*.test.mjs`.

- **0.2.3:** галка `autoContinue` («Тихие рестарты и разрывы») — по умолчанию включена; `scripts/prompt-session.mjs` не досылает промт при выключенной галке, `@stratum/reconnect` показывает чип связи только при выключенной.

- **0.2.4:** галка `visionGuard` («Барьер vision (read_image)») — по умолчанию включена; `@stratum/vision-guard` читает её из `var/token-tweaks.json`; снятая галка разрешает vision/read_image.

- **0.2.5:** галка `stepNoAiSummary` («Итог шага «Без ИИ»») — по умолчанию включена; `@stratum/no-ai-window` читает её из `var/token-tweaks.json` и добавляет напоминание в красное окно.
