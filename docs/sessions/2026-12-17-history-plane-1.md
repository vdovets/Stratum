---
topic: История Plane — ротация секретов и restart-политика
branch: docs/history-plane-1
worktree: .worktrees/history-plane-1
pr: —
status: в работе
date: 2026-12-17
guards: логик 1, навигатор 1, методист 1
---
# Сессия 2026-12-17 — история Plane
## Цель и контракт
Цель: зафиксировать живую ротацию postgres/rabbitmq и restart-политику Plane с проверками и откатом.
Контракт: история restart-политики, ссылка на PR #973 в истории ротации, проверки и карточка.
## Сделано
- `docs/history/2026-12-17-plane-restart-policy.md`: живой apply, бэкап `20261217T104813Z-plane-restart`, 13/13 `unless-stopped`, API 200, скан секретов 0.
- В `docs/history/2026-12-17-plane-secret-rotation.md` добавлена ссылка на merge #973 (`6d3c58e0`); там же бэкап `20261217T103948Z-plane-amqp-fix`.
- До этого ротация `POSTGRES_PASSWORD`/`RABBITMQ_DEFAULT_PASS` применена и проверена (новые ок, старые отклоняются), `AMQP_URL` без литерала.
## Проверки
- Живые: `plane.offlinenet.io/` и `/api/instances/` 200; политика 13/13; `compose-secrets-scan --check` hits=0.
- Репо: `check-secrets`, `links-check`, `inventory --check`, `portal-sync --check`.
## Открыто
- MinIO/AWS-ключи и beszel KEY/TOKEN (отдельный план); P2/P3 (дайджест/SLO/сертификаты/404-сканеры и т.д.).
- долгов заведено: 1 / в очередь: 1.
## Сомнения
- Живой apply restart-политики пересоздал все 13 контейнеров Plane; проверено API 200 и 13/13 политик.
- приёмка: 0 вопросов, до кода; носитель /root/.dsh/attachments/v1/files/a1/a16e28369ed632c03769ad6e6091bc5ed2389f9107ac417cfc8d70f25ce65388/2026-12-17-server-industrial-standard.md (handoff 17.12).
## Публикация
нет
## Дифф
- `docs/history/2026-12-17-plane-restart-policy.md`, `docs/history/2026-12-17-plane-secret-rotation.md`, карточка.
Простыми словами: записали, что ротация секретов Plane и автоперезапуск контейнеров реально сделаны и как их проверить/откатить.
