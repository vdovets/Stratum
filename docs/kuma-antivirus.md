# Kuma-напоминание: антивирусная проверка хостинга

Дата: 2026-12-06. Тема сессии «Развитие DSH 5» (шаг 3).

## Зачем

Антивирус Рег.ру (`u3518569`) проверяет сайты ежедневно сам, но результат смотрит
человек, и раз в неделю это делать забывается. Решение выбрано владельцем 2026-12-05:
**push-монитор в Kuma + таймер на хосте**, алерт — в Telegram, тема «Алерты».

## Как устроено

```
systemd-таймер stratum-antivirus-reminder.timer (ежедневно 09:00 CET ≈ 10:00 МСК)
   └─ /usr/local/sbin/stratum-antivirus-reminder
        ├─ /var/lib/stratum/antivirus-check моложе 7 дней → push status=up
        └─ старше или нет отметки                        → push status=down
              └─ Kuma: монитор «Антивирус сайтов (неделя)» → Telegram «Алерты»
```

Монитор пингуется каждый день, поэтому «молчит» только если сломался сам таймер
(это ловит heartbeat монитора, 8 дней). Статус монитора — это состояние проверки:
`DOWN` = «пора проверить», `UP` = «проверено недавно».

Файлы и подробности (поля монитора, откат) — `infra/kuma/antivirus-reminder/README.md`.

## Что где лежит

| Что | Где |
|---|---|
| Скрипт | `infra/kuma/antivirus-reminder/antivirus-reminder.sh` → `/usr/local/sbin/stratum-antivirus-reminder` |
| Юниты | `infra/kuma/antivirus-reminder/antivirus-reminder.{service,timer}` → `/etc/systemd/system/` |
| Установка | `scripts/install-antivirus-reminder.sh` (без флага — план, `--apply` — установка) |
| Отметка о проверке | `scripts/antivirus-check-mark.sh` (`--status` — когда отмечено) |
| Секрет (push-URL) | `/etc/stratum/kuma-antivirus-push`, root:root 600, в git не попадает |
| Отметка | `/var/lib/stratum/antivirus-check`, mtime = дата проверки |

## Порядок выката

1. **Владелец в Kuma** (`https://status.offlinenet.io`, вход с 2FA): Add New Monitor →
   тип **Push**, имя `Антивирус сайтов (неделя)`, Heartbeat Interval `691200`,
   Retries `0`, Notifications — канал `Telegram · тема Алерты`, Active. Save →
   открыть монитор → скопировать **Push URL**.
   Создавать через socket.io нельзя без 2FA-кода, поэтому — руками в UI
   (и по правилу «всё, что имеет интерфейс, — в интерфейсе»).
2. **Владелец в терминале** (одна строка, значение на экран не попадает):

   ```sh
   bash scripts/ask-secret.sh kuma-antivirus-push --pattern '^https://status\.offlinenet\.io/api/push/[A-Za-z0-9]+'
   ```

3. **Агент**: `bash scripts/install-antivirus-reminder.sh --apply` — ставит скрипт,
   юниты, секрет (через stdin, 600), включает таймер, делает пробный запуск и удаляет
   временный файл секрета.
4. **Проверка**: сразу после установки отметки нет → монитор станет `DOWN`, в Telegram
   придёт алерт «Пора проверить сайты антивирусом…». После `scripts/antivirus-check-mark.sh`
   следующий запуск переводит монитор в `UP` и присылает recovery.

## Как проверить

```sh
# на хосте
systemctl list-timers stratum-antivirus-reminder.timer --no-pager | head -3
sudo systemctl start stratum-antivirus-reminder.service
journalctl -u stratum-antivirus-reminder -n 3 --no-pager   # «status=down age_days=9999» и т.п.

# из контейнера агента
bash scripts/antivirus-check-mark.sh --status

# в UI
https://status.offlinenet.io  → монитор «Антивирус сайтов (неделя)», статус и последний пинг
```

## Откат

```sh
# на хосте
sudo systemctl disable --now stratum-antivirus-reminder.timer
sudo rm -f /usr/local/sbin/stratum-antivirus-reminder \
           /etc/systemd/system/stratum-antivirus-reminder.{service,timer} \
           /etc/stratum/kuma-antivirus-push
sudo systemctl daemon-reload
```

Монитор — в UI Kuma: Edit → Danger Zone → Delete (или Active: off).
Отметка `/var/lib/stratum/antivirus-check` безвредна.

## Состояние

**2026-12-06: файлы готовы, на сервер не выкачено.** Нужны действия владельца
(пункты 1–2 выше) и «да» на пункт 3. После выката — запись в `docs/inventory.md`
(раздел «Проверки хостинга») и в `docs/journal-deploy-log.md`.
