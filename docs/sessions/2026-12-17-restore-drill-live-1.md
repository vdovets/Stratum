---
topic: Restore-drill — живой прогон и отчёт
branch: docs/restore-drill-live-1
worktree: .worktrees/restore-drill-live-1
pr: —
status: в работе
date: 2026-12-17
guards: логик 1, навигатор 1, методист 1
---
# Сессия 2026-12-17 — restore-drill live
## Цель и контракт
Цель: установить restore-drill на хост, прогнать вручную и зафиксировать результат.
Контракт: только чтение; PASS по 3 файлам и integrity_check; таймер enabled; отчёт и откат описаны.
## Сделано
- `install-restore-drill.sh --apply --enable` (бэкап `20261217T091916Z-restore-drill`); таймер enabled/active, следующий запуск 15.01.2027 04:30 CET.
- Ручной прогон: снимок `a073304d`, 3/3 файла (166 651 Б), sha256 match, counter.db integrity ok, 1 с; `docs/reports/restore-drill-2026-12-17.md`.
- `docs/history/2026-12-17-restore-drill.md`; раздел в `docs/backup-checks.md`.
## Проверки
- `/usr/local/bin/restore-drill.sh` → `PASS`; state `/var/lib/stratum/restore-drill.json`; `systemd-analyze calendar` → 15.01.2027 04:30 CET; `systemctl list-timers`.
- `check-secrets`, `links-check`, `inventory --check`, `portal-sync --check`.
## Открыто
- Ротация секретов; trivy; бренд Spiral UI; P2/P3.
- долгов заведено: 0 / в очередь: 0.
## Сомнения
- Drill проверяет выборку из 3 файлов, не полный restore — компромисс по времени/месту; расширять при желании.
- приёмка: 0 вопросов, до кода; носитель /root/.dsh/attachments/v1/files/a1/a16e28369ed632c03769ad6e6091bc5ed2389f9107ac417cfc8d70f25ce65388/2026-12-17-server-industrial-standard.md (handoff 17.12).
## Публикация
нет
## Дифф
- `docs/history/2026-12-17-restore-drill.md`, `docs/reports/restore-drill-2026-12-17.md`, `docs/backup-checks.md`, карточка.
Простыми словами: бэкап проверили на деле — три файла восстановились за секунду и совпали байт в байт, база цела.
