# Публичный снимок сессии DSH для внешних читателей (02.01.2027)

## Что
- Запрос владельца: дать Perplexity (внешний ИИ без браузерной сессии) ссылку, чтобы прочитать сессию. Штатный LiveShare не подходит: relay на любой ссылке требует вход viewer (`/__liveshare/viewer-login`), режим `open` = любой *залогиненный* пользователь relay.
- Сделан read-only статический снимок сессии: HTML + TXT (реплики user/assistant, без reasoning, инструментов и файлов), capability-ссылка без входа: `https://liveshare.offlinenet.io/__liveshare/public/<token>` (и `.txt`), TTL 168 ч, `cache-control: no-store`, `x-robots-tag: noindex, nofollow`.
- Выпуск 02.01.2027 23:37 MSK: 76 сообщений, действует до 09.01.2027 23:37 MSK; токен не публикуется в docs (выдан владельцу в чате, хранится в `var/liveshare-relay/data/public/`). Предыдущий тестовый токен отозван (404). Секреты не попали: проверка на 3 известных значения (пароли relay, токен Portainer) — 0 совпадений.
- Ссылка — секрет (capability URL): любой с ней прочитает переписку; не публиковать открыто; отзыв — удаление токена.

## Как сделано
- Генератор: `var/session-public-snapshot.mjs` (в контейнере `dsh`): DSH API `session/events` страницами по `beforeSeq`, HTML+TXT+JSON в `/workspace/var/liveshare-relay/data/public/`; ключи `--session`, `--title`, `--ttl-hours`, `--revoke <token>`, `--list`. Маскирует известные секреты и присваивания `password=`/`token=`.
- Relay (`dsh-liveshare-relay@0.1.0`, наш экземпляр в `/workspace/var/liveshare-relay/app`): локальный патч `lib/main.js` — маршрут `GET|HEAD /__liveshare/public/<token>[.txt]` читает `<каталог БД>/public/<token>.{html,txt,json}`; 404 — нет токена, 410 — истёк `expiresAt`, 405 — иной метод. Патч: `infra/liveshare-relay/patches/public-snapshot.patch` (применять из корня пакета, `patch -p1`); копия патченого файла — `var/main-liveshare-relay-patched.js`. Обновление relay из npm перезапишет патч — накатить заново.
- Рестарт контейнера `liveshare-relay` через Portainer API (health ok через 1.5 с). Остальные маршруты не менялись: `GET /` → 302, viewer-login 200, health ok.

## Проверка
- Анонимный curl без cookie: HTML 200 `text/html` (169 КБ), TXT 200 `text/plain` (164 КБ), битый токен 404, отозванный токен 404; health ok; `GET /` 302.
- В снимке 76 сообщений user/assistant (только текст), без вложений, файлов и вывода инструментов.

## Отзыв
- `node scripts/liveshare-public-snapshot.mjs --revoke <token|all>` или `--revoke-session <id|часть названия>` (файлы удаляются, ссылка → 404) или по TTL (→ 410).
- `node scripts/liveshare-public-snapshot.mjs --list` — активные/истёкшие токены; `--prune` — удалить истёкшие.

## Риски/что осталось
- Ссылка = пароль; переписка без секретов, но с внутренними деталями (имена хостов, пути) — делиться точечно; срок 7 дней, потом пересоздавать.
- Патч relay локальный (вне npm-пакета) — при обновлении relay проверить/накатить.
- Снимок статический (на момент генерации), не живая сессия: новых сообщений в нём нет.
- Скрипт-генератор вынесен в `scripts/liveshare-public-snapshot.mjs` (см. ниже).

## Любая сессия (03.01.2027 00:52 MSK)
- Генератор перенесён в `scripts/liveshare-public-snapshot.mjs` (реестр скриптов и каталог админ-скриптов обновлены): `--sessions [подстрока]` — список сессий (id, название из `projections.values.title`, время, running), `--session <id|часть id|часть названия>` — выбрать любую сессию (обычную или подсессию: родитель ищется по `subagentCatalog` в списке сессий), `--title`, `--ttl-hours` (1–720, по умолчанию 168), `--json`; `--list`, `--revoke <token|all>`, `--revoke-session <...>`, `--prune`.
- Проверено на другой сессии: подсессия `cf070075-…` (7 сообщений) — анонимный HTML 200 (29,7 КБ), затем `--revoke-session` → ссылка 404; основная ссылка `8oxw…` осталась 200. `--sessions "Ссылка на чтение"` находит эту сессию по названию.
- Секреты маскируются так же (пароли relay, токен Portainer, gh-token, `password=`/`token=`).
- Решение и альтернативы: `docs/decisions/2027-01-02-liveshare-public-snapshot.md`.
