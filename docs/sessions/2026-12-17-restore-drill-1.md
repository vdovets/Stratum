---
topic: Restore-drill из restic — скрипт, таймер, проверка
branch: feat/restore-drill-1
worktree: .worktrees/restore-drill-1
pr: —
status: в работе
date: 2026-12-17
guards: логик 1, навигатор 1, методист 1
---
# Сессия 2026-12-17 — restore-drill
## Цель и контракт
Цель: ежеквартальная проверка восстановления из restic с замером времени.
Контракт: только чтение; restore latest в /tmp; файлы/размер/sha256/PRAGMA integrity_check; /tmp чистится; отчёт/статус; таймер 15.01/04/07/10 04:30; установка с бэкапом и откатом.
## Сделано
- `infra/backup/restore-drill.sh` + `restore-drill.{service,timer}`; `scripts/install-restore-drill.sh` (`--apply [--enable]`, `--rollback`, `--status`; бэкап `inbox/backups/<штамп>-restore-drill`).
- `docs/backup-checks.md` (раздел), `docs/admin-scripts.md` (строка).
## Проверки
- `bash -n` для restore-drill.sh и install-restore-drill.sh; живой прогон — после мержа PR.
## Открыто
- После мержа: установка и ручной прогон (`RESTORE_DRILL_REPORT=/srv/stratum/volume/docs/reports/restore-drill-2026-12-17.md`), история и отчёт в docs.
- долгов заведено: 0 / в очередь: 0.
## Сомнения
- Выбор файлов (runbook/counter.db/backup script) — репрезентативная выборка, не весь объём; полный restore не делаем из-за времени/места.
- приёмка: 0 вопросов, до кода; носитель /root/.dsh/attachments/v1/files/a1/a16e28369ed632c03769ad6e6091bc5ed2389f9107ac417cfc8d70f25ce65388/2026-12-17-server-industrial-standard.md (handoff 17.12).
## Публикация
нет
## Дифф
- `infra/backup/restore-drill.{sh,service,timer}`, `scripts/install-restore-drill.sh`, `docs/backup-checks.md`, `docs/admin-scripts.md`, карточка.
Простыми словами: раз в квартал система сама восстанавливает тестовые файлы из бэкапа и проверяет, что база цела и время восстановления уложилось.
