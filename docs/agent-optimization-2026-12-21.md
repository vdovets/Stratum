# Оптимизация правил, скилов и плагинов (21.12.2026)

Повод: аудит показал сломанные скилы, 4 конкурирующих шаблона плана, ложные отказы
guard'а на чтение и завышенную в ~36 раз оценку стоимости новой сессии в красном окне.
Задача владельца — жёсткий вариант P0–P2: чинить или вырезать и записывать в долги.

## P0 — скилы ожили (проверка 0 ИИ)

- [goal-plan/SKILL.md](../.agents/skills/goal-plan/SKILL.md): убран дубль ключа `name`
  (YAML-парсер DSH молча отбрасывал файл).
- [zodchy/SKILL.md](../.agents/skills/zodchy/SKILL.md): `description` в кавычках
  (двоеточие в скаляре ломало YAML).
- Новый [scripts/skills-check.mjs](../scripts/skills-check.mjs) + тест: плоский парсер
  фронтматтера ловит дубль ключей, `: ` без кавычек, `name != каталог`, `description > 100`;
  шаг в `preflight.sh` и `pr-ready.mjs`. Приёмка: 14/14 проектных скилов валидны.

## P1 — один канон, честные метрики, меньше ложных отказов

- План: канон 6 пунктов — «Контекст и рамка» → «Работа» → «Проверки» (включая
  «точка сборки: инвентаризация») → «Стражи и публикация» → «Итог сессии: ИИ/математика» →
  «Портал: …». Синхронизированы `AGENTS.md`, `docs/plan-and-goal.md`,
  `docs/agents-details.md`, `docs/inventory-system.md`, скилл `goal-plan`;
  `install-global-goal-plan.mjs` берёт блок из `docs/agents-global.md` (один источник);
  `goal-plan-check.mjs` требует последний «Портал: …» и предпоследний «Итог сессии».
- `vision-guard` 0.1.3: bash-guard блокирует только запись в файлы состояния
  (редирект в сам файл, tee/cp/mv/rm/sed -i, запись через переменную/скрипт);
  `2>&1`, `>/dev/null`, упоминание имён в `grep`/`node -e` без записи проходят.
- `control` 0.8.2: `profiles/*/package.json` и `pnpm-lock.yaml` читаются без вопроса
  (сверка плагинов), `cordis.patch.yml` и бэкапы защищены.
- `no-ai-window` 0.2.2: «старт новой сессии» ≈8,5k берётся из
  `docs/tasks/savings-baseline.json` `newSessionPrompt` (обновление —
  `node scripts/context-budget.mjs --write-baseline`), средний запрос за 14 дн. ≈346k
  подписан отдельно; окно не вставляется повторно на следующем шаге того же сообщения.
- `deferred-tools` 0.3.1 и `vision-guard` 0.1.3: снятие плагина выключает фильтр
  `tools.definitions` даже при чужом wrapper сверху (`disposed`).

## P2 — дубли и долги

Вырезать сразу в живом профиле нельзя (нужен тихий рестарт и «да»), поэтому в
[backlog.md](backlog.md) заведены долги: свернуть плагины-обёртки в Spiral UI,
синхронизировать `plugins-live` с `infra` после мержа, один источник версий плагинов,
строгий YAML-парсер скилов, уточнение классификатора окна, baseline по закреплённому пресету.

## Замеры

- `node scripts/context-budget.mjs`: старт сессии по свежему header — 8 550 токенов
  (AGENTS 3 835 + скиллы 209 + ядро 4 318 + MCP 188); до правок — 9 541 (AGENTS 3 807 +
  скиллы 211 + ядро 5 335 + MCP 188). Ядро упало из-за уже включённого deferred-режима
  (12 инструментов в свежем header вместо 22), не из-за этой правки; скилы −2 симв.
- Красное окно до: «новая сессия DSH: ≈345 779 токенов»; после: «старт новой сессии
  DSH: ≈8 550» + «средний запрос за 14 дн.: ≈345 779».
- Дублирование окна: 1 notice на сообщение пользователя вместо 1 на шаг (≈250 симв.
  окна × шаги; экономия считается token-report после рестарта DSH).

## Проверки

- `node --test scripts/skills-check.test.mjs scripts/goal-plan-check.test.mjs scripts/install-global-goal-plan.test.mjs`
- `node --test infra/dsh-vision-guard/test/*.test.mjs infra/dsh-deferred-tools/test/*.test.mjs infra/dsh-no-ai-window/test/*.test.mjs infra/dsh-control/test/*.test.mjs`
- `node scripts/context-budget.mjs --check`; `node scripts/skills-check.mjs`; `node scripts/pr-ready.mjs`.

## Активация

Плагины в этом PR не выложены: после мержа — `scripts/dsh-install-plugins.sh <штамп>`
для `dsh-no-ai-window` / `dsh-deferred-tools` (см. `docs/dsh-plugins.md` § 21.12) и тихий
рестарт DSH; до рестарта живой процесс на старых модулях, откат — `--rollback` + рестарт.

## Итог сессии: ИИ/математика

- Скриптами (0 ИИ): разбор YAML-фронтматтеров, замер старта (`context-budget`), тесты (141), генерация карт/реестров/инвентаря, проверка guard'ов на фикстурах.
- ИИ — только на суждение: выбор единого канона плана, решение что вырезать сейчас, а что в долги, формулировки правил.
- В скрипты перенесено: `scripts/skills-check.mjs` (в preflight/pr-ready), `context-budget --write-baseline`, `goal-plan-check` — последний/предпоследний пункты плана.
- Осталось в долгах: свернуть обёртки в Spiral UI, синк `plugins-live`/`infra`, один источник версий, строгий YAML, классификатор окна, baseline по пресету.
