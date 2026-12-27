# 2026-12-27 — уборка «Разгруппировано» DSH (сессии вне реестра workspace)

- Причина: в «Разгруппировано» копились сессии вне реестра рабочего пространства (вне `workspaceRegistry`, вне папок session-folders).
- Скрипт: `scripts/dsh-sessions-ungrouped.mjs` (`--status` / `--archive` / `--delete` с `--apply`, `--rollback <бэкап>`); тест `scripts/dsh-sessions-ungrouped.test.mjs` — 4/4; строка в `docs/admin-scripts.md`.
- Защита: текущая сессия, работающие сессии, линии субагентов, сессии в папках session-folders, привязанные к workspace, и обновлённые за последние 24 ч (`--min-age-hours`).
- Выполнено `--delete --apply`: цель — 84 корневые линии / 87 id (37.7 MB); удалено 87 каталогов и 87 записей projcache; 31 сессия ушла из `session/list` сразу; 56, ещё живых в памяти хоста DSH, дополнительно заархивированы и исчезнут из списка после рестарта DSH.
- Бэкап: `inbox/backups/20261227T193111Z-dsh-sessions-ungrouped/` (`sessions.tar.gz`, `projcache/`, `storage/`, `manifest.json`); откат: `node scripts/dsh-sessions-ungrouped.mjs --rollback <бэкап> --apply`.
- Осталось в «Разгруппировано» по умолчанию: 4 видимые строки (2 работающие + 2 обновлённые за последние сутки) и архивные — по `--status`.
- Добивка (28.12 00:37 МСК, по подтверждению владельца): удалены ещё 4 сессии «Разгруппировано» (`e833b4b4`, `db87e2ad`, `20bfb0b2`, `35f93f53`) — 4 каталога и 4 записи projcache, 1.6 МБ; бэкап `inbox/backups/20261227T213706Z-dsh-sessions-ungrouped/`. Все 4 были активны в памяти DSH → скрыты в архиве, исчезнут из списка после рестарта DSH. В разделе «Разгруппировано» видимых строк нет.
