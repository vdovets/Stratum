# Теги: модель, права, аудит, индекс и API

Статус: **1.17.0 влито и выложено 2026-12-08**, задание 2 плана тем/тегов
([docs/prompts/tgbridge-topics-tags-plan.md](prompts/tgbridge-topics-tags-plan.md),
[задание](prompts/tgbridge-2-tags-core.md)). Код — `projects/tgbridge/src/features/`.
Что осталось на задание 3: окно тегов в web/PWA, полный `/find`, страница портала.

## 1. Зачем

Теги — второй разрез поверх тем и сообщений: тема остаётся темой (сессия, архив,
проект), но получает метки `#проект`, `#todo`, `#решение`. Один магазин тегов на
три экрана (Триплекс: TG, веб/PWA, портал) — в tgbridge, потому что он уже владеет
привязками и видит сообщения в обе стороны.

- **Ручные** теги ставит человек: из Telegram (`/tag`) и из API (сюда позже придёт
  окно web/PWA).
- **Авто-теги** вычисляет бот из того, что знает: область сессии, статус темы,
  источник последней реплики и события журнала DSH.
- **Аудит** отвечает на «кто, когда и откуда» поставил тег — без догадок.

## 2. Где что лежит

| Данные | Где | Лимит | Кто пишет |
|---|---|---|---|
| Ручные теги темы | `state.bindings['chat:thread'].tags` | 10 на тему | бот, API |
| Реестр имён | `state.tagRegistry[tag] = {createdAt, by, color, description}` | — | бот при первом использовании |
| Право на тему | `state.tagAccess['chat:thread'][userId] = ['tag','untag']` | — | только владелец |
| Индекс сообщений | `data/tag-index.json` (рядом со `state.json`) | 2000 записей | бот, увидев сообщение |
| Аудит | `data/tag-events.json` | 5000 событий | бот, API |

- Файлы пишутся атомарно (tmp + rename), права `600`; в git не попадают.
- `state.json` растёт только на ручные теги и реестр — это единицы килобайт.
- Авто-теги **не хранятся**: вычисляются при чтении, чтобы не разъезжаться
  с привязкой и журналом.

## 3. Ручные теги

### 3.1. Нормализация

- `#`, регистр и пробелы не важны: `#Проект` = `проект`, `два слова` = `два_слова`.
- Разрешены буквы (RU/EN), цифры, `_`, `-`; длина 1–32; пустой — отказ.
- `#проект` и `#project` — разные теги (алиасы — позже, если попросит владелец).
- Максимум 10 ручных тегов на тему; дубль — no-op; ответ одной строкой.

### 3.2. Команды

| Команда | Что делает | Кто может |
|---|---|---|
| `/tag <тег> [тег…]` | поставить теги этой теме | owner или право в теме |
| `/tag` без аргумента | теги темы + кнопки «Снять» и «Все теги» | все, кому доступен бот |
| `/untag <тег>` | снять тег (повтор — no-op) | owner или право в теме |
| `/tags` | в теме — теги темы; в General — облако с counts | viewer тоже (чтение) |
| `/tags <тег>` | темы, где стоит тег (базовый список) | viewer тоже |
| `/tag list` | реестр тегов с counts и авто-сводкой | viewer тоже |
| `/tag_grant <id>` | выдать право ставить/снимать теги **в этой теме** | только owner |
| `/tag_revoke <id>` | снять право в этой теме | только owner |
| `/tag_access` | кому и где выдано право | только owner |

Кнопки: `tag:rm:<index>:<hash>` — «Снять #тег» (ссылка короткая, ≤ 64 байт
callback_data, с контрольными символами: если теги успели измениться, кнопка
честно отвечает «Теги обновились»), `tag:menu` — реестр, `tag:back` — назад к теме.
В каталоге тем кнопка `tp:tags`, на General-дашборде — `dash:tags`.

### 3.3. Права

- **owner** — владелец из `ALLOWED_USERS`/`state.roles` (см. `src/roles.js`);
  ставит и снимает теги в любой теме и выдаёт право.
