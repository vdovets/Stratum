# Твики экономии и окно перехода (16.12.2026)

## Что добавлено
- `@stratum/token-tweaks` 0.1.0: вкладка «Экономия» (галки) — ранняя компакция 0.4/0.06, прунер 4096/2048/512, скрытие skill/subagent_fork (по умолчанию) и subagent/workflow (по галке) за tool_search; настройки `var/token-tweaks.json`.
- `@stratum/deferred-tools` 0.3.0: читает твики на первом шаге новой сессии (снимок на сессию, без смены схемы посреди неё).
- `@stratum/session-handoff` 0.1.0: вкладка «Переход», handoff ≤40 строк из последнего лога и долгов, кнопка открывает новую сессию с промтом.
- AGENTS: проект 11 164 → 7 916 байт; глобальный 6 653 → 2 660 байт (бэкап `/opt/stacks/dsh/home/AGENTS.md.bak-20261216-token-diet`).

## Проверка/откат
- Тесты: `node --test infra/dsh-deferred-tools/test/*.test.mjs infra/dsh-token-tweaks/test/*.test.mjs infra/dsh-session-handoff/test/*.test.mjs` — 13/13.
- Установка — после мержа: плагины в `/root/.dsh/plugins-live`, `token-tweaks` и `session-handoff` в профиль, рестарт DSH с бэкапом профиля; галки проверяются в сайдбаре.
- Откат: снять плагин/строку профиля; галки вернуть; глобальный AGENTS — из `.bak-20261216-token-diet`.
