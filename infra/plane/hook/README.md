# Приёмник вебхуков Plane CE → Telegram

Служба `plane-hook`: Plane отправляет сюда вебхук о задаче или комментарии, а
тема Telegram получает короткую строку со ссылкой. Стек — `plane-hook` в Portainer
(один контейнер `node:22-alpine`), код — `hook.js`.

Поток:

```
Plane (api/worker) ──POST http://plane-hook:8080/plane──► hook.js
      X-Plane-Signature (HMAC-SHA256)                        │ проверка подписи, ответ 200 сразу
                                                             ▼
                                              Bot API → тема «Дела» в группе
```

## Карта «проект → чат и тема»

Один приёмник обслуживает несколько областей (решение 12.12 §13.2): маршрут берётся
из `routes` в `notify.json`, ключ — `projectId` (UUID проекта из события Plane) или
`project` (короткий идентификатор, например `SES`). Нет строки — событие идёт в
`chat`/`thread` по умолчанию, а не теряется. Новая область — строка в карте, а не
второй приёмник и второй секрет.

```json
"routes": [
  { "project": "SES", "projectId": "31f67cdb-…", "chat": "-100…", "thread": 5198, "area": "workspace" },
  { "project": "CRYPT", "projectId": "<uuid>", "chat": "-100…", "thread": 12, "area": "crypto" }
]
```

В `/health` видно `config.routes` — сколько маршрутов загружено; в логе доставки
пишется `area` (куда ушло). Проверка без Telegram —
`node --test infra/plane/hook/test/hook.test.mjs` (18 тестов, включая маршруты).

## Почему внутренний адрес, а не публичный домен

Plane не принимает `localhost`/`127.0.0.1`, но остальное зависит от списка
исключений SSRF: с версии 1.5.x он блокирует приватные адреса, если хост не в
`WEBHOOK_ALLOWED_HOSTS`. Контейнеры Plane и `plane-hook` живут в одной сети
`plane_default`, поэтому:

- вебхук идёт по имени `plane-hook` — без DNS, без сертификата, без публичной
  точки входа, и не зависит от внешнего интернета;
- единственная настройка в стеке `plane` — `WEBHOOK_ALLOWED_HOSTS=plane-hook`
  (переменная уже проброшена в compose как `WEBHOOK_ALLOWED_HOSTS: ${…}`).

Публичный вариант (NPM + сертификат + DNS) остаётся запасным: он нужен, только
если когда-нибудь появится второй инстанс Plane вне этой сети.

## Алерты Kuma (вторая роль службы)

Кроме вебхуков Plane служба принимает алерты мониторинга по адресу `POST /kuma`:
Kuma умеет слать webhook только в фиксированную тему через мост («Алерты»), а нам
нужна тема «Дела». Поэтому приёмник сам переводит алерт в строку и кладёт её в тему
из `notify.json`.

| Что | Значение |
|---|---|
| Адрес | `http://plane-hook:8080/kuma` (внутри `proxy_net` — там же, где Kuma) |
| Защита | заголовок `X-Kuma-Token`, значение — `KUMA_TOKEN` из `hook.env` |
| Формат | Kuma, тип содержимого JSON: `{monitor, heartbeat, msg}` |
| Без токена | `503`; токен не совпал — `401`; тело не JSON — `400` |
| Сеть | стек подключён к `plane_default` (Plane) и `proxy_net` (Kuma) |

Создать канал и монитор можно из терминала (нужен код 2FA для входа в Kuma):

```bash
bash scripts/ask-secret.sh kuma-totp --pattern '^[0-9]{6}$'
node scripts/kuma-monitor.mjs add-webhook --name "Plane-hook · тема Дела" --url http://plane-hook:8080/kuma --token-file /tmp/dsh-secrets/plane-kuma-token
node scripts/kuma-monitor.mjs add-http --name "Plane CE (plane.offlinenet.io)" --url https://plane.offlinenet.io --interval 120 --notify "Plane-hook"
node scripts/kuma-monitor.mjs test-notification "Plane-hook · тема Дела"
```

Токен приёмника — файл `/tmp/dsh-secrets/plane-kuma-token` (съедает его
`scripts/deploy-plane-hook.sh --secret` в `hook.env`, 600). Новый токен =
повторный `deploy-plane-hook.sh --secret` + правка заголовка в канале Kuma.

## Настройка (в порядке шагов)

