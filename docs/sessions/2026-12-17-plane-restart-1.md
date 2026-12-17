---
topic: Политика restart: unless-stopped для Plane
branch: chore/plane-restart-1
worktree: .worktrees/plane-restart-1
pr: —
status: в работе
date: 2026-12-17
guards: логик 1, навигатор 1, методист 1
---
# Сессия 2026-12-17 — restart-политика Plane
## Цель и контракт
Цель: вернуть `restart: unless-stopped` всем сервисам Plane после пересоздания стека и закрепить в repo/live compose.
Контракт: repo compose с политикой; скрипт `--plan/--apply/--rollback` с бэкапом, проверкой контейнеров и авто-откатом; живая проверка после мержа.
## Сделано
- `infra/plane/docker-compose.yml`: `restart: unless-stopped` добавлен всем 13 сервисам.
- `scripts/plane-restart-policy.mjs` + `scripts/plane-restart-policy.test.mjs` (3/3): `parseServices`, `ensureRestartPolicy` (идемпотентно, с заменой), CLI `--plan/--apply/--rollback`; проверка через label `com.docker.compose.project=plane`, свежие `StartedAt`, `/api/instances/`, повтор Portainer PUT.
- Документ: строка в `docs/admin-scripts.md`.
## Проверки
- `node --test scripts/plane-restart-policy.test.mjs` 3/3; `node --check`; живой `--plan/--apply` — после мержа PR (бэкап + проверка политики/API).
## Открыто
- Живое применение и история — после мержа PR; затем MinIO/AWS-ключи и beszel KEY/TOKEN (ротация), P2/P3.
- долгов заведено: 1 / в очередь: 1.
## Сомнения
- Проверка ожидает пересоздания всех 13 контейнеров проекта `plane`; Portainer может делать это ~1–2 минуты, таймаут 240 с.
- приёмка: 0 вопросов, до кода; носитель /root/.dsh/attachments/v1/files/a1/a16e28369ed632c03769ad6e6091bc5ed2389f9107ac417cfc8d70f25ce65388/2026-12-17-server-industrial-standard.md (handoff 17.12).
## Публикация
нет
## Дифф
- `infra/plane/docker-compose.yml`, `scripts/plane-restart-policy.{mjs,test.mjs}`, `docs/admin-scripts.md`, карточка.
Простыми словами: контейнеры Plane теперь будут сами подниматься после падения или перезагрузки хоста — и в репозитории, и на сервере.
