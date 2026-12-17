# Портал: страница «Админ» и host-сборщик (17.12.2026)

Основание: просьба владельца собрать ОС/ядро/патчи/firewall на портале;
PR #978 (https://github.com/vdovets/Stratum/pull/978, merge `7d7f4a17`).

## Что сделано

- `infra/dispatcher/stratum_dispatcher_collect.py`: собирает ОС/ядро/uptime, apt
  (кэш 10 мин), unattended-upgrades, Trivy/restore-drill/бэкапы патчей, ufw+правила,
  fail2ban+джайлы, auditd, все systemd-таймеры и `/usr/local/bin/stratum-*`; пишет
  `/admin/status.json` (в `/opt/stacks/portal/html/admin/`), `/var/lib/stratum/dispatcher/admin-status.json`
  и `.cache/dispatcher/admin-status.json`. Новые алерты: `ufw_off`, `fail2ban_off`,
  `auditd_off`, `unattended_off`, `reboot_required` (общий Telegram-поток диспетчерской).
- `docs/portal/admin_page.py`: live-страница «Админ» (группа «Инфраструктура»),
  JS-обновление раз в 30 с; портал v1.44.3, тег `portal-v1.44.3`.
- Выкладка: сборщик установлен `node scripts/deploy-dispatcher.mjs --apply`
  (backup `/root/stratum-opt-backup/dispatcher-2026-12-17T1154`; статус
  `admin_portal_status=yes`); портал выложен `scripts/deploy-tgbridge.sh --portal-only`
  (backup `/opt/stacks/portal/html.bak-20261217-115556`).

## Живая проверка (17.12 ~11:57 UTC)

- `https://core.offlinenet.io/admin.html` снаружи 401 (Access List, норма);
  внутри `portal`: `nginx_page=ok`, `nginx_json=ok`.
- Данные: Ubuntu 26.04.1 LTS, kernel `7.0.0-48-generic`, apt `0/0`,
  reboot_required=false, ufw active (9 правил), fail2ban active (2 jail),
  auditd active, 49 systemd-таймеров, 9 скриптов; `errors=[]`.
- Автоматика (честно): `unattended-upgrades` + `apt-daily*` таймеры — авто;
  `trivy-scan.timer` (еженедельно), `restore-drill.timer` (квартал),
  `audit.timer`, `stratum-backup.timer`, `stratum-dispatcher-collect/alerts`
  — авто; ufw/fail2ban — активные службы со статичными правилами (авто-смены
  правил нет), полный `host-patch-upgrade.sh --apply` — по скрипту/запросу.

## Откат

- Сборщик: `node scripts/deploy-dispatcher.mjs --rollback` (из `admin-page-1`,
  state `dispatcher-2026-12-17T1154`; вернёт прежний сборщик).
- Портал: `sudo find /opt/stacks/portal/html -mindepth 1 -delete && sudo cp -a /opt/stacks/portal/html.bak-20261217-115556/. /opt/stacks/portal/html/`
  и `systemctl start stratum-dispatcher-collect.service`.
