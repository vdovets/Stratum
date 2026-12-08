# Стенд системы задач: Plane CE

> 2026-12-08. Решение владельца: оставляем **только Plane CE**; Vikunja убрана
> (стек, NPM-хост, volumes, документы). Стенд — для интеграции с агентом и
> Telegram. План связки — [plane-telegram.md](plane-telegram.md).

## Что поднято

| Стек | Portainer | Домен | Внутри | Статус |
|---|---|---|---|---|
| `plane` (id 17) | Stacks → plane | `plane.offlinenet.io` | Plane CE: web/api/worker/beat/migrator/space/admin/live/proxy + postgres/valkey/rabbitmq/minio | 13 контейнеров running, web/space/admin healthy |

NPM-хост: id 17 → `plane-proxy-1:80`. Проверено через Host-заголовок:
`curl -H "Host: plane.offlinenet.io" http://82.23.177.216/` → 200 (HTML Plane).

## Чего ждём: A-запись

Wildcard в `offlinenet.io` нет. Нужно в reg.ru:

- `plane` → `82.23.177.216` (A)

После этого — сертификат Let's Encrypt:

```
node scripts/ct-exec.mjs npm 8000
# внутри: node /tmp/npm-cert.mjs --domains plane.offlinenet.io --host-id 17
```

До DNS стенд доступен только «по Host-заголовку» (проверка выше).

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
