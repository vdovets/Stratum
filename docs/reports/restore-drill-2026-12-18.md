# Restore-drill 2026-12-18T19:29:11Z

- Результат: **PASS**
- Снимок: c21213e4 (2026-12-18T03:30:06.971209568+01:00)
- Длительность: 1 с; восстановлено файлов: 3/3; объём: 174843 Б
- Целостность counter.db: yes
- Plane Postgres (scratch-база): yes (tables=110)
- BTC Postgres (scratch-база): yes (tables=5)
- MinIO mirror (sha256/объекты): yes (files=4 sha256=ok live=4)

## Файлы
- /srv/stratum/volume/docs/runbook.md: diff (текущий отличается от снимка)
- /opt/stacks/counter/data/counter.db: match
- /usr/local/bin/stratum-backup.sh: match
