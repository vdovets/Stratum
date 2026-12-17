---
topic: Правка ротации Plane после инцидента AMQP_URL
branch: fix/plane-rotate-live-1
worktree: .worktrees/plane-rotate-fix-1
pr: —
status: в работе
date: 2026-12-17
guards: логик 1, навигатор 1, методист 1
---
# Сессия 2026-12-17 — ротация Plane и исправление
## Цель и контракт
Цель: довести ротацию `POSTGRES_PASSWORD`/`RABBITMQ_DEFAULT_PASS` до надёжного состояния после сбоя `AMQP_URL`.
Контракт: живой Plane восстановлен (API/worker), скрипт ждёт реальной выкатки и проверяет SCRAM, сканер ловит URL-креды, история и откат.
## Сделано
- Живой сбой: старый `AMQP_URL` содержал литерал rabbit-пароля в `${RABBITMQ_USER:-...}`; API/worker получали 403 после ротации. Строка исправлена на `${RABBITMQ_DEFAULT_PASS}`, стек обновлён (бэкап `20261217T103948Z-plane-amqp-fix`), API `/api/instances/` 200, новые пароли работают, старые отклоняются.
- Скрипт: проверка через `PGHOST` (SCRAM), `waitHealthy` требует свежие `db/mq/api/worker` + `/api/instances/`, Portainer PUT с 5 повторами; тесты 7/7.
- Сканер: `urlCredentialLiteral` ловит креды в `*_URL` и `${VAR:-...}`, тесты 4/4; живой скан `hits=0`.
- Документы: история `docs/history/2026-12-17-plane-secret-rotation.md`, `docs/compose-secrets.md`, строка `docs/admin-scripts.md`.
## Проверки
- `node --test scripts/plane-secrets-rotate.test.mjs` 7/7; `node --test scripts/compose-secrets-scan.test.mjs` 4/4; `compose-secrets-scan --check` 0/0/0; Plane web/API 200, auth new ok / old fail; `check-secrets`, `links-check`, `inventory --check`, `portal-sync --check`.
## Открыто
- Не ротированы MinIO/AWS-ключи и beszel KEY/TOKEN (отдельный план, см. историю); P2/P3.
- долгов заведено: 1 / в очередь: 1.
## Сомнения
- Проверка «свежих» контейнеров использует фиксированные имена `plane-plane-db-1/mq-1/api-1/worker-1`; при смене имён — поправить env/список.
- приёмка: 0 вопросов, до кода; носитель /root/.dsh/attachments/v1/files/a1/a16e28369ed632c03769ad6e6091bc5ed2389f9107ac417cfc8d70f25ce65388/2026-12-17-server-industrial-standard.md (handoff 17.12).
## Публикация
нет
## Дифф
- `scripts/plane-secrets-rotate.mjs`, `scripts/compose-secrets-scan.{mjs,test.mjs}`, `scripts/plane-secrets-rotate.test.mjs`, docs/history/card.
Простыми словами: пароли Plane заменены и проверены; заодно нашли и починили старую ошибку в конфиге очереди и в сканере секретов, сервис снова работает.
