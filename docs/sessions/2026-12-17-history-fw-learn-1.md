---
topic: История самообучения firewall
branch: docs/history-fw-learn-1
worktree: .worktrees/history-fw-learn-1
pr: —
status: в работе
date: 2026-12-17
guards: логик 1, навигатор 1, методист 1
---
# Сессия 2026-12-17 — история firewall learning
## Цель и контракт
Цель: записать выкладку самообучения firewall (только рекомендации) и живые находки.
Контракт: история с фактами/бэкапами/откатом, снимок релизов, карточка, проверки.
## Сделано
- `docs/history/2026-12-17-firewall-learning.md`: PR #1002 (`496371f7`), портал 1.45.11 (`portal-v1.45.11`); `firewall.learning` (auto_apply=false), внешние порты 80/443/2222/8443, ALLOW 80/443/2222/8099/8410/8411 → **8443 без ALLOW**; 1063 блокировки, топ-источник 148.113.198.105 (72); NTP ok, failed units/needrestart пусто; алерт `fw_port_without_rule`.
- В истории отмечено: правила ufw не менялись; 8443 проверить вручную тестом доступа (возможно Xray/VPN).
## Проверки
- Живые: `admin.html` с блоком самообучения, `/admin/status.json` learning=true, alert `fw_port_without_rule`; внутренний portal wget ok.
- Репо: `check-secrets`, `links-check`, `releases --check`, `inventory --check`, `portal-sync --check`.
## Открыто
- Остальные долги: MinIO/AWS и beszel; дайджест 05:00 МСК, SLO/burn-rate, 404-фильтр, staging/smoke, capacity, runbook’и, Trivy fixable.
- 8443 без ALLOW — ручная проверка/решение владельца; алерт уже в потоке.
- долгов заведено: 1 / в очередь: 1.
## Сомнения
- Тег `portal-v1.45.10` был поставлен на коммит 1.45.11 из-за деплоя из worktree со старым номером; текущий `portal-v1.45.11` на месте, `release-tag --check` зелёный; старый тег не удалял без отдельного решения.
- приёмка: 0 вопросов, до кода; носитель /root/.dsh/attachments/v1/files/a1/a16e28369ed632c03769ad6e6091bc5ed2389f9107ac417cfc8d70f25ce65388/2026-12-17-server-industrial-standard.md (handoff 17.12).
## Публикация
нет
## Дифф
- `docs/history/2026-12-17-firewall-learning.md`, `docs/portal/releases.json`, карточка.
Простыми словами: firewall теперь учится на трафике и правилах и подсказывает, что не так (например, 8443 слушает без разрешения), но ничего не меняет сам; это проверено и записано.