- **grant** — пользователь, которому владелец выдал право **на конкретную тему**:
  `state.tagAccess['-100…:529']['60148637'] = ['tag','untag']`. В другой теме права нет.
- **viewer без grant** — видит теги (команда `/tags` разрешена), но `/tag` и
  `/untag` отвечают «Ставить теги может владелец или тот, кому выдано право».

## 4. Авто-теги из DSH

Вычисляются при чтении (`src/features/tags.js`, `EVENT_TAG_RULES`).

| Группа | Теги | Источник |
|---|---|---|
| Область | `#workspace`, `#crypto`, `#journal` (slug из `binding.area`) | привязка |
| Статус | `#актив`, `#архив` | `status`, `topicClosed`, `lastError` |
| Источник | `#web`, `#tg` | последняя реплика темы: память процесса (любая), после рестарта — по индексу |
| События | `#tool`, `#approval`, `#question`, `#plan`, `#goal`, `#model`, `#file` | журнал сессии: `tool/call`, `approval/asked`, `ask_user_question`, `todo/write`/`plan/mode`, `goal/change`, `model/selection`, `present`/`session/attachment` |
| MCP/плагины | `#mcp`, `#plugin` | `tool/call` с именем инструмента (`mcp__…`, `…plugin…`) |

- «Прослеживаемость» — журнал фактов, а не пересказ мыслей: каждый авто-тег несёт
  `eventSeq` (в API) и ссылку на сообщение/сессию; в таймлайне — `user → assistant →
  tool → approval` со сниппетами видимых событий (скрытые reasoning-блоки не отдаются).
- Авто-теги вручную не ставятся и не снимаются («это авто-тег»); ручным не мешают.
- Если журнал недоступен (API лежит), остаются область/статус/источник — без падения.

## 5. Индекс сообщений

- Бот смотрит **только то, что видел сам**: сообщение в теме (Telegram) или
  зеркало из веба; историю и чужие чаты не читает.
- Из текста берутся **явные** хэштеги `#тег` (RU/EN, границы слова). URL, инлайн-код
  и код-блоки, markdown-цели ссылок игнорируются.
- Запись: `{tag, chatId, threadId, messageId, sessionId, ts, snippet ≤ 80, source}`;
  дедуп по `chat:thread:messageId:tag`.
- Сообщения без хэштегов не индексируются. Лимит 2000, при переполнении вытесняются
  самые старые. Файл можно удалить — пересоздастся.

## 6. Аудит `tagEvents`

`data/tag-events.json`:

```js
{ version: 1, events: [
  { id, at, action: 'add'|'remove'|'auto'|'grant'|'revoke', tag,
    target: 'topic'|'message', chatId, threadId, messageId, sessionId,
    eventSeq, by, source: 'tg'|'web'|'api'|'journal', reason, snippet }
] }
```

- Ручные изменения пишутся из `/tag`, кнопок и API: `by` — Telegram id, `source` — откуда.
- Авто-события (`action: 'auto'`) пишет watcher на `tool/call`, `approval/asked`,
  `todo/write`, `plan/mode`, `goal/change`, `model/selection`, `session/attachment`;
  дубль по `sessionId:eventSeq:tag` не пишется (догон после реконнекта не раздувает файл).
- Лимит 5000; старые вытесняются. API отдаёт не больше 200 за запрос.

## 7. HTTP API

Живёт в том же процессе, что и `:8098` (`/health`, `/notify`, `/alert`) —
`src/features/tags-api.js`, маршрут подключается в `routeRequest`.

| Маршрут | Что отдаёт |
|---|---|
| `GET /tags` | реестр ручных тегов с counts, авто-сводка (статус, области, источники), итоги |
| `GET /tags/index?tag=&area=&status=&sessionId=&page=&pageSize=` | темы (ручные+авто теги) и сообщения индекса со ссылками; при `sessionId` — таймлайн шагов |
| `GET /tags/events?tag=&sessionId=&action=&limit=` | аудит, новые сверху, ≤ 200 |
| `GET /tags/health` | версия, размеры и cap индекса/аудита, лимит и CORS; без путей и секретов |
| `POST /tags` | `{action:'add'|'remove', tag, chatId, threadId, by?}` — ручной тег |

