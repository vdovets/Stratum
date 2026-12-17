# Админ-страница: доступ, inode/SMART, SLO и тренды (17.12.2026)

Основание: идеи владельца («делаем»); PR #1006
(https://github.com/vdovets/Stratum/pull/1006, merge `fef47607`).

## Что сделано

- `stratum_dispatcher_collect.py`: `access` (HTTPS-пробы core/agents/plane/infra
  через curl + локальные TCP 2222/443; алерт `admin_access_down`), `trends_slo` по
  `history.ndjson` за 24ч (mem/swap/running/restarts/unhealthy; SLO health и HTTP
  agents/plane при цели 99.5%, burn-rate), в host — inode `/`, `lsblk`, SMART-флаг
  (`smartctl` не установлен — честно), в history добавлен `services` для HTTP-SLO.
- `admin_page.py`: read-only кнопка **«Проверить доступ»** (только обновляет
  `/admin/status.json`, ничего не меняет), строки проверок, Inode, блочные
  устройства, SMART, SLO/burn-rate, тренды 24ч; портал 1.45.13 (выложен в
  составе общего портала 1.45.15 другим деплоем, тег `portal-v1.45.15`).
- Выкладка сборщика: `deploy-dispatcher.mjs --apply` из worktree
  (бэкап `/root/stratum-opt-backup/dispatcher-2026-12-17T1615`, state
  `dispatcher-2026-12-17T1615`). Портал проверен на live: `recheck_button=yes`,
  `slo_ui=yes`, `nginx_page=ok`, `http_code=401` (Access List — норма).

## Живые данные (17.12 ~19:13 МСК)

- Доступ: core=401, agents=401, plane=200, infra=200, локальные ssh/TCP=ok,
  `all_ok=true` (401 — Access List, не ошибка).
- SLO: health success **99.815%** (burn **0.37**), HTTP agents/plane **100%**
  (burn 0.0, 2 сэмпла с новым `services`); samples=541.
- Тренды 24ч: mem available 4.37→4.96 GiB, swap 0.6→3.04 GiB, running 42→43,
  restarting_sum=1, unhealthy_sum=0.
- Inode `/`: занято 12.2%, свободно 8.86M из 10.09M; устройства `sda 160G QEMU`,
  `sr0`; SMART недоступен (`smartctl` не установлен; диск QEMU).
- Алерты: `fw_port_without_rule` (8443 без ALLOW — по-прежнему вручную).

## Откат

- Сборщик: `node scripts/deploy-dispatcher.mjs --rollback` (state
  `dispatcher-2026-12-17T1615`).
- Портал: восстановить `/opt/stacks/portal/html` из
  `/opt/stacks/portal/html.bak-20261217-161709` и перезапустить сборщик.
