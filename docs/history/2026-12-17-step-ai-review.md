# Видимый итог «без ИИ»: правило R-27, инструмент, твик и вкладка (17.12.2026)

PR #981 влит squash `371853a1` (https://github.com/vdovets/Stratum/pull/981); портал 1.44.4 выложен (тег `portal-v1.44.4`).

## Что сделано
- Правило **R-27** (проект + глобальный стандарт владельца): в каждом рабочем шаге план содержит пункт про анализ без ИИ (предпоследний «Итог сессии: ИИ/математика»), после каждого блока — строка «Без ИИ: …» (что и как сделано без ИИ и что можно было скриптом).
- Инструмент `scripts/session-ai-review.mjs`: `--write` собирает механику без ИИ и пишет **уникальный по сессии** файл `YYYY-MM-DD-session-ai-review-<session>.md` (без `DSH_SESSION_ID` — прежнее имя; `SESSION_AI_REVIEW_FILE` — явный путь), `--check` проверяет заполненное суждение; `--stdout/--force`; тесты 5/5 `scripts/session-ai-review.test.mjs`. Старый `docs/history/2026-12-17-session-ai-review.md` не перезаписывается.
- Видимость: R-27 — вкладка портала «Карта правил» (`docs/portal/rules.md`), инструмент — «Инструменты» (`docs/portal/tools.md`); Spiral UI 0.8.0 (37 тестов) — вкладка **«Без ИИ»** (правило, инструмент, последний итог сессии read-only из `/api/stratum-spiral-home/state`).
- Твик с галкой: `@stratum/token-tweaks` 0.2.5 `stepNoAiSummary` (default true) → `@stratum/no-ai-window` 0.2.1 добавляет напоминание в красное окно; тесты 12/12 (token-tweaks + no-ai-window); вкладка «Экономия» покажет галку после рестарта.
- Vision-долги: `@stratum/vision-guard` 0.1.1 — `tools.guard` запрещает агенту write/edit/apply_patch и изменяющий bash по `var/token-tweaks.json` и `*/vision-guard.json`; `DETAIL.md` + `LICENSE`; замер схемы `read_image`: **349 символов ≈ 88 токенов** (input schema name+description+parameters, оценка chars/4) — столько скрывает барьер из схемы инструментов после активации.
- Staging: `scripts/dsh-install-plugins.sh 20261217-step-ai-012 dsh-token-tweaks dsh-no-ai-window dsh-vision-guard` (бэкап `profile-backups/20261217-step-ai-012`), дозаливка исправленного vision-guard 0.1.1 — штамп `20261217-step-ai-013`, профиль web уже содержит vision; активация и pwm3 — в тихое окно (`node scripts/dsh-restart-guard.mjs --apply`). Проверка 17.12: `мост active 0/queued 0`, но `ОТКАЗ: идут ходы` — 4 активных сессии (включая нашу, `session-d7d7a719…`), поэтому рестарт/pwm3 не выполнялись.

## Где видно / как проверить
- Портал 1.44.4: «Карта правил» → R-27; «Инструменты» → «Итог шага/сессии: ИИ и математика»; `docs/portal/CHANGELOG.md`.
- Spiral UI: вкладка «Без ИИ» (после синхронизации main/рестарта DSH).
- `node --test scripts/session-ai-review.test.mjs infra/dsh-no-ai-window/test/*.test.mjs infra/dsh-token-tweaks/test/*.test.mjs infra/dsh-vision-guard/test/*.test.mjs infra/spiral-home/test/*.test.mjs`.

## Почему не было видно до этого
- Правило жило текстом в AGENTS/доках, но не было в реестре правил (R-27) и не выводилось в «Карту правил»; инструмента не было в реестре инструментов; `session-ai-review` писал файл только по дате и упирался в чужой файл дня (`отчёт уже есть`) при `--write`; в Spiral UI не было вкладки; в глобальном стандарте не было строки «Без ИИ» и пункта про анализ в плане; не было runtime-напоминания/твика.

## Ограничения и откат
- Барьер/твик/вкладка Spiral UI активны только после тихого рестарта DSH и синхронизации main; pwm3 применяется отдельно в тихое окно. Граница доверия: барьер защищает от случайного vision и записи файлов инструментами, но не является песочницей против модели с полным доступом к хосту; `/allow`-маршрут без отдельной аутентификации — долг.
- Откат staging: `scripts/dsh-install-plugins.sh --rollback 20261217-step-ai-012 dsh-token-tweaks dsh-no-ai-window` + вернуть `dsh-vision-guard` из бэкапа каталога; портал — тег `portal-v1.44.3` (предыдущий релиз перед 1.44.4).
