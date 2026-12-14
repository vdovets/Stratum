# E2.4.1 — реальный вертикальный срез в изолированном DSH

Дата: 2026-12-14. Стенд: одноразовый `DSH_HOME` (headless), пин `0.2.2-rc.5`;
живой профиль `web` не менялся. Probe: `docs/experiments/spiral-slice-probe/slice-probe.js`,
запуск: `node scripts/e2-slice-probe.mjs <allow|reject|none>`.

## Что реально прошло

- `@stratum/tags` установлен в изолированный headless-профиль; probe загружен
  через `--patch`;
- `turn/start` дошёл до probe; `ctx.agents.get(session.id)` вернул агента;
- A (`tags.state`) и B (`module.docs`) разрешены без approval, журнал — 2 строки;
- C (`module.disable`) и D (`tags.tag`) пошли через **существующий**
  `ctx.approval.request` (через `createCtxHost`):
  - `allow` (тестовый ответчик `allowed-once`): оба разрешены, журнал 4 строки,
    effect-файл создан один раз;
  - `reject` (тестовый ответчик `rejected`): оба запрещены, effect-файл не создан,
    журнал 2 строки (только A/B);
  - `cancel` (тестовый ответчик `cancelled`): C/D запрещены, effect не создан, журнал 2;
  - `timeout` (ответчик молчит, `AbortSignal` через `request.signal`): C/D запрещены, effect не создан, журнал 2;
  - `none` (без ответчика, headless): D запрещён, effect не создан, журнал 2.

## Чего ещё нет

- reload-без-дублей не проверен этим прогоном; `timeout` проверен через `AbortSignal`, но не через ожидание ответчика 15 минут;
- тестовый ответчик в probe — не владелец и не установлен в живой профиль;
- живое подключение `@stratum/tags` к adapter и UI не делались — отдельное C-«да»;
- `MISSING_CREDENTIAL` в конце — ожидаемый headless-выход без ключа, не провал.

## Вывод

Основной путь «реальный DSH → модуль → политика A–D → существующий approval →
effect → журнал» подтверждён; отказ не создаёт side effect. E2.4.1 остаётся
`doing`: до закрытия нужны timeout/reload проверки и честная граница тестового
ответчика.
