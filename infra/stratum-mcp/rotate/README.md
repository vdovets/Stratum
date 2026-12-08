# Ротация токенов stratum-mcp по расписанию

Токены моста (`tokens.json` — только sha256-хеши) живут долго, а «выдан один раз и навсегда»
плохо: утечка обнаруживается поздно, и замена означает короткий простой клиента. Здесь —
ротация по календарю с **окном**: новый токен выдаётся заранее, старый продолжает работать,
пока клиент не переставлен на новый. Политика и порядок для человека —
[docs/stratum-mcp-tokens.md](../../../docs/stratum-mcp-tokens.md).

## Что где

| Файл | Назначение |
|---|---|
| `rotate-tokens.sh` | скрипт ротации; ставится в `/usr/local/sbin/stratum-token-rotation` |
| `stratum-token-rotation.service` | oneshot-юнит: запускает скрипт |
| `stratum-token-rotation.timer` | ежедневно 04:20 CET (05:20 МСК), после ночного бэкапа |
| `/opt/stacks/stratum-mcp/secrets/rotation.json` | интервал (90 дней), список клиентов, даты последней ротации |
| `/opt/stacks/stratum-mcp/secrets/<client>.token` | плейнтекст нового токена (600), живёт до замены у клиента |
| `/opt/stacks/stratum-mcp/data/rotation.log` | журнал ротаций (без секретов: только хеш-префиксы и пути) |
| `/etc/stratum/kuma-rotation-push` | push-URL монитора Kuma «Ротация токенов stratum» (600 root), в git не попадает |

Про `docker run`: AGENTS.md запрещает поднимать сервисы командой. Здесь это не сервис, а
одноразовый CLI (`--rm`, `--network none`) в образе того же стека: на хосте нет node, а
тащить его туда ради ротации раз в 90 дней — лишняя зависимость. Исключение сознательное
и узкое: ни портов, ни сети, ни постоянного контейнера.

Скрипт запускается от root, работает без сети: `docker run --rm --network none` с образом
`node:24-alpine` (он уже есть на хосте — из него собран сам стек) и двумя томами:
`/srv/stratum/volume/infra/stratum-mcp` (код, ro) и `/opt/stacks/stratum-mcp/secrets` (rw).

## Установка

```bash
bash scripts/install-stratum-token-rotation.sh          # только план и текущее состояние
bash scripts/install-stratum-token-rotation.sh --apply  # поставить и включить таймер
```

Установка идёт по SSH из контейнера агента (ключ `ops/ssh/id_ed25519_stratum`, порт 2222,
пользователь `agent`), как у антивирусного напоминания. `--apply` — изменение сервера,
поэтому запускается только после «да» владельца.

При установке создаётся `rotation.json` с сегодняшней датой для `perplexity` и `dsh`:
первая плановая ротация будет через 90 дней, а не сразу после установки.
При установке создаётся `rotation.json` с сегодняшней датой для `perplexity` и `dsh`:
первая плановая ротация будет через 90 дней, а не сразу после установки.

Если есть `/tmp/dsh-secrets/kuma-rotation-push` (его кладёт `kuma-monitor.mjs`), установщик
заодно кладёт push-URL в `/etc/stratum/kuma-rotation-push` и удаляет временный файл;
монитор и порядок выката — [docs/kuma-rotation.md](../../../docs/kuma-rotation.md).
Идемпотентность: повторный `--apply` обновляет скрипт и push-URL, `rotation.json` не трогает.
## Ручной запуск

```bash
sudo /usr/local/sbin/stratum-token-rotation --dry-run   # показать, что созрело
sudo /usr/local/sbin/stratum-token-rotation --now dsh   # ротировать клиента сейчас
sudo journalctl -u stratum-token-rotation -n 20 --no-pager
sudo tail -n 5 /opt/stacks/stratum-mcp/data/rotation.log
```

## После ротации (делает владелец)

1. Взять новый токен из `/opt/stacks/stratum-mcp/secrets/<client>.token` (600) и вставить
   в клиент: для `perplexity` — custom connector, для `dsh` — credential-хранилище DSH
   (`STRATUM_MCP_TOKEN`).
2. Убедиться, что клиент работает: `POST /mcp tools/list` отвечает 200.
3. Закрыть окно: `node infra/stratum-mcp/scripts/tokens.mjs confirm <client>` (на хосте —
   той же командой через `docker run`, как в скрипте ротации). После `confirm` старый токен
   отзывается: `tokens.json` теряет `prev`.
4. Удалить файл с плейнтекстом: `rm /opt/stacks/stratum-mcp/secrets/<client>.token`.

Пока окно открыто, `rotate` для этого клиента отказывается работать — иначе можно потерять
ещё не заменённый токен.

## Откат

```bash
bash scripts/install-stratum-token-rotation.sh --remove   # выключить и убрать таймер и скрипт
```

`rotation.json` и `rotation.log` остаются — по ним видно историю. Открытое окно ротации
закрывается `confirm` (или отзывается `revoke <client>`, если новый токен не нужен).
`rotation.json` и `rotation.log` остаются — по ним видно историю. Открытое окно ротации
закрывается `confirm` (или отзывается `revoke <client>`, если новый токен не нужен).
Секрет `kuma-rotation-push` установщик снимает сам (`--remove`).
## Проверка после установки

```bash
systemctl is-enabled stratum-token-rotation.timer
systemctl list-timers stratum-token-rotation.timer --no-pager | head -3
sudo /usr/local/sbin/stratum-token-rotation --dry-run
```
Норма: таймер `enabled`, `NEXT` — ближайшие 04:20 CET, dry-run печатает «ротировать нечего»
(если до срока далеко) или список созревших клиентов. Отметка в Kuma с dry-run не уходит:
монитор получает пинг только с настоящего запуска (`rotated-N` или `failed-rc-N`).
Норма: таймер `enabled`, `NEXT` — ближайшие 04:20 CET, dry-run печатает «ротировать нечего»
(если до срока далеко) или список созревших клиентов.
