---
topic: Патчи хоста stratum — применение и история
branch: docs/patches-live-1
worktree: .worktrees/patches-live-1
pr: —
status: в работе
date: 2026-12-17
guards: логик 1, навигатор 1, методист 1
---
# Сессия 2026-12-17 — патчи хоста
## Цель и контракт
Цель: применить одобренные обновления пакетов хоста и записать историю.
Контракт: было 22 (3 security), стало 0; бэкап/лог есть; сервисы живы; reboot отдельно.
## Сделано
- `scripts/host-patch-upgrade.sh --apply` (PR #961): бэкап `20261217T090210Z-host-patches`; `apt-get update` + `upgrade --with-new-pkgs`; `upgradable=0, security=0`, `reboot_required=yes`.
- `docs/history/2026-12-17-host-patches.md`; откат описан (best-effort downgrade / restic).
## Проверки
- `access-audit.sh`: apt_upgradable=0, security_upgradable=0; 42 контейнера Up, unhealthy=0; auditd active rules=6; NPM `--check` 23/23.
- `check-secrets`, `links-check`, `inventory --check`, `portal-sync --check`.
## Открыто
- Перезагрузка хоста (окно одобрено) — запланирована с автоподъёмом сессии; ротация секретов; trivy; restore-drill; P2/P3.
- долгов заведено: 0 / в очередь: 0.
## Сомнения
- Откат apt — best-effort: старые версии могут отсутствовать в repo; тогда restic/бэкап.
- приёмка: 0 вопросов, до кода; носитель /root/.dsh/attachments/v1/files/a1/a16e28369ed632c03769ad6e6091bc5ed2389f9107ac417cfc8d70f25ce65388/2026-12-17-server-industrial-standard.md (handoff 17.12).
## Публикация
нет
## Дифф
- `docs/history/2026-12-17-host-patches.md`, карточка.
Простыми словами: все 22 обновления (включая 3 security) установлены, осталось перезагрузить хост.
