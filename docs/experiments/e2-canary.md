# E2.3 — ночная канарейка против upstream

Дата: 2026-12-14. Используется существующий `.github/workflows/dsh-canary.yml`
и `docs/experiments/dsh-spike-probe/event-probe.js`; новый скрипт только
проверяет upstream-версию, установленную workflow.

## Что добавлено

- `dsh-canary.yml`: второй job `upstream` ставит `@deepseek-ai/dsh@latest` и
  запускает `scripts/dsh-upstream-canary.mjs`;
- скрипт в одноразовом `DSH_HOME` проверяет `SPIKE_LOADED` и
  `SPIKE_EVENT session/created`; версия может отличаться от pin — тогда в
  выводе `unverified/unsupported`, но зелёный означает «событие дошло»;
- красный результат означает «не обновлять DSH», а не «остановить работу»:
  workflow ночной, не PR-гейт; пин и закреплённый job `canary` остаются.

## Локальный прогон

```sh
node scripts/dsh-upstream-canary.mjs
# upstream canary ok: DSH 0.2.2-rc.5; adapter pin 0.2.2-rc.5 (supported);
# event probe loaded; session/created observed
```

Живой профиль не читался и не менялся; секреты не нужны. Первый ночной
upstream-прогон — после мержа PR.

## Отчёт и решение

Результат виден в GitHub Actions (job `upstream`) и в артефакте
`dsh-upstream-canary` (`upstream-canary.log`). Зелёный не обновляет DSH сам:
владелец читает версию и отчёт, потом решает, поднимать ли пин. Красный
означает «обновление не готово», работу и PR он не блокирует. Новую версию
пишим только после её зелёного прогона и отдельного решения владельца.
