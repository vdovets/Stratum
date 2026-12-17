# Restore-drill из restic — 17.12.2026

Основание: handoff 17.12 (P1.3), одобрено владельцем; PR #965
(https://github.com/vdovets/Stratum/pull/965, merge `13d59465`).

## Что сделано

- Установлен `restore-drill.sh` и юниты `restore-drill.service/.timer` из
  worktree `restore-drill-1` (`install-restore-drill.sh --apply --enable`):
  бэкап перед установкой — `inbox/backups/20261217T091916Z-restore-drill`.
- Таймер включён: следующий запуск — 15.01.2027 04:30 CET (далее 15.04/15.07/15.10).
- Ручной прогон (read-only) с отчётом в репозиторий:
  `RESTORE_DRILL_REPORT=/srv/stratum/volume/docs/reports/restore-drill-2026-12-17.md
  /usr/local/bin/restore-drill.sh`.

## Результат прогона

- Снимок `a073304d` (17.12 07:30:28 CET / 06:30 UTC), длительность **1 с**;
  восстановлено **3/3** файла (166 651 Б): `docs/runbook.md`, `counter.db`,
  `stratum-backup.sh`; sha256 — match; `PRAGMA integrity_check` counter.db — **ok**.
- Отчёт: `docs/reports/restore-drill-2026-12-17.md`; state на хосте:
  `/var/lib/stratum/restore-drill.json` (`result=PASS`).

## Проверка/статус

```bash
sudo bash scripts/install-restore-drill.sh --status
systemctl list-timers restore-drill.timer
```

## Откат

```bash
sudo bash scripts/install-restore-drill.sh --rollback /srv/stratum/volume/inbox/backups/20261217T091916Z-restore-drill
```
Вернёт/удалит `/usr/local/bin/restore-drill.sh` и юниты, выключит таймер.