1. **Стек `plane`** → Environment: добавить `WEBHOOK_ALLOWED_HOSTS=plane-hook`,
   обновить стек (Update the stack). Без этого Plane ответит `webhook: private ip`.
2. **Тема в Telegram** — «Дела»; её `thread_id` вписать в `notify.json` (`thread`).
   Пока `thread` пуст, приёмник ничего не отправляет (только пишет в лог
   «тема не выбрана») — так вебхуки не падают в общий чат.
3. **Деплой файлов службы:** `bash scripts/deploy-plane-hook.sh`
   (кладёт `hook.js` и `notify.json` в `/opt/stacks/plane-hook/app`; стек при этом
   не трогается — контейнер поднимается отдельным шагом ниже).
4. **Секрет вебхука:** Plane → Workspace settings → Webhooks → создать вебхук,
   скопировать секрет из CSV. Дальше:
   `bash scripts/ask-secret.sh plane-webhook` (одна строка в терминале, значения
   нет ни в чате, ни в git), затем
   `bash scripts/deploy-plane-hook.sh --secret --allow-dirty`.
5. **Стек `plane-hook`:** `bash scripts/deploy-plane-hook.sh --stack`
   (то же, что `node scripts/portainer-stack.mjs deploy plane-hook
   infra/plane/hook/docker-compose.yml`, или Portainer → Stacks → Add stack →
   Web editor с тем же файлом).
6. **Сам вебхук в Plane:** URL `http://plane-hook:8080/plane`, события —
   Work Item (created/updated), Work Item Comment. Сохранить.

## Проверка

```bash
# health из контейнера Plane (сеть plane_default)
node scripts/ct-exec.mjs plane-api-1 6000 <<'SH'
wget -qO- http://plane-hook:8080/health
SH
```

В ответе `{ok, counters, lastEvent, config}`. Дальше — живая проверка: сменить
статус задачи в Plane → в теме «Дела» появляется строка «🔄 … → Готово» со
ссылкой. В логе контейнера — `sent <ключ> · message <id>`; повтор того же события
даёт `dupe` (дедуп 10 минут).

### Проверка без Plane (HTTP-слой)

Подпись и ответы проверяются локально, без Plane и без Telegram:

1. Собрать тело события и подпись питоновским дампом (пробелы после разделителей,
   `sort_order` как `65535.0`), затем отправить:
   `curl -s -w ' %{http_code}' -X POST -H "X-Plane-Signature: $SIG" --data-binary @body.json http://127.0.0.1:8099/plane`.
2. Ожидаемый результат (проверено 09.12): без заголовка — `401`;
   с верной подписью — `{"ok":true} 200`, в `/health` —
   `lastEvent.sig: "py+sort_order:float"`, то есть совпал именно питоновский вариант
   канонизации; в логе — одна строка `rejected` и ошибка отправки, если в тестовом
   окружении нет `BOT_TOKEN` (тогда `counters.failed` растёт).

Журнал доставок самого Plane: Workspace settings → Webhooks → у вебхука видны
последние попытки и коды ответа (200 — принято, 401 — подпись не совпала).

## Подпись: почему проверяются варианты канонизации

Plane считает HMAC-SHA256 по строке `json.dumps(payload)` (Python: `", "`, `": "`,
не-ASCII как `\uXXXX`), а в теле отправляет компактный JSON. Поэтому `hook.js`
принимает подпись, если она совпала с одним из вариантов: raw-тело, компактный
JSON, питоновский дамп, он же с `sort_order`/`estimate_point` в виде float.
Тесты — `infra/plane/hook/test/hook.test.mjs`, вариант, который совпал, виден
в `/health` (`lastEvent.sig`).

## Ограничения

- Очередь доставки — в памяти: после рестарта контейнера повторы событий снова
  уйдут в тему (Telegram-дедуп не хранится на диске). Это осознанно: событий мало,
  а диск в контейнере не нужен.
- Сообщения длиннее 3500 символов обрезаются; комментарий — 500 символов.
- Правки полей, которых нет в `FIELD_LABEL` (`hook.js`), в тему не идут — иначе
  тема превращается в эхо истории задачи.

## Откат

- Вебхук в Plane — удалить или снять галочку Active.
- Стек — Portainer → Stacks → `plane-hook` → Delete.
- `WEBHOOK_ALLOWED_HOSTS` из стека `plane` убрать, стек обновить.
- Каталоги `/opt/stacks/plane-hook/app.bak-<штамп>` хранят предыдущие версии.
