# @stratum/token-tweaks 0.1.0

Галки «Экономия» в сайдбаре DSH: включение/выключение оптимизаций токенов.

- **Ранняя компакция** — `compaction.thresholdRatio 0.4`, `retainRatio 0.06` (база 0.6/0.1); применяется сразу.
- **Короткая обрезка выводов** — `toolResultPruner` 4096 символов (head 2048 / tail 512); применяется сразу.
- **Hot-list** — `deferSkill`, `deferSubagentFork` (по умолчанию включены), `deferSubagent`, `deferWorkflow` (по умолчанию выключены); читаются `@stratum/deferred-tools` 0.3.0 на первом шаге новой сессии.
- Настройки — `var/token-tweaks.json`; маршруты `/api/stratum-token-tweaks/state` и `/set`.
- Откат: снять плагин или вернуть галки; базовые значения сервисов запоминаются при запуске.
- Тесты: `node --test test/*.test.mjs`.
