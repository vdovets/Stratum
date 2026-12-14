# DSH spike probe

Одноразовый host-only бандл для E0.5. Нужен, чтобы проверить жизненный цикл
DSH-плагина наблюдаемо: `install_bundle` → `list_plugins` → disable → enable →
remove. В профиле после пробы его нет; продуктом он не является.

```sh
node --test docs/experiments/dsh-spike-probe/test/*.test.mjs
```

Проверка в `plugin_manager`: запись `include:stratum-dsh-spike` должна появляться
и исчезать, а `fiberPhase` — быть `active`.

## Живое событие (изолированный профиль)

`event-probe.js` подключается через `--patch` в изолированный `DSH_HOME`:

```sh
DSH_HOME=/tmp/dsh-spike-home dsh headless --patch docs/experiments/dsh-spike-probe/event-overlay.yml "Reply with exactly: ok"
```

Ожидаемы `SPIKE_LOADED`, `SPIKE_EVENT session/created …` и типы
`session/event`: `permission/preset`, `sandbox/mode`, `approval/policy`,
`agent/inbox/spliced`, `turn/start`, `step/start`. Модель без credential
не вызывается — это ожидаемая граница пробы. Живой профиль `web` не трогаем.

## Approval (изолированный headless)

```sh
DSH_HOME=/tmp/dsh-spike-home dsh headless --patch docs/experiments/dsh-spike-probe/approval-overlay.yml "Reply with exactly: ok"
# SPIKE_APPROVAL outcome=unavailable

SPIKE_APPROVAL_POLICY=never DSH_HOME=/tmp/dsh-spike-home dsh headless --patch docs/experiments/dsh-spike-probe/approval-overlay.yml "Reply with exactly: ok"
# SPIKE_APPROVAL policy=never
# SPIKE_APPROVAL outcome=rejected
```

`approval.request` вызывается из `setTimeout`, потому что синхронный вызов
внутри слушателя `session/event` даёт `session append cannot reenter while
another append is being published`.
