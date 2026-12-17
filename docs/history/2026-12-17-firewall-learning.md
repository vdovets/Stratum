# Firewall — самообучение без авто-применения (17.12.2026)

Основание: просьба владельца «сделать firewall самообучающимся» + правило «ufw
только вручную»; PR #1002
(https://github.com/vdovets/Stratum/pull/1002, merge `496371f7`).

## Что сделано

- Host-сборщик `stratum_dispatcher_collect.py` пишет `firewall.learning` в
  `/admin/status.json` (кэш 5 мин, 0 ИИ): слушающие порты (`ss -ltnH`) делятся на
  внешние/внутренние; внешние сравниваются с ALLOW-портами ufw; первый запуск
  запоминает baseline (`/var/lib/stratum/dispatcher/firewall-baseline.json`).
  Считает новые внешние порты, порты без ALLOW, лишние правила, топ внешних
  `UFW BLOCK` за последние 2000 событий (`journalctl -k --grep 'UFW BLOCK'`).
- Рекомендации показываются на `admin.html`; алерты `fw_new_public_port` и
  `fw_port_without_rule` — в общий Telegram-поток. **Авто-применения нет**
  (`auto_apply=false`), ufw-правила не изменяются.
- Плюс админ-проверки: NTP/часовой пояс, failed systemd units, needrestart-сервисы.
- Портал собран/выложен из origin/main: **v1.45.11** (тег `portal-v1.45.11`),
  в live `admin.html` блок самообучения присутствует; внутри portal `learning=True`,
  `alerts=['fw_port_without_rule']`.

## Живые данные (17.12 ~18:46 МСК / 15:46 UTC)

- Внешние порты: 80, 443, 2222, 8443; разрешено ufw: 80, 443, 2222, 8099, 8410,
  8411; **8443 слушает снаружи без ALLOW-правила** — рекомендация/алерт, менять
  только вручную после проверки (возможно, Xray/VPN; проверить тестом доступа!).
- Разобрано 1063 внешних блокировки; топ-источник `148.113.198.105` — 72;
  топ-порты 4276/6721 по 9; рекомендации: `public_port_without_rule` (8443),
  `blocked_source` (кандидат в fail2ban, вручную).
- NTP синхронизирован (Europe/Berlin), failed units нет, needrestart-сервисов нет.

## Откат

- Сборщик: `node scripts/deploy-dispatcher.mjs --rollback` (state
  `dispatcher-2026-12-17T1545`; вернёт прежний сборщик).
- Портал: восстановить `/opt/stacks/portal/html` из `/opt/stacks/portal/html.bak-20261217-184601`
  (или последнего бэкапа) и `systemctl start stratum-dispatcher-collect.service`.
- Baseline выученных портов: `/var/lib/stratum/dispatcher/firewall-baseline.json`
  (удалить/поправить вручную, если хотите переучить базу).
