# Перепривязка тем Telegram ↔ сессии DSH: разбор и проект

- Дата: 2026-12-01; сверка и закрытие хвоста — 2026-12-22.
- Статус: **реализовано, задеплоено и влито в `main`** 2026-12-01 (`feat/tgbridge-bindings`,
  коммиты `e3ad9fd`, `9e90a4c`, `235c911`; merge [PR #4](https://github.com/vdovets/Stratum/pull/4) `0199d6fc`; B1–B12 в 1.1.0,
  тесты 48/48; последний релиз того дня — 1.6.1, тег `tgbridge-v1.6.1`). Неделя
  наблюдения завершена; `state.threads` оставлен осознанно — проекция
  `active|pending` для отката (решение 2026-12-22, карточка
  `docs/sessions/2026-12-22-btc-rebind-close.md`).
  Бэкапы и откат — `docs/tgbridge-deploy-log.md`.
- Код: `projects/tgbridge/src/features/bindings.js`, `watchers.js`, `reconcile.js`.
- Связано: `docs/telegram-bridge.md`, `docs/decisions/0003-bot-thin-client.md`,
  `docs/decisions/0005-tgbridge-project.md`.

## 1. Что есть сейчас

`state.threads` — соответствие «тема → сессия»:

```json
"-100…:152": {
  "sessionId": "session-77a6db1c-…",
  "title": "BTC-субдомен: дашборд и анализ сигналов",
  "area": "/workspace/projects/crypto"
}
```

На старте `startWatchers()` проходит по всем записям и вызывает
`ensureWatcher(sessionId, chatId, threadId)`. Watcher держит `session/follow`,
ловит `user/message` и отправляет в тему `👤 (веб) …`.

## 2. Наблюдаемые ошибки

| № | Что происходит | Почему |
|---|---|---|
| B1 | `/open` привязывает тему, но веб-реплики не зеркалятся | `/open` не вызывает `ensureWatcher`; watcher появляется только после рестарта |
| B2 | Вторая тема на ту же сессию молчит | `sessionWatchers` ключ — `sessionId`; второй вызов `ensureWatcher` выходит по `has(sessionId)` |
| B3 | В логах `watcher: … session/not-found` каждые 3 секунды | Нет валидации сессии, нет backoff и перевода в `stale` |
| B4 | После удаления темы watcher продолжает жить | `dropDeadBinding` удаляет `state.threads`, но не трогает `sessionWatchers` |
| B5 | Старые/тестовые ID остаются в state после рестарта | `startWatchers` не сверяет state с `session/list` |
| B6 | `/sync` пишет «все привязаны», хотя тема мертва | `unmappedSessions` считает любую запись в state привязкой |
| B7 | Две темы могут быть привязаны к одной сессии, но mirror идёт только в первую | Нет инварианта «одна сессия — один primary» и нет fan-out |
| B8 | Мёртвая привязка в General (`threadId=0`) не удаляется | `dropDeadBinding` явно требует `threadId` |
| B9 | `/open <название>` может привязать не ту сессию | Поиск по подстроке без уникальности и подтверждения |
| B10 | Сессию переименовали/архивировали — тема и state устарели | Нет периодической сверки `session/list` и `workspace/follow` |
| B11 | Сообщения, отправленные в вебе во время разрыва follow, теряются | При реконнекте `lastSeq` берётся из snapshot, без `after`/курсора |
| B12 | Зеркало может молча не дойти | `send(...).catch(() => {})` глотает ошибки доставки |

Это не «одна ошибка», а отсутствие модели состояний. Ниже — предлагаемая.

## 3. Инварианты

1. **Активная привязка** существует только к живой, неархивированной сессии.
2. **Один watcher на сессию**, но у него может быть **несколько целей**
   (если разрешим алиасы). По умолчанию — одна primary-тема.
3. **Одна primary-тема на сессию.** Вторая тема — только явный алиас
   (`/bind --alias`), с предупреждением.
4. **Нет watcher без целей.** Нет целей — watcher останавливается.
5. **Stale-привязка не считается mapped** для `/sync` и авто-синхронизации.
6. **Ключ темы нормализован**: `<chatId>:<threadId|0>`; General — валидная тема.
7. **Любая команда привязки идемпотентна**: повтор не создаёт дубль.

## 4. Модель состояний

```mermaid
stateDiagram-v2
    [*] --> pending: тема создана, сессии нет
    pending --> active: первая задача / /open
    active --> stale: session/not-found / archived
    active --> orphan: тема удалена (TOPIC_ID_INVALID)
    stale --> active: сессия снова найдена / /rebind
    stale --> [*]: /unbind или очистка
    orphan --> [*]: /unbind
    active --> active: rename / title sync
```

- `pending` — тема есть, сессии ещё нет (после `/new`).
- `active` — сессия существует, watcher держит цель.
- `stale` — сессия исчезла/архивирована; тема остаётся, но mirror не работает;
  пользователю один раз приходит уведомление с предложением `/rebind`.
- `orphan` — тема удалена; запись удаляется, watcher теряет цель.

## 5. Новая структура

```js
state.bindings = {
  "chat:thread": {
    sessionId,
    title,
    area,
    status: "active" | "stale" | "orphan" | "pending",
    primary: true,
    boundAt,
    checkedAt,
    lastError
  }
};

watchers = Map<sessionId, {
  abort,
  targets: Set<"chat:thread">,
  lastSeq,
  backoffMs,
  consecutiveErrors
}>
```

`state.threads` можно оставить как алиас на `state.bindings` при миграции,
но лучше один источник истины.

## 6. Алгоритмы

### 6.1 `reconcile()` — сверка state с реальностью

Запуск: при старте, после `/open`, `/rebind`, `/sync`, раз в 5 минут.

1. `session/list` + `workspace/follow` (архивные ID).
2. Для каждой записи:
   - сессия есть и не архивна → `active`;
   - сессии нет → `stale`, снять цель с watcher;
   - тема мертва (по последней ошибке send) → `orphan`, удалить.
3. Обновить `title`/`topicName` из `session/list` (без переименования темы
   на каждом шаге — только при изменении).
4. Запустить/остановить watcher по числу целей.
5. Stale-записи не считать mapped.

### 6.2 `bind(topic, session, { move, alias })`

1. Проверить сессию: существует, не архивна.
2. Если сессия уже привязана к другой теме:
   - `move` → старую сделать `orphan`, уведомить, снять цель;
   - `alias` → добавить цель, предупредить;
   - иначе — отказ со списком привязок.
3. Записать `active`, `primary`.
4. `ensureWatcher(sessionId)` + добавить цель.
5. Переименовать тему по `topicName(area,title)`.
6. Ответить, куда привязано.

### 6.3 `unbind(topic, reason)`

1. Удалить цель из watcher.
2. Если целей не осталось — `abort()` и удалить watcher.
3. Удалить/пометить `orphan`.
4. Не архивировать сессию (это отдельное действие).

### 6.4 Watcher

- Один на сессию, цели — Set.
- На `user/message` — отправка во все активные цели.
- На `TOPIC_ID_INVALID` — удалить цель, `unbind` тему.
- На `session/not-found` — `stale`, уведомить тему один раз, backoff
  3 с → 30 с → 5 мин, после 5 ошибок остановиться.
- На реконнекте — по возможности `after: lastSeq`, иначе snapshot + пометка
  «возможен пропуск».
- Ошибка `send` — логировать, не глотать; счётчик и уведомление в General.

### 6.5 `/open` и `/rebind`

- `/open <id|название>`:
  - сначала точный sessionId/короткий ID;
  - затем точное совпадение названия;
  - если несколько — список с кнопками, не угадывать.
- `/rebind <id|название>` — переместить **текущую** тему на сессию;
  старая привязка снимается, watcher переезжает.
- `/unbind` — снять привязку с текущей темы.
- `/bindings` — таблица: тема, сессия, статус, primary, последняя проверка.

### 6.6 `/sync` и авто-синхронизация

- Кандидаты — только `active`/`pending` без primary.
- Если для сессии есть `stale`-запись — не создавать новую тему, а
  предложить `/rebind` (иначе плодятся дубли).
- Создание темы и запись state — идемпотентно: перед созданием проверить,
  что темы для sessionId ещё нет (повторный проход после сбоя).
- Авто-синхронизация не трогает темы вне наблюдаемых областей.

## 7. Миграция

1. Добавить `bindings` и читать старый `threads` как fallback.
2. При старте: `reconcile()`; stale-записи не удалять сразу, а помечать и
   присылать одно уведомление.
3. Перевести `/open` на `bind()`; добавить `/rebind`, `/unbind`, `/bindings`.
4. Перевести watcher на multi-target; удалить старый `sessionWatchers` Map.
5. Через неделю удалить `threads`, оставить `bindings`.

## 8. Тесты

- [x] Рестарт bridge со stale state: watcher не спамит, `/sync` не врёт. — B5 — `test/reconcile.test.js`, `test/binding-commands.test.js` (B6)
- [x] `/open` в новой теме: mirror работает сразу, без рестарта. — B1 — `test/watchers.test.js`
- [x] Два `/open` на одну сессию: второй получает отказ/алиас, не молчит. — B2, B7 — `test/watchers.test.js`, `test/bindings.test.js`
- [x] Удаление темы: привязка снимается, watcher живёт для других целей. — B4 — `test/watchers.test.js`
- [x] Архивирование сессии: `stale`, уведомление, нет вечного not-found. — B3, B10 — `test/watchers.test.js`, `test/reconcile.test.js`
- [x] Переименование сессии: тема обновляется, привязка не рвётся. — B10 — `test/reconcile.test.js`
- [x] General (`threadId=0`) можно отвязать. — B8 — `test/bindings.test.js`, `test/binding-commands.test.js`
- [x] `/sync` после stale: предлагает rebind, не создаёт дубль. — B6 — `test/binding-commands.test.js`
- [x] Два чата/две темы: fan-out или явный primary. — B2, B7 — `test/watchers.test.js`, `test/bindings.test.js`
- [x] Сообщение во время разрыва: либо доставлено по cursor, либо помечено. — B11 — `test/watchers.test.js`
- [x] B9: неоднозначное название не угадывается, а показывается списком — `test/binding-commands.test.js`
- [x] B12: ошибка доставки зеркала не глотается — `test/watchers.test.js`

## 9. Порядок работ (выполнено)

1. `reconcile()` при старте + раз в 5 минут. ✅
2. `ensureWatcher` в `/open` + multi-target. ✅
3. `dropDeadBinding` останавливает watcher. ✅
4. `/rebind` и `/bindings`. ✅ (плюс `/unbind`)
5. Полный рефакторинг `threads → bindings` с тестами. ✅

Деплой выполнен 2026-12-01 (см. `docs/tgbridge-deploy-log.md`). Наблюдение прошло;
код влит в `main` 2026-12-01 ([PR #4](https://github.com/vdovets/Stratum/pull/4)). `state.threads` не удалён: решением 2026-12-22
оставлен проекцией `active|pending` для отката на старый образ.

## 10. Реализация (2026-12-01, ветка feat/tgbridge-bindings)

| № | Как закрыто в коде |
|---|---|
| B1 | `/open` → `bindings.bind()` + `watchers.sync()`: цель появляется сразу, watcher стартует без рестарта |
| B2 | один watcher на сессию, `targets: Set`; вторая тема без `--alias` получает отказ со списком |
| B3 | на `session/not-found` — stale, одно уведомление, backoff 3 с → 30 с → 5 мин, после 5 ошибок стоп |
| B4 | `dropDeadBinding` → `unbind` + `watchers.sync()`; плюс reconcile каждые 5 минут проверяет тему через `editForumTopic` и снимает привязку по `TOPIC_ID_INVALID` |
| B5 | `reconcile()` при старте сверяет state с `session/list`: мёртвые id → stale, watcher им не поднимается |
| B6 | `unmappedReport()` считает mapped только `active/pending`; stale вынесен в отдельное предупреждение |
| B7 | инвариант одной primary на сессию в чате; `--alias` даёт fan-out, `--move` и `/rebind` переносят primary |
| B8 | ключ темы нормализован (`chat:0`), `dropDeadBinding` не требует `threadId` и снимает General |
| B9 | `resolveSession()`: точный id → короткий id → префикс → точное название → подстрока; несколько — кнопки `pick:` |
| B10 | `reconcile()` обновляет title/area, переименовывает тему только при изменении, архив → stale |
| B11 | на реконнекте snapshot-cursor сравнивается с `lastSeq`; пропуск догоняется `session/page` (`throughSeq`), иначе одно предупреждение |
| B12 | `sendWith` возвращает `ok:false`; watcher логирует, считает и один раз пишет в General |

Миграция: `state.bindings` — истина, `state.threads` — проекция `active|pending` для отката.
Переключение — `bindings.migrate()` при старте; старый `threads` читается как fallback,
а если старый код во время отката перепривязал тему, `threads` считается новее.

Тесты: `test/bindings.test.js`, `test/watchers.test.js`, `test/reconcile.test.js`,
`test/binding-commands.test.js`; `npm run verify` — 48/48.
