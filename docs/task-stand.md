# Стенд системы задач: Plane CE

> 2026-12-08. Решение владельца: оставляем **только Plane CE**; Vikunja убрана
> (стек, NPM-хост, volumes, документы). Стенд — для интеграции с агентом и
> Telegram. План связки — [plane-telegram.md](plane-telegram.md).

## Что поднято

| Стек | Portainer | Домен | Внутри | Статус |
|---|---|---|---|---|
| `plane` (id 17) | Stacks → plane | `plane.offlinenet.io` | Plane CE: web/api/worker/beat/migrator/space/admin/live/proxy + postgres/valkey/rabbitmq/minio | 13 контейнеров running, web/space/admin healthy |

## Домен и HTTPS — включено 08.12

| Что | Значение |
|---|---|
| A-запись | `plane.offlinenet.io` → `82.23.177.216` (стояла в reg.ru до работы) |
| NPM-хост | id 17 → `plane-proxy-1:80`, HTTP/2, `ssl_forced` |
| Сертификат | NPM id 18, Let's Encrypt, `plane.offlinenet.io`, до **2027-03-08** |
| Проверка | `curl -sI https://plane.offlinenet.io` → `HTTP/2 200`; по HTTP — `301` |

Сертификат выпущен изнутри контейнера `npm` (тот же путь, что у других доменов):
`node scripts/ct-exec.mjs npm 25000`, внутри —
`node /tmp/npm-cert.cjs --domains plane.offlinenet.io --host-id 17`.
Файл кладётся как `.cjs`: `npm-cert.mjs` написан на `require`, и при расширении `.mjs`
Node ругается «require is not defined in ES module scope».

Проверка «по Host-заголовку» больше не нужна: домен работает снаружи.

## Что сделать после TLS

1. **Первый вход владельца** → админ workspace; проект «Наши дела», доска
   `Бэклог / В работе / Ждёт меня / Готово`.
2. **Пригласить агента** — участник workspace с правами админа проекта.
3. **PAT** — Workspace settings → API tokens; токен в секреты профиля (не в git).
4. **MCP** — `plane-mcp-server` с `PLANE_BASE_URL=https://plane.offlinenet.io`,
   `PLANE_API_KEY`, `PLANE_WORKSPACE_SLUG`.
5. **Сценарий**: «со слов» из Telegram → work item; статус → тема Telegram.
   Подробности и ограничения — [plane-telegram.md](plane-telegram.md).

## Откат

Portainer → Stacks → `plane` → Delete (volumes удаляются); NPM host 17 удалить;
A-запись `plane` удалить. Секреты стеков — в Portainer Env (не в git).

## Vikunja: убрана 08.12

По решению владельца («оставляем только plane, Vikunja зачищаем»): стек 16,
NPM-хост 16, volumes `vikunja_vikunja_files`/`vikunja_vikunja_db` удалены;
`tasks.offlinenet.io` отдаёт дефолтную страницу NPM (DNS-записи не было).
Запись — [docs/history/2026-12-08-vikunja-removed.md](history/2026-12-08-vikunja-removed.md).
