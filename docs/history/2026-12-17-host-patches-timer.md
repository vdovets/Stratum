# Автоматика: таймер патчей, сертификаты, firewall (17.12.2026)

Основание: долги сессии и просьба владельца «долги — делаем»; PR #983
(https://github.com/vdovets/Stratum/pull/983, merge `395f8f5b`).

## Что сделано и выложено

- **Полный apt-upgrade:** `node scripts/deploy-host-patches.mjs --apply` установил
  `/usr/local/bin/stratum-host-patch-upgrade.sh`, `stratum-host-patches.{service,timer}`.
  Таймер `Sun *-*-01..07 04:30:00` (первое воскресенье, Persistent) —
  enabled/active; следующий запуск 2027-01-03 04:32 CET; бэкап
  `/root/stratum-opt-backup/host-patches-*`. Тестовый запуск сервиса — `success`,
  бэкап `/srv/stratum/volume/inbox/backups/20261217T121532Z-host-patches`,
  `upgradable=0 security=0 reboot_required=no`.
- **Авто-перезагрузка сознательно не включена** (риск для прод-хоста): при
  необходимости `reboot_required` уходит в алерт `reboot_required`.
- **Сертификаты:** host-сборщик проверяет TLS `core/agents/plane/infra.offlinenet.io`
  (кэш 6 ч) и кладёт в `/admin/status.json`; алерты `cert_expiring` (<14 дн.) и
  `cert_check_failed` идут в общий Telegram-поток. На 17.12: 70.3 / 71.4 / 81.2 /
  70.3 дн., ошибок нет.
- **ufw — только вручную:** авто-применения правил нет; на `admin.html` напоминание
  «правила → тест доступа → применять вручную». В сборщике — только чтение правил.
- **Портал:** `admin.html` обновлён (плитка «Сертификаты», напоминание ufw,
  таймер host-patches), версия **1.44.6**, тег `portal-v1.44.6`; проверка:
  внутри portal `page_ok=yes`, `json_ok=yes`, `certs=4`, `alerts=[]`, внешний 401
  (Access List — норма). Сборщик обновлён `deploy-dispatcher.mjs --apply` из
  worktree; Telegram-тест — `telegram test sent`.

## Проверка / откат

```bash
node scripts/deploy-host-patches.mjs --status
node scripts/deploy-host-patches.mjs --rollback    # снять таймер/скрипт, вернуть прежние файлы
# портал: восстановить /opt/stacks/portal/html из html.bak-20261217-121624
```
