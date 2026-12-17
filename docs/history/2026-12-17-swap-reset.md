# Swap-reset: безопасный сброс/очистка подкачки по команде (2026-12-17)

Диспетчерская следит за swap (устройства `/proc/swaps`, used/%, PSI MEM, `pswpin/pswpout`, zswap) и алертит при `used > 6 ГиБ` или `MEM PSI some avg60 > 5%`, но **сама swapoff не делает** — автономный сброс при нехватке RAM опасен. Для ручного/дежурного сброса добавлен guarded-скрипт `scripts/swap-reset.mjs`.

## Как работает
```bash
node scripts/swap-reset.mjs --status                 # факты + оценка, ничего не меняет
node scripts/swap-reset.mjs --apply                  # сбросить, только если занято ≥ 1024 МиБ и проверки прошли
node scripts/swap-reset.mjs --apply --force           # снять порог 1024 МиБ (проверки безопасности остаются)
node scripts/swap-reset.mjs --apply --min-swap-mb 512 # свой порог
```
Проверки перед `swapoff -a`: `MemAvailable ≥ swap_used + 1536 МиБ` и `MEM PSI some avg60 ≤ 5%`; если условия не выполнены — `skip`, без действий. После `swapoff -a` сразу `swapon -a`; при сбое/таймауте скрипт сам делает `swapon -a` (swap возвращается). Отчёт: `.tmp/optimization/swap-reset-<stamp>.json`, состояние `.tmp/optimization/swap-reset-state.json`.

## Тест 17.12
`--apply --force`: swap used **620 МиБ → 0 МиБ**, MemAvailable 4314 → 3855 МиБ, PSI MEM some avg60 0 → 0.18%, 42 running; `SWAPON_RC=0`, `ok=true`. Это разовый тест; при норме (PSI MEM ~0, swap 7.6%) регулярный сброс не нужен — по второму мнению cold pages не проблема; zswap включён.
