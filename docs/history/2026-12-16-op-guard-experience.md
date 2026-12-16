# 2026-12-16: op-guard и реестр опыта «урок → правило → где проверяется»

## Что
- `scripts/op-guard.sh`: общий каркас «бэкап → выполнение → проверка → откат» с журналом `var/ops-journal.log`; коды 2–6 при сбоях и откате; тест 4 случая.
- `docs/experience/registry.json` + `scripts/experience.mjs`: 9 записей «урок → правило → где проверяется»; `--check` валидирует id и существование путей, `--query` ищет; `docs/experience/README.md`.
- `docs/admin-scripts.md`: строки op-guard и реестра опыта.

## Где видно
- Портал 1.42.12, `docs/portal/plugins.md`.

## Проверки
- `node --test scripts/op-guard.test.mjs scripts/experience.test.mjs` — 6/6.
- `node scripts/one-gate.mjs` — 10/10; `pr-ready`, `check-branch`, `check-secrets`.

## Откат
- `git revert` коммита PR; живые сервисы не менялись. Для новых операций откат — `git checkout --` изменённых файлов/как указано в `docs/admin-scripts.md`.
