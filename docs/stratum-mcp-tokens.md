# Токены stratum-mcp: выдача, окно ротации, расписание

- Дата: 2026-12-08
- Статус: код и расписание готовы, таймер на хосте **не установлен** — ждёт «да» владельца
  на применение `infra`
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

## Порядок применения (после «да», двумя шагами)

Код и расписание нельзя включать в один шаг: новый код читает окно ротации (
`prev`), а старый — нет. Поэтому:

1. **Выкладка кода** (версия в `infra/stratum-mcp` поднята до 0.2.0): рестарт стека
   `stratum-mcp` в Portainer (Stacks → Update the stack → Re-pull не нужен, код из тома,
   но контейнер надо пересоздать). Проверка: `GET /healthz` отдаёт `"version":"0.2.0"`.
   В проде сейчас **0.1.0**, поэтому до этого шага ротацию запускать нельзя: код 0.1.0
   не перечитывает `tokens.json` вообще и не знает `prev` — новый токен вступит в силу только
   со следующего рестарта стека, а старый к тому моменту уже отозван: клиент отвалится
   на рестарте, без окна. Скрипт установки проверяет версию и без `--force-old-code`
   отказывается включать таймер на старом коде.
2. **Установка таймера**: `bash scripts/install-stratum-token-rotation.sh --apply`.

Если между шагами что-то пошло не так — до установки таймера ничего не меняется само:
ротация выполняется только вручную (`--now <client>`) или таймером.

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
- Уведомления о ротации пока нет: факт виден в `rotation.log`, `journalctl -u stratum-token-rotation`
  и строкой `окно ротации` в `tokens.mjs list`. Push-монитор Kuma на ротацию — отдельная
  строка в [backlog](backlog.md) (P3), чтобы не заводить новый объект в этом PR.
- Автоматически ничего не отзывается: `confirm` — шаг человека. Так окно не может «закрыться
  само» с ещё не заменённым у клиента токеном.
