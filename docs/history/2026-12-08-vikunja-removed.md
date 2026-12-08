# 2026-12-08 — Vikunja убрана со стенда

Решение владельца: «оставляем только Plane, Vikunja зачищаем». Выбор системы
задач сделан в пользу **Plane CE** (официальный MCP, приложения, доски).

## Что удалено

- Portainer: стек `vikunja` (id 16) — контейнеры `vikunja`, `vikunja-db` (204).
- Volumes: `vikunja_vikunja_files`, `vikunja_vikunja_db` (204).
- NPM: proxy host id 16 (`tasks.offlinenet.io`) — 200.
- DNS-записи `tasks` не было (имена не резолвились); удалять нечего.
- Документы: инфраструктурные файлы Vikunja удалены; `docs/task-stand.md` переписан под Plane;
  строки ST-17 (vikunja) и DM-17 (tasks) убраны из реестра и матрицы.

## Что осталось

- Plane CE: стек `plane` (id 17), NPM host 17, `plane.offlinenet.io`;
  ждёт A-запись и TLS — [docs/task-stand.md](../task-stand.md).

## Проверка

- `/api/nginx/proxy-hosts` — только host 17 (plane).
- Контейнеров и volumes `vikunja` в Docker нет.
- `tasks.offlinenet.io` — «Default Site» NPM, `/api/v1/info` — 404 (сервиса нет).
