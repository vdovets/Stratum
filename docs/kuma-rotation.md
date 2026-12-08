# Kuma-монитор: ротация токенов stratum-mcp

Дата: 2026-12-08. Тема сессии «Perplexity MCP 4 — хвосты моста» (P3-1).

- Связано: [stratum-mcp.md](stratum-mcp.md) (устройство моста),
  [stratum-mcp-tokens.md](stratum-mcp-tokens.md) (окно ротации и шаги владельца),
  [infra/stratum-mcp/rotate/README.md](../infra/stratum-mcp/rotate/README.md) (файлы и откат),
  реестр `TM-05`, таймер `stratum-token-rotation.timer`.

## Зачем

Ротация по календарю ходит сама, но её исход до 08.12 был виден только тому, кто
откроет `data/rotation.log` или `journalctl -u stratum-token-rotation`. Если таймер
перестанет запускаться, а клиент — видеть новый токен, об этом никто не узнает:
тихая поломка ровно того механизма, который закрывает риск утечки.

Решение: **push-монитор в Kuma + пинг из самого скрипта ротации**, как у ночного
бэкапа (`stratum-backup.sh`). Алерт уходит в Telegram, тема «Алерты».

## Как устроено

```
stratum-token-rotation.timer (ежедневно 04:20 CET)
   └─ /usr/local/sbin/stratum-token-rotation
        ├─ ротация по календарю (окно: новый токен + prev)
        └─ на любом исходе — push в Kuma:
             код 0  → status=up,   msg=rotated-<сколько выдано>
             иначе  → status=down, msg=failed-rc-<код>
                  └─ монитор «Ротация токенов stratum» → Telegram «Алерты»
```

- Монитор **push**: Kuma ждёт пинг раз в сутки и сама переводит монитор в `DOWN`,
  если пинга нет дольше интервала. Поэтому его `DOWN` означает «таймер не работает
  или ротация падает», а не «владелец забыл посмотреть».
- `--dry-run` **не пингует**: ручная проверка не должна выглядеть как работа таймера.
- Файла с push-URL нет — значит и пинга нет: ротация от уведомлений не зависит,
  отсутствие файла не ошибка (скрипт работает молча).

## Что где лежит

| Что | Где |
|---|---|
| Скрипт | `infra/stratum-mcp/rotate/rotate-tokens.sh` → `/usr/local/sbin/stratum-token-rotation` |
| Юниты | `infra/stratum-mcp/rotate/stratum-token-rotation.{service,timer}` → `/etc/systemd/system/` |
| Секрет (push-URL) | `/etc/stratum/kuma-rotation-push`, root:root 600, в git не попадает |
| Установка | `scripts/install-stratum-token-rotation.sh` (без флага — план, `--apply` — установка) |
| Журнал ротаций | `/opt/stacks/stratum-mcp/data/rotation.log` (без секретов) |

Скрипт читает push-URL из файла (`KUMA_PUSH_FILE`, по умолчанию
`/etc/stratum/kuma-rotation-push`); в самом файле — готовый URL вида
`https://status.offlinenet.io/api/push/<токен>`.

## Порядок выката

Монитор создаётся через socket.io после входа **с 2FA**, поэтому нужен один
6-значный код с телефона владельца. Код в чат не попадает:

1. **Монитор в Kuma** (агент, после «да» владельца):
   `bash scripts/ask-secret.sh kuma-totp --pattern '^[0-9]{6}$'`, затем
   `KUMA_TOTP_FILE=/tmp/dsh-secrets/kuma-totp KUMA_PUSH_OUT=/tmp/dsh-secrets/kuma-rotation-push \
   node scripts/kuma-monitor.mjs add-push --name "Ротация токенов stratum" --interval 93600 \
   --notify Алерты --description "Ротация токенов моста: пинг с каждого запуска (docs/kuma-rotation.md)"`
   — скрипт создаёт монитор типа `push`, проверяет сохранённый токен и сразу кладёт
   push-URL в `KUMA_PUSH_OUT` (600, значение не печатается). Без `KUMA_PUSH_OUT` скрипт
   пишет в файл антивирусного монитора (`kuma-antivirus-push`) — тогда секреты двух
   мониторов перепутаются, поэтому переменная обязательна.
