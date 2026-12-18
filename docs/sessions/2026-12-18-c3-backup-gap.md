---
topic: Handoff — C3 backup gap: регулярные дампы и restore
branch: —
worktree: —
pr: —
status: handoff
date: 2026-12-18
guards: не требовались (handoff-файл)
приёмка: 0 вопросов, handoff
долгов заведено: 1 / в очередь: 0
---
# Handoff: C3 backup gap
## Цель и контракт
Цель: закрыть P1 C3 — регулярные дампы Plane/BTC и проверенный restore; контракт: есть дампы, MinIO mirror и тест восстановления, live-меры после «да».
## Что осталось
- Nightly `BACKUP_PATHS` не берёт `/var/lib/docker/volumes` напрямую; разовый полный payload 17.12 (`docker-volumes.tar.gz` + `plane-db.dump`) в `/srv/stratum/volume` входит в restic (снимок `220b4a9e`).
- `restore-drill` проверяет 3 файла, включая SQLite `counter.db`, но не Plane/BTC Postgres и MinIO.
- Нужны: регулярные логические дампы Plane (`pg_dump`), `btc-db.dump` (ежедневный таймер уже есть), MinIO mirror/проверка, restore test Postgres/MinIO, off-host/append-only ключи.
- Повторимость C3–C5: расширить `stack-audit-inventory` (healthcheck/CPU/pids, env-ключи, named volumes/restic) read-only + тест; интернет-бриф делать до MCP-вопроса.
- Ответ C3: `inbox/second-opinion-2026-12-18-c3-backup-answer.md`; матрица: `docs/stack-audit.md`.
## Проверки
- Факты подтверждены по `docs/history/2026-12-17-full-backup.md`, `infra/backup/stratum-backup.sh`, `infra/backup/restore-drill.sh` и read-only SSH 18.12.
## Публикация
нет
## Дифф
- `docs/stack-audit.md`, `inbox/duty/ledger.md` (P1-строка 531), `inbox/second-opinion-2026-12-18-c3-backup-answer.md`.
## Сомнения
- Полный payload 17.12 — разовый, данные после 17.12 не покрыты; приоритет P1 сохраняется до регулярных дампов и проверенного restore.
## Долги
- нет

проверено: агент, 2026-12-18, read-only факты и история бэкапа
Простыми словами: это передача следующей сессии: нужно сделать регулярные дампы и проверить восстановление баз и объектов, а не полагаться на один разовый снимок.
