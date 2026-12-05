# Kuma-напоминание об антивирусной проверке хостинга

Проблема: антивирусная проверка сайтов на Рег.ру (`u3518569`) запускается ежедневно
автоматически, но **глазами результат смотрит человек**. Раз в неделю нужно открыть
панель, нажать проверку, убедиться, что «Вирусов нет», и записать дату в
`docs/inventory.md`. Без напоминания это забывается.

Решение — пара «push-монитор в Kuma + таймер на хосте»:

```
systemd-таймер (раз в сутки)
   └─ stratum-antivirus-reminder
        ├─ отметка «последняя проверка» моложе 7 дней → push status=up
        └─ старше (или отметки нет)               → push status=down
                                                     └─ Kuma шлёт алерт в Telegram «Алерты»
```

Монитор всегда «живой» (таймер пингует его каждый день), а его **статус** — это
состояние проверки. Просрочка видна владельцу в Kuma как `DOWN` с текстом
«Пора проверить сайты антивирусом…» и приходит сообщением в Telegram.

## Что где лежит

| Файл | Куда устанавливается на хосте |
|---|---|
| `antivirus-reminder.sh` | `/usr/local/sbin/stratum-antivirus-reminder` (root:root 755) |
| `antivirus-reminder.service` | `/etc/systemd/system/stratum-antivirus-reminder.service` |
| `antivirus-reminder.timer` | `/etc/systemd/system/stratum-antivirus-reminder.timer` |
| push-URL с токеном | `/etc/stratum/kuma-antivirus-push` (root:root **600**, в git не попадает) |
| отметка о проверке | `/var/lib/stratum/antivirus-check` (mtime = дата проверки) |

Установка — `scripts/install-antivirus-reminder.sh` (по умолчанию только план,
`--apply` ставит). Отметка о проверке — `scripts/antivirus-check-mark.sh`.

## Монитор в Kuma (создаёт владелец, 2FA)

API-ключ Kuma даёт доступ только к `/metrics`, а создание мониторов идёт через
socket.io после входа с 2FA — поэтому монитор заводится руками в UI
(заодно это правило «всё, что имеет интерфейс, — в интерфейсе»).

1. `https://status.offlinenet.io` → **Add New Monitor**.
2. Поля:

| Поле | Значение |
|---|---|
| Monitor Type | **Push** |
| Friendly Name | `Антивирус сайтов (неделя)` |
| Heartbeat Interval | `691200` секунд (8 дней — запас над недельной отметкой) |
| Retries | `0` |
| Notifications | `Telegram · тема Алерты` (тот же канал, что у остальных мониторов) |
| Description | `Раз в неделю: Рег.ру → Хостинг → Антивирус, «Вирусов нет», затем scripts/antivirus-check-mark.sh` |
| Active | да |

3. **Save** → открыть монитор → скопировать **Push URL** вида
   `https://status.offlinenet.io/api/push/<токен>`.

Токен — это секрет: в чат его не вставлять. В терминале (одна строка):

```sh
bash scripts/ask-secret.sh kuma-antivirus-push --pattern '^https://status\.offlinenet\.io/api/push/[A-Za-z0-9]+'
```

Дальше `install-antivirus-reminder.sh --apply` прочитает `/tmp/dsh-secrets/kuma-antivirus-push`,
положит его на хост в файл `600` и удалит временный файл.

## Проверка

```sh
# на хосте
systemctl list-timers stratum-antivirus-reminder.timer
sudo systemctl start stratum-antivirus-reminder.service
journalctl -u stratum-antivirus-reminder -n 5 --no-pager   # строка «status=… age=…»
```

- сразу после установки отметки нет → монитор станет `DOWN` с текстом «Пора проверить…»,
  в Telegram придёт алерт. Это и есть напоминание.
- после `scripts/antivirus-check-mark.sh` следующий запуск таймера (или ручной
  `systemctl start`) переводит монитор в `UP` — в Telegram придёт «recovery».

## Откат

```sh
# на хосте
sudo systemctl disable --now stratum-antivirus-reminder.timer
sudo rm -f /usr/local/sbin/stratum-antivirus-reminder \
           /etc/systemd/system/stratum-antivirus-reminder.{service,timer} \
           /etc/stratum/kuma-antivirus-push
sudo systemctl daemon-reload
```

Монитор в Kuma удалить в UI (Edit → Danger Zone → Delete) или оставить выключенным
(Active: off) — тогда он просто не будет слать алертов. Отметка
`/var/lib/stratum/antivirus-check` безвредна, её можно удалить.

## Почему не «просто монитор с heartbeat 7 дней»

Можно было бы не ставить таймер вовсе: не пришёл пинг за 7 дней — Kuma сама напишет.
Но тогда: (1) текст алерта — служебный «is DOWN», без инструкции; (2) нет машинной
отметки «когда проверяли в последний раз», а `docs/inventory.md` по правилу
«цифры не пишутся руками» должен подтверждаться файлом; (3) непонятно, контейнер
лёг или проверку забыли. Таймер различает эти случаи.
