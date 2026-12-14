# DSH spike probe

Одноразовый host-only бандл для E0.5. Нужен, чтобы проверить жизненный цикл
DSH-плагина наблюдаемо: `install_bundle` → `list_plugins` → disable → enable →
remove. В профиле после пробы его нет; продуктом он не является.

```sh
node --test docs/experiments/dsh-spike-probe/test/*.test.mjs
```

Проверка в `plugin_manager`: запись `include:stratum-dsh-spike` должна появляться
и исчезать, а `fiberPhase` — быть `active`.
