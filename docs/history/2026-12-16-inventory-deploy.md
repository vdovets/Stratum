# Инвентаризация и SMTP: выкладка 2026-12-16

Итог выкладки для владельца: что влито, что стало видно, как проверить и как
откатить. Не путать с `/inventory.html` (учёт всего) и `docs/history/*` — это
журнал крупных выкладок по правилу AGENTS.

## Что влито

- **PR #814** (squash `157e829`): движок инвентаризации, снимок/отчёт, страницы
  `/inventory.html` и `/inventory-engine.html`, мост `/inventory/{state,run,schedule}`,
  SMTP-fallback, реестр сущностей и правило «точка сборки».
- **PR #846** (`eb0fa14`): мост читает токен/секрет из `bridge.env`, если
  `tgbridge.env` нет (контейнер моста).
- **PR #847** (`3d3b216`): понимаются оба имени токена — `BOT_TOKEN` и
  `TELEGRAM_BOT_TOKEN`.

## Что стало видно и где смотреть

- **Портал:** `https://core.offlinenet.io/inventory.html` — правила, кнопка
  «Провести инвентаризацию», галка «Вкл. регламент», расписание, дата; рядом
  `https://core.offlinenet.io/inventory-engine.html` — движок.
- **Портал 1.39.0**, тег `portal-v1.39.0`; **мост 1.33.2**, тег `tgbridge-v1.33.2`.
- **Nginx портала:** `/opt/stacks/portal/nginx.conf` обновлён (маршруты
  `/inventory/state|run|schedule` в `tgbridge:8098`); бэкап
  `/opt/stacks/portal/nginx.conf.bak-20261215-214820`. Контейнер `portal`
  перезапущен (bind-mount файла не подхватил reload после замены файла).
- **SMTP:** мост видит `/run/secrets-deepseek/yandex-smtp` (проверено
  `docker exec tgbridge test -r ...`); письмо с отчётом отправлено
  (`stratum@stratum.is`), Telegram-отчёт доставлен в тему 510
  (`message 15613`).

## Как проверить

```sh
# с хоста (в контейнере моста)
sudo docker exec tgbridge node -e \
  'fetch("http://127.0.0.1:8098/inventory/state").then(r=>r.json()).then(j=>console.log(j.ok,j.snapshot,j.summary&&j.summary.files))'
# через портал
sudo docker exec portal wget -qO- http://127.0.0.1/inventory/state
# письмо/Telegram вручную
sudo docker exec tgbridge node /workspace/scripts/recon-mail.mjs --report /workspace/docs/recon/inventory-report.md
sudo docker exec tgbridge node /workspace/scripts/recon-tg.mjs --report /workspace/docs/recon/inventory-report.md --no-alert
```

Живое состояние на 2026-12-16: `ok=true`, `snapshot=true`, снимок 1627 файлов,
29 PL-строк, 343 сущности; страница портала отдаёт HTTP 200.

## Грабли и их цена

- **PR-checkout — merge ref:** снимок инвентаря в PR пересчитывается на
  слиянии с main; если main ушёл вперёд, `plugins` падает на `--check`. Перед
  merge — `git fetch origin main`, слияние и `node scripts/inventory.mjs --write`.
- **Токен бота в мосте:** файл называется `bridge.env`, переменная —
  `TELEGRAM_BOT_TOKEN`; в DSH — `tgbridge.env`/`BOT_TOKEN`. Понимаем оба.
- **SMTP в мосте:** в контейнере уже был смонтирован каталог секретов dsh в
  `/run/secrets-deepseek`; fallback читает его, отдельный mount не обязателен.
- **Nginx:** замена bind-mount файла конфигурации не подхватывается `reload` —
  нужен `docker restart portal`; конфиг проверен `nginx -t`.

## Откат

- Портал: вернуть `/opt/stacks/portal/html.bak-20261215-214555`.
- Nginx: вернуть `/opt/stacks/portal/nginx.conf.bak-20261215-214820` и
  перезапустить `portal`.
- Мост: вернуть `/opt/stacks/tgbridge/app.bak-20261215-214555` и перезапустить
  `tgbridge` (через Portainer или `docker restart`), проверить `/health`.
- Доступны теги `portal-v1.39.0` и `tgbridge-v1.33.2`; откат не удаляет
  исторические теги, а возвращает файлы/образцы до выкладки.
