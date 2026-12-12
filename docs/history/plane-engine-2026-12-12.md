
## Дополнение 13.12 — вебхук Plane работает

- Причина «Webhook could not be created»: Django-поле URL не принимает имя без точки.
  Адрес `http://plane-hook:8080/plane` → 400 «Enter a valid URL».
- Лечение: псевдоним `plane-hook.local` у приёмника (`infra/plane/hook/docker-compose.yml`),
  `WEBHOOK_ALLOWED_HOSTS=plane-hook.local,plane-hook` в стеке `plane`
  (Portainer → Stacks → plane → Environment variables → Update the stack).
- Вторая причина, из-за которой подпись не сходилась: подмена каталога `app` не меняет
  код в контейнере (bind-mount держит старый inode). Теперь `deploy-plane-hook.sh`
  сам перезапускает контейнер (`portainer-stack.mjs restart plane-hook`).
- Итог: подписка создана 13.12 00:13 (все события задач и комментариев),
  проверка 00:18 — `received 1 / accepted 1 / delivered 1`, сообщение в теме «Дела».

## Дополнение 13.12 01:00 — ротация пароля БД и защита от утечек

- Пароль роли `plane` сменён; `DATABASE_URL` в стеке переписан на `${POSTGRES_USER}`/`${POSTGRES_PASSWORD}`
  (раньше в нём был литерал со старым паролем — из-за него API не мог подключиться после смены).
- Дамп перед сменой: `/opt/stacks/plane/backups/plane-20261212-213529.sql.gz`.
- Проверено: API 200, `plane-task projects` → SES, вебхук доставляет, MCP видит проект.
- Защита: `scripts/lib/secret-mask.mjs` + `portainer-stack.mjs file` + правило R-24
  (`docs/control-and-safety.md` §27).
- Открыто за владельцем: ротация `SECRET_KEY` Plane (разлогинит все сессии Plane).
