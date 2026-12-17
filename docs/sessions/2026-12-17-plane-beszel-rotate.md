---
topic: Ротация MinIO/AWS Plane и beszel KEY/TOKEN
branch: feat/plane-minio-rotate-1
worktree: .worktrees/plane-minio-rotate-1
pr: —
status: в работе
date: 2026-12-17
guards: логик 1, навигатор 1, методист 1
---
# Сессия 2026-12-17 — ротации MinIO/AWS и beszel
## Цель и контракт
Цель: закрыть долги по ротации MinIO/AWS-ключей Plane (и литерала `MINIO_ROOT_USER`) и пары beszel KEY/TOKEN.
Контракт: скрипты с бэкапом → изменение → проверка S3/API/WebSocket → авто-откат; значения секретов не печатаются; тесты; живая проверка.
## Сделано
- `scripts/plane-minio-rotate.mjs` (0 ИИ): `--plan|--check|--apply|--rollback <бэкап>`; читает Portainer stack plane; проверяет согласованность `MINIO_ROOT_USER/AWS_ACCESS_KEY_ID` и `MINIO_ROOT_PASSWORD/AWS_SECRET_ACCESS_KEY`; заменяет литерал root-user на `${MINIO_ROOT_USER}`; генерирует новые ключи; S3-проверка через `mc` внутри MinIO и API `/api/instances/`; авто-откат; бэкап 600.
- `scripts/plane-minio-rotate.test.mjs` — 3/3.
- `scripts/beszel-key-rotate.mjs` (0 ИИ): новый SSH-ключ хаба, token в `fingerprints`, Portainer env, `docker restart beszel`; проверка `token_matches/key_matches`, WebSocket connected, HTTP 200; бэкап ключа+БД+env; авто-откат.
- `scripts/beszel-key-rotate.test.mjs` — 2/2.
- `docs/admin-scripts.md`, `docs/tasks/README.md` — операции/описание.
## Живая выкладка
- Plane MinIO/AWS: `--plan` literal=true; первый запуск выявил ошибку проводки `updateStack` (до изменения прода), исправлено; `--apply` успешно: бэкап `/workspace/inbox/backups/20261217T165834Z-plane-minio-rotate`; `--check`: literal=false, ключи согласованы; API/root 200; старые ключи `OLD_REJECTED`; `compose-secrets-scan --check`: hits=0 (repo=0 live=0).
- Beszel: `--plan` rows=1/token_matches=true/key_matches=true; `--apply` успешно: бэкап `/workspace/inbox/backups/20261217T170925Z-beszel-key-rotate` (ключ/БД/хост-копии); после ротации `--plan` снова true/true; beszel HTTP 200, `WebSocket connected`, контейнеры running.
## Проверки
- `node --test scripts/plane-minio-rotate.test.mjs scripts/beszel-key-rotate.test.mjs`; `check-secrets`, `links-check`, `releases --check`, `inventory --check`, `portal-sync --check`.
## Открыто
- Trivy `fixable=2613` — разбор/обновление образов (отдельно); 8443 — ручное решение владельца (не менялось).
- долгов заведено: 3 / в очередь: 1.
## Сомнения
- MinIO root-user менялся целиком (старый был литералом); S3-проверка `mc ls` по бакету и API 200; старые ключи отклоняются. При проблеме — `plane-minio-rotate --rollback <бэкап>`.
- Beszel: ключ хаба и token заменены совместно, hub/agent перезапущены, WebSocket переподключился; откат — `beszel-key-rotate --rollback <бэкап>`.
- приёмка: 0 вопросов, до кода; носитель /root/.dsh/attachments/v1/files/a1/a16e28369ed632c03769ad6e6091bc5ed2389f9107ac417cfc8d70f25ce65388/2026-12-17-server-industrial-standard.md (handoff 17.12).
## Публикация
нет
## Дифф
- `scripts/plane-minio-rotate.mjs`, `.test.mjs`, `scripts/beszel-key-rotate.mjs`, `.test.mjs`, `docs/admin-scripts.md`, `docs/tasks/README.md`, карточка.
Простыми словами: ключи MinIO/AWS для Plane и пару beszel KEY/TOKEN заменили на новые с бэкапом и проверкой работы; секреты не показывались, старые ключи MinIO больше не работают.