2. **Секрет на хост и обновление скрипта**:
   `bash scripts/install-stratum-token-rotation.sh --apply` — переустановка
   идемпотентна: обновляет `/usr/local/sbin/stratum-token-rotation`, кладёт
   push-URL в `/etc/stratum/kuma-rotation-push` (по stdin, 600), перезапускает таймер
   (`enable --now` — расписание не меняется), временный файл секрета удаляет.
3. **Проверка**: `sudo /usr/local/sbin/stratum-token-rotation --dry-run` пинга не
   даёт (так задумано); первый настоящий пинг — ночной запуск. Проверить можно,
   запустив `--now <клиент>` только по «да» (это настоящая ротация) или дождавшись
   таймера.

Альтернатива без кода 2FA: владелец создаёт монитор в UI (`status.offlinenet.io` →
Add New Monitor → тип **Push**, имя `Ротация токенов stratum`, Heartbeat Interval
`93600`, Retries `0`, Notifications — `Telegram · тема Алерты`) и присылает Push URL
одной строкой: `bash scripts/ask-secret.sh kuma-rotation-push --pattern
'^https://status\.offlinenet\.io/api/push/[A-Za-z0-9]+'`.

## Как проверить

```sh
# на хосте: таймер и последний запуск
systemctl list-timers stratum-token-rotation.timer --no-pager | head -3
journalctl -u stratum-token-rotation -n 20 --no-pager

# секрет на месте и не читается всеми (значение не печатаем)
sudo stat -c '%a %U:%G %n' /etc/stratum/kuma-rotation-push

# журнал ротаций
sudo tail -n 5 /opt/stacks/stratum-mcp/data/rotation.log

# тесты скрипта: пинг up/down, dry-run молчит, без файла — работает
cd infra/stratum-mcp && node --test test/rotate-push.test.mjs
# тест отката установщика: --remove не включает таймер обратно
node --test scripts/install-stratum-token-rotation.test.mjs
```

В UI: `https://status.offlinenet.io` → монитор «Ротация токенов stratum»: статус,
последний пинг и сообщение (`rotated-N` или `failed-rc-N`).

## Откат

```sh
# уведомления убрать, ротацию оставить: снять только секрет
sudo rm -f /etc/stratum/kuma-rotation-push

# убрать всё (таймер, скрипт, секрет) — history остаётся
bash scripts/install-stratum-token-rotation.sh --remove
```

Монитор в Kuma — Edit → Danger Zone → Delete (или Active: off). `rotation.json`
и `rotation.log` при откате остаются: по ним видна история.

## Состояние

**2026-12-09: установлено и проверено** («да» владельца 2026-12-08).

| Что | Значение / где смотреть |
|---|---|
| Монитор | Kuma id **22** «Ротация токенов stratum», type `push`, интервал 93600 с (26 ч), канал «Telegram · тема Алерты» |
| Создан | агентом через socket.io после 2FA-кода владельца (`kuma-monitor.mjs add-push`), 2026-12-09 00:16 МСК |
| Секрет | `/etc/stratum/kuma-rotation-push`, root:root 600; временный файл в контейнере удалён |
| Скрипт | `/usr/local/sbin/stratum-token-rotation` обновлён вместе с секретом (`--apply`) |
| Таймер | `stratum-token-rotation.timer` — `enabled`, NEXT 2026-12-09 04:23 CET |
| Проверка пинга | ручной `status=up` → HTTP 200; на вымышленный токен Kuma отвечает 404 — значит 200 означает принятую отметку монитора 22 |
| Публикация | 09.12 по решению владельца — в группе «Сервисы» страницы `status.offlinenet.io/status/stratum` (20 мониторов), строка видна и на `/monitoring.html` |
| Первый плановый пинг | ночной запуск 09.12 04:23 CET (в UI Kuma — статус и сообщение `rotated-N`) |

Откат уведомлений: `sudo rm -f /etc/stratum/kuma-rotation-push` (ротация продолжит
работать); полностью — `scripts/install-stratum-token-rotation.sh --remove`.