```bash
curl -H "Authorization: Bearer $TAGS_API_TOKEN" http://127.0.0.1:8098/tags
curl -H "Authorization: Bearer $TAGS_API_TOKEN" 'http://127.0.0.1:8098/tags/index?tag=проект'
curl -H "Authorization: Bearer $TAGS_API_TOKEN" -H 'content-type: application/json' \
  -d '{"action":"add","tag":"проект","chatId":-1003959616343,"threadId":529}' \
  http://127.0.0.1:8098/tags
```

- **Токен:** `Authorization: Bearer <TAGS_API_TOKEN>`; значение — секрет
  `/run/secrets/tags-token` (или env `TAGS_API_TOKEN`). Без токена — `401`.
  Токен не логируется и не отдаётся ни одним маршрутом.
- **CORS:** только `https://agents.offlinenet.io` и `https://core.offlinenet.io`
  (и `http://localhost:*` для отладки); методы GET/POST/OPTIONS; без credentials.
- **Rate limit:** 30 запросов в минуту на IP, дальше `429`.
- **POST** действует от имени владельца (токен = доступ владельца). Если передан
  `by`, проверяются его роль и grant на тему: viewer без права — `403`.
- API отдаёт только чаты из `ALLOWED_CHATS` — и в `/tags`, и в `/tags/events`;
  не отдаёт секреты, пути вне
  `/workspace` и полные тексты сообщений (только сниппеты; полный текст — в сессии).
- Публичный маршрут в NPM **не открыт** — это отдельный PR после проверки (задание 3).

## 8. CLI агента

```bash
node scripts/tags.mjs list
node scripts/tags.mjs add проект --chat -1003959616343 --thread 529
node scripts/tags.mjs remove проект --chat -1003959616343 --thread 529
node scripts/tags.mjs find проект
node scripts/tags.mjs events --tag проект
```

- База: `TAGS_API_URL` (по умолчанию `http://127.0.0.1:8098`); токен:
  `$TAGS_API_TOKEN` или файл `TAGS_TOKEN_FILE` (`/run/secrets/tags-token`).
- Токен не печатается; ошибки — без значения секрета. Скилл для агента —
  `.agents/skills/tags/SKILL.md`.

## 9. Тесты и приёмка

Автотесты: `test/tags.test.js`, `test/tag-index.test.js`, `test/tags-api.test.js`,
`test/tags-cli.test.js`, полигон команд (`test/polygon.test.js`). Ручной прогон —
T-190…T-202 в [docs/tgbridge-test-plan.md](tgbridge-test-plan.md).

## 10. Деплой и откат

Деплой — **только после «да» владельца** и по [deploy-log](tgbridge-deploy-log.md):

1. Бэкап `state.json` и файлов тегов (`data/tag-index.json`, `data/tag-events.json`),
   если уже есть.
2. Секрет `tags-token` в стеке (Portainer → `dsh`/`tgbridge` → secrets) —
   файл `/run/secrets/tags-token` в контейнере; без него API отвечает `401`.
3. `bash scripts/deploy-tgbridge.sh` (образ, 3 бэкапа, смоук).
4. Проверка: `/health` → `version 1.17.0`; `/tag`, `/tags` в теме; `GET /tags/health`
   с токеном изнутри контейнера; `scripts/tags.mjs list`.

Откат: вернуть предыдущий образ (фича аддитивная). `state.json` получит только
`tags`, `tagRegistry`, `tagAccess` — старый код их игнорирует. Файлы
`data/tag-index.json` и `data/tag-events.json` можно удалить: пересоздадутся.
Токен-файл оставить — он ничего не ломает.

## 11. Что не делали

- Окно тегов в web/PWA, `/find` по всем полям и страница портала — задание 3.
- Алиасы тегов (`#проект` = `#project`), цвета и описания в UI — позже, по запросу.
- Чтение истории чатов и чужих чатов; открытие API в интернет без токена.
- Удаление тем и изменение привязок — теги этого не касаются.
