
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
