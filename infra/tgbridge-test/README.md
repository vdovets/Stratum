# Стек `tgbridge-test` — тестовый мост

Отдельный бот [`@stratum_test_bot`](https://t.me/stratum_test_bot) и отдельная тестовая
группа. Нужен, чтобы L3/L4 проверяли команды и сценарии на живом Telegram, не задевая
прод-бот и боевые темы Test/Test2.

Прод-стек `tgbridge` не пересекается: другой токен, другой чат, другой `state.json`.

## Что где

| Что | Где |
|---|---|
| Каталог стека | `/opt/stacks/tgbridge-test` |
| Код | `/opt/stacks/tgbridge-test/app` (копия `projects/tgbridge`, только `bridge.js`, `src/`, `package.json`) |
| Секреты | `/opt/stacks/tgbridge-test/secrets/bridge.env` (600) |
| Состояние | `/opt/stacks/tgbridge-test/data/state.json` |
| Стек в Portainer | `Stacks → tgbridge-test` |
| Контейнер | `tgbridge-test` |
| Health (внутри `proxy_net`) | `http://tgbridge-test:8098/health` |

`bridge.env`:

```
TELEGRAM_BOT_TOKEN=…   # токен @stratum_test_bot из /workspace/secrets/testbot.env
ALLOWED_CHATS=…        # chat.id тестовой группы (супергруппа, темы включены)
ALLOWED_USERS=…        # владелец; доступ в тестовой группе
MINIAPP_URL=https://agents.offlinenet.io/
```

## Правило L4: всегда синхронизировать с origin/main

```bash
bash scripts/tgbridge-test-sync.sh --check   # сравнить версию стенда с origin/main
bash scripts/tgbridge-test-sync.sh --apply   # выкатить именно origin/main (без --no-app)
```

`deploy-tgbridge-test.sh --apply` сам перезапускает контейнер после обновления кода и сверяет `/health` с `package.json`; ручной restart больше не нужен. `--no-app` для L4 запрещён.

## Как поднять и обновить

```bash
scripts/deploy-tgbridge-test.sh                    # проверки и план, ничего не меняет
scripts/deploy-tgbridge-test.sh --apply            # каталоги, код, секреты, стек в Portainer
scripts/deploy-tgbridge-test.sh --apply --no-app   # обновить только секреты и стек
scripts/deploy-tgbridge-test.sh --apply --prepare-only  # файлы без стека
```

Скрипт сам проверяет через Telegram API, что бот состоит в чате, чат — форум, а у бота
есть право «Manage topics».

**Если после `--apply` `/health` показывает старую версию или `/app` пуст:** каталог
`app` пересоздан, а bind-mount живого контейнера остался на старом inode. Перезапустить
контейнер: Portainer → Containers → `tgbridge-test` → Restart (или
`POST /api/endpoints/3/docker/containers/tgbridge-test/restart`). Проверка —
`docker exec tgbridge-test ls /app` и `/health` с новой версией. Токен читается из `/workspace/secrets/testbot.env` и в вывод
не попадает.

## Проверки после старта

```bash
node scripts/portainer-stack.mjs logs tgbridge-test 40
ssh -p 2222 -i ops/ssh/id_ed25519_stratum -o UserKnownHostsFile=ops/ssh/known_hosts \
    agent@82.23.177.216 \
    "sudo docker exec tgbridge-test node -e \"fetch('http://127.0.0.1:8098/health').then(r=>r.text()).then(console.log)\""
```

Ожидаемо: в логах `tgbridge: started`, `alerts endpoint on :8098`, `reconcile: проверено …`;
`/health` — JSON с `ok:true` и `version`.

## Откат

1. Portainer → Stacks → `tgbridge-test` → **Delete** (снять галку с тома и данных не нужно,
   состояние лежит в каталоге).
2. Код вернуть из бэкапа: `/opt/stacks/tgbridge-test/app.bak-<штамп>` (хранится 3 последних).
3. Полное удаление: `sudo rm -rf /opt/stacks/tgbridge-test` — только после подтверждения
   владельца.

## Границы

- Поднимается только стеком в Portainer, не `docker run`.
- Прод-группа и темы Test/Test2 не используются: тесты идут в тестовой группе.
- DSH-процесс общий: тестовые сессии видны в вебе — это нормально и описано в
  `docs/testing-handoff.md`.
