---
topic: История ротаций MinIO/AWS и beszel
branch: docs/history-rotate-1
worktree: .worktrees/history-rotate-1
pr: —
status: в работе
date: 2026-12-17
guards: логик 1, навигатор 1, методист 1
---
# Сессия 2026-12-17 — история ротаций
## Цель и контракт
Цель: записать живые ротации Plane MinIO/AWS и beszel KEY/TOKEN с бэкапами и откатом.
Контракт: факты, PR/merge, проверки, откат, карточка; секреты не раскрываются.
## Сделано
- `docs/history/2026-12-17-plane-beszel-rotate.md`: PR #1024 (`d0316fa5`); MinIO/AWS — backup `20261217T165834Z-plane-minio-rotate`, literal=false, S3 mc ок, API/root 200, OLD_REJECTED, scanner hits=0; beszel — backup `20261217T170925Z-beszel-key-rotate`, plan rows=1 token/key matches true, HTTP 200, WebSocket connected, контейнеры running; первый запуск MinIO-скрипта упал до изменения прода и исправлен.
## Проверки
- Живые: `--check` MinIO literal=false/согласованы, `--plan` beszel true/true, HTTP 200 обеих служб, OLD_REJECTED, scanner hits=0; `check-secrets`, `links-check`, `releases --check`, `inventory --check`, `portal-sync --check`.
## Открыто
- Trivy fixable=2613 — разбор/обновление образов; 8443 — ручное решение владельца (не менялось).
- долгов заведено: 1 / в очередь: 1.
## Сомнения
- MinIO root-user менялся целиком; S3-проверка `mc ls` и API 200, старые ключи отклоняются; откат из `plane.json` (600).
- Beszel ключ+token менялись совместно, hub/agent перезапущены; WebSocket переподключился; откат из `beszel.json` + хост-копий.
- приёмка: 0 вопросов, до кода; носитель /root/.dsh/attachments/v1/files/a1/a16e28369ed632c03769ad6e6091bc5ed2389f9107ac417cfc8d70f25ce65388/2026-12-17-server-industrial-standard.md (handoff 17.12).
## Публикация
нет
## Дифф
- `docs/history/2026-12-17-plane-beszel-rotate.md`, `docs/portal/releases.json`, карточка.
Простыми словами: ключи MinIO/AWS и пару beszel KEY/TOKEN заменили на новые с бэкапом; проверки показали, что Plane и beszel работают, старые ключи MinIO больше не подходят.
