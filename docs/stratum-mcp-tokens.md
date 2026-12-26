# Токены stratum-mcp: выдача, окно ротации, расписание

- Дата: 2026-12-08
- Статус: **установлено и работает** 2026-12-08 (мост 0.2.0, таймер `enabled/active`,
  следующая проверка 09.12 04:21 CET, первая плановая ротация — март 2027)
- Связано: [stratum-mcp.md](stratum-mcp.md) (устройство моста),
  [infra/stratum-mcp/rotate/README.md](../infra/stratum-mcp/rotate/README.md) (файлы и откат),
  реестр `TM-05`, [backup-checks.md](backup-checks.md) (аудит моста в бэкапе)

## Зачем ротация

Токен моста — статический `Bearer`, живёт в коннекторе Perplexity и в credential-хранилище DSH.
Пока токен не меняется, утечка (скриншот, экспорт чата, чужой доступ к профилю) остаётся
незамеченной и бессрочной. Ротация по календарю ограничивает срок жизни токена — но **окно**
делает замену без простоя: новый токен выдаётся заранее и работает одновременно со старым,
пока клиент не переставлен. Срок реально ограничивается только на шаге `confirm`: пока окно
открыто, старый токен жив, а таймер каждый день пишет в журнал, что ротация не сделана.

## Что именно в `tokens.json`

```json
{
  "clients": {
    "dsh": { "hash": "<sha256 нового токена>", "prev": "<sha256 предыдущего>", "allow": ["*"] },
    "perplexity": { "hash": "<sha256>", "allow": ["recent_signals", "market_snapshot"] }
  }
}
```

- `hash` — действующий токен, `prev` — предыдущий на время окна (есть только пока окно открыто).
- Плейнтекста в `tokens.json` нет и не будет: только sha256-хеши. Значения живут
  в `/opt/stacks/stratum-mcp/secrets/<client>.token` (600) и удаляются после замены.
- В аудите (`/data/audit.jsonl`) виден только клиент, не токен.

## Команды

```bash
# в контейнере агента (репозиторий): работают с ./secrets по умолчанию,
# на сервере пути задаются переменными TOKENS_DIR/TOKENS_FILE
node infra/stratum-mcp/scripts/tokens.mjs list                     # клиенты и открытые окна
node infra/stratum-mcp/scripts/tokens.mjs issue dsh --allow '*'    # новый клиент/замена (старый сразу мёртв)
node infra/stratum-mcp/scripts/tokens.mjs allow dsh --allow recent_signals,market_snapshot  # сузить allow без смены токена/окна
node infra/stratum-mcp/scripts/tokens.mjs rotate dsh              # новый токен + prev (окно)
node infra/stratum-mcp/scripts/tokens.mjs confirm dsh             # закрыть окно: prev отозван
node infra/stratum-mcp/scripts/tokens.mjs revoke dsh              # отозвать клиента целиком
```

На сервере те же команды идут через тот же образ, что у стека (на хосте нет node) — так их
вызывает таймер; вручную:

```bash
sudo docker run --rm --network none \
  -v /srv/stratum/volume/infra/stratum-mcp:/app:ro \
  -v /opt/stacks/stratum-mcp/secrets:/secrets \
  -e TOKENS_DIR=/secrets -e TOKENS_FILE=/secrets/tokens.json \
  node:24-alpine node /app/scripts/tokens.mjs list
```

## Расписание

- Таймер `stratum-token-rotation.timer` — ежедневно 04:20 CET (05:20 МСК), после ночного бэкапа.
- Скрипт смотрит `secrets/rotation.json`: `intervalDays` (по умолчанию 90), список клиентов,
  даты последних ротаций. Ротирует только тех, у кого срок подошёл. Расписание ведётся
  в этом файле; `rotatedAt` в записи клиента в `tokens.json` — только отметка «когда выдан»,
  на расписание не влияет.
- Результат — строки в `data/rotation.log` (без секретов) и новый `<client>.token`.
- При установке даты выставляются на день установки: первая плановая ротация — через 90 дней.

## Порядок после ротации (владелец, 4 шага)

1. Взять значение из `/opt/stacks/stratum-mcp/secrets/<client>.token` (600) и вставить в клиент:
   `perplexity` — custom connector (Settings → Connectors → наш сервер → токен);
   `dsh` — credential-хранилище агента: ссылка `STRATUM_MCP_TOKEN` в
   `/root/.dsh/.credentials.yaml`, значение подставляется при старте DSH (после замены —
   перезапуск `dsh` или переустановка бандла, чтобы клиент переподключился).
