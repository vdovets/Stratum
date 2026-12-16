# Словарь команд

Единственный источник пояснений к shell-командам:

- `dictionary.json` — команды (что делает, флаги, шаблоны аргументов,
  подкоманды, действие read/write/network/mixed/unknown), операторы (`|`, `>`,
  `>>`, `2>`, `2>&1`, `&&`, `||`, `;`, `&>`).
- Используется в двух местах:
  - окно одобрения (`@stratum/control`, `infra/dsh-control/client.js`) —
    раскрываемый разбор команды с русскими комментариями, метка
    «только читает / меняет / идёт в сеть», три вопроса, откат и совет;
  - школа (`infra/school`) — источник для уроков и штрафных вопросов про
    команды (пока вручную; общие термины синхронизированы).

Клиент DSH грузит один файл, поэтому словарь встраивается в
`infra/dsh-control/client.js` между маркерами `<command-dictionary:start/end>`:

```sh
node scripts/sync-command-dictionary.mjs           # обновить client.js
node scripts/sync-command-dictionary.mjs --check   # проверить синхронность (CI/тест)
```

Правила:

- Меняем только `dictionary.json`, затем синхронизация; руками блок в client.js
  не править.
- Каждая команда: `title`, `text`, `action` (`read`/`write`/`network`/`service`/
  `mixed`/`unknown`); флаги — `flags`; шаблоны — `argPatterns` (массив
  `{re, text}`); подкоманды — `subcommands` (и `composeSubcommands` у docker);
  опасные — не только словарь, но и `DANGER` в клиенте.
- Словарь — эвристика, не гарантия: сырой код и технические аргументы видны
  всегда, «не распознано» — честный ответ.
- Пояснения — для человека, по-русски, коротко; новые команды добавлять с
  тестом в `infra/dsh-control/test/approval-explain.test.mjs`.
