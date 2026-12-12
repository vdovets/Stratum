# ingress — одна дверь для внешних событий

Маленький приёмник: проверяет ключ и подпись, отсекает повтор, кладёт событие
файлом в карантин. **Ничего не исполняет** — ход агента начинается по человеку
или по пассивному типу, и это дело не двери.

Контракт и решения — [docs/ingress.md](../../docs/ingress.md). Здесь только код.

## Запуск

```bash
INGRESS_PORT=8099 INGRESS_KEYS_FILE=/run/secrets/ingress-keys INGRESS_INBOX=/workspace/inbox node server.js
```

Без файла ключей процесс **не стартует**: дверь без ключей — это открытая дверь.

## Ключи

Файл `/run/secrets/ingress-keys`, по строке на источник:

```
kuma:<keyId>:<secret>
# комментарий
forms:<keyId>:<secret>
```

`<keyId>` — не секрет, он ходит в заголовке `X-Key-Id`; `<secret>` — только в HMAC.
Ротация окном: два ключа одного источника живут одновременно.

## Форма запроса

```
POST /event
X-Source: kuma | plane | crypto | forms | tradingview | n8n | perplexity
X-Key-Id: <id>
X-Signature: sha256=<HMAC(secret, raw body)>
Idempotency-Key: <уникальный на событие>

{"type":"kuma.down","version":1,"ts":"2026-12-12T12:00:00Z","payload":{…}}
```

Ответы: `202 {id}` — принято, лежит в `inbox/events/<дата>/<id>.json`; `400` — контракт
или неизвестный `type`; `401` — ключ или подпись; `409` — повтор по `Idempotency-Key`;
`413` — тело больше 256 КБ.

## Проверки

```bash
node --test test/*.test.js   # 14 тестов: ключ, подпись, дубль, размер, карантин
```