2. Проверить, что клиент жив: `POST /mcp tools/list` отвечает 200 (или `mcp__stratum__*` в DSH).
3. Закрыть окно: `tokens.mjs confirm <client>` — старый токен отзывается.
4. Удалить файл с плейнтекстом: `rm /opt/stacks/stratum-mcp/secrets/<client>.token`.

Пока окно открыто, повторный `rotate` для этого клиента отказывается работать: иначе можно
потерять ещё не заменённый токен.

**Перезапуск моста не нужен** (это про сервис, не про DSH). Сервис перечитывает `tokens.json`,
когда меняются mtime и размер
(`src/tokens-store.js`), а битый или недописанный файл не роняет работающий мост — остаётся
последний рабочий набор, ошибка уходит в лог.

## Порядок применения (выполнено 2026-12-08)

Код и расписание нельзя было включать в один шаг: новый код читает окно ротации
(`prev`), а старый — нет. Порядок соблюдён:

1. **Выкладка кода 0.2.0** — контейнер `stratum-mcp` перезапущен (код монтируется из
   `/srv/stratum/volume`), `GET /healthz` отдаёт `"version":"0.2.0"`. Код 0.1.0 не
   перечитывал `tokens.json` и не знал `prev`, поэтому до этого шага ротацию запускать
   было нельзя: новый токен вступил бы в силу только со следующего рестарта, а старый
   к тому моменту был бы уже отозван — клиент отвалился бы без окна.
2. **Установка таймера** — `bash scripts/install-stratum-token-rotation.sh --apply`;
   скрипт сам проверяет версию и без `--force-old-code` на старом коде не включается.

Что стоит: `stratum-token-rotation.timer` — `enabled`, `active`, NEXT `2026-12-09 04:21 CET`;
`secrets/rotation.json` — интервал 90 дней, даты 2026-12-08; пробный `--dry-run` — «ротировать
нечего». Запись выкладки — [stratum-mcp-deploy-log.md](stratum-mcp-deploy-log.md).

## Установка и откат

```bash
bash scripts/install-stratum-token-rotation.sh           # план и текущее состояние, ничего не меняет
bash scripts/install-stratum-token-rotation.sh --apply   # поставить таймер (изменение сервера!)
bash scripts/install-stratum-token-rotation.sh --remove  # снять таймер и скрипт
```

Установка идёт по SSH из контейнера агента (ключ `ops/ssh/id_ed25519_stratum`, порт 2222,
пользователь `agent`). `--apply` и `--remove` — изменение сервера, поэтому только после «да».
`rotation.json` и `rotation.log` при откате остаются: по ним видно историю.

## Проверка

```bash
cd infra/stratum-mcp && node --test        # весь набор, включая ротацию и plan.mjs
node infra/stratum-mcp/scripts/tokens.mjs list
sudo /usr/local/sbin/stratum-token-rotation --dry-run   # на хосте: что созрело
systemctl list-timers stratum-token-rotation.timer --no-pager | head -3
```

Тесты закрывают: `prev` в `parseTokens`/`authenticate` (во время окна работают оба токена,
после `confirm` — только новый), горячую перезагрузку `tokens.json` без перезапуска
(`test/app.test.mjs` — HTTP-цикл «старый 200 → новый 200 → старый 403»), отказ `rotate`
при открытом окне, `plan.mjs` (сроки, битые даты, `--mark`).

## Границы

- Ротация не трогает права клиента (`allow`) — они переносятся из текущей записи.
- Уведомление: скрипт ротации на любом исходе пингует push-монитор Kuma «Ротация токенов
  stratum» (`up` — `rotated-N`, `down` — `failed-rc-N`), алерт — в Telegram, тема «Алерты».
  Код и порядок готовы; сам монитор и секрет на хосте ставятся после «да» —
  [kuma-rotation.md](kuma-rotation.md). Пока их нет, пинга нет и работает как раньше:
  журнал `rotation.log` и `journalctl -u stratum-token-rotation` — подробный след,
  `tokens.mjs list` по-прежнему показывает окно строкой `окно ротации`.
- Автоматически ничего не отзывается: `confirm` — шаг человека. Так окно не может «закрыться
  само» с ещё не заменённым у клиента токеном.
