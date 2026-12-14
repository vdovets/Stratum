# События Спирали: контракт шины

Дата: 2026-12-13. Статус: первый этап (`docs/visions/spiral-os.md` §«Этапы», п. 1).
Код: `scripts/lib/spiral-events.mjs`, CLI `scripts/spiral-event.mjs`, тест
`scripts/spiral-events.test.mjs`. Панель: `/spiral.html` (`docs/portal/spiral_page.py`).

Зачем: у сессии уже есть цель, план, стражи, заявки и выкладки, но между ними нет
общей памяти. Каждый пишет своё и читает своё. Журнал делает факты видимыми всем:
кто стартовал, что трогал, что нашёл страж, где пересеклись заявки и что выложено.
Из одного файла считаются панель портала и строка preflight.

## Где и в каком виде

- Файл: `<общий корень>/var/spiral/events.jsonl` — общий том, **вне git** (как
  `.cache/session-claims` и `.cache/host-status.json`). Общий корень находится по
  `git rev-parse --git-common-dir`, поэтому событие из worktree попадает в тот же
  журнал, что и из сборочного дерева.
- Формат: одна строка — один JSON. Журнал **append-only**: строки не переписываются
  и не удаляются. Читатель обязан пропускать битые строки, а не падать. Старый `.cache/spiral/events.jsonl` один раз переносится в `var/spiral`; старые строки с `v: 1` читаются, новые пишутся с `schema_version`.
- Строка (схема `schema_version: 1`):

```json
{
  "schema_version": 1,
  "ts": "2026-12-13T22:40:00.000Z",
  "type": "session.start",
  "module": "session",
  "session": "session-a4cc7fa6-a945-47b5-a369-00aceebcada3",
  "data": { "topic": "спираль: события", "paths": ["docs/spiral/"], "ttl": 240 }
}
```

- `ts` — UTC, ISO 8601; `module` задаётся типом события; `session` — id сессии
  (или `pid-…`); `data` — только факты репозитория: пути, темы, числа, имена.
- Потолок строки — 16 КБ, длинные списки `files`/`paths` обрезаются до 500
  элементов и получают `data.truncated: true`.
- Ротации пока нет: события на сессию — это единицы килобайт. Когда файл
  станет большим, это будет отдельное решение, а не тихая потеря старых строк.

## События

| Тип | Модуль | Кто пишет | Кто читает | Обязательные поля `data` |
|---|---|---|---|---|
| `session.start` | `session` | `scripts/session-claim.mjs --claim` (после записи заявки) | preflight, `/spiral.html`, стражи | `topic`, `paths` |
| `diff.touched` | `diff` | `scripts/gh-pr.mjs` (перед PR, по диффу ветки) | `/spiral.html`, будущий виток | `branch`, `files`, `count` |
| `guard.finding` | `guards` | сессия после каждого стража: `scripts/spiral-event.mjs guard …` | `/spiral.html`, виток, Навигатор | `guard`, `findings`, `p1` |
| `claim.overlap` | `claims` | `scripts/session-claim.mjs` (отказ заявки или `--check`), `scripts/gh-pr.mjs` (чужой путь в диффе) | `/spiral.html`, preflight, стражи | `stage`, `paths` |
| `deploy.ok` | `deploy` | `scripts/deploy-tgbridge.sh` (после зелёного `/health` или обновления портала; без `--no-restart`) | `/spiral.html`, preflight; отдельный журнал выкладок — `/deploy.html` | `target`, `version`, `commit` |
| `norma.scan` | `norma` | `scripts/norma.mjs` после каждого прогона | `/spiral.html` (подблок «Норма»), виток | `findings`, `p1`, `norms`, `duration_ms` |
| `norma.finding` | `norma` | `scripts/norma.mjs cut --apply` (N3): по каждой срезанной находке | `/spiral.html`, журнал рецизий | `id`, `kind`, `severity`, `object`, `norm` |
| `norma.cut` | `norma` | `scripts/norma.mjs cut --apply` — рецизия (N3), только с «да» владельца | `/spiral.html`, журнал рецизий | `batch`, `ids`, `restored_from`, `commit` |
| `note.sent` | `sessions` | `scripts/session-note.mjs write` | `/spiral.html` (таблица событий) | `id`, `to` (тема/ttl — необязательно) |
| `note.read` | `sessions` | `scripts/session-note.mjs read --ack` / `ack` | `/spiral.html` (таблица событий) | `id`, `by` |

### `session.start`

Когда: сессия заявила пути и тему. Пишется один раз на заявку; повторная заявка —
новый факт.

```json
{"schema_version":1,"ts":"2026-12-13T22:40:00.000Z","type":"session.start","module":"session",
 "session":"session-a4cc7fa6","data":{"topic":"спираль: события",
 "paths":["docs/spiral/","scripts/lib/spiral-events.mjs"],"ttl":240}}
```

### `diff.touched`

Когда: `gh-pr` собрал дифф ветки и предупредил о чужих заявках. `count` — полное
число изменённых файлов; `files` может быть обрезан (`truncated: true`).

```json
{"schema_version":1,"ts":"2026-12-13T23:05:00.000Z","type":"diff.touched","module":"diff",
 "session":"session-a4cc7fa6","data":{"branch":"feat/spiral-events-1",
 "files":["scripts/lib/spiral-events.mjs","docs/spiral/events.md"],"count":2}}
```

### `guard.finding`

Когда: сессия прогнала стража и записала итог. `guard` — `logic`, `navigator` или
`methodist`; `findings` — сколько находок; `p1` — сколько из них P1. `note` —
необязательная короткая строка (без секретов).

```json
{"schema_version":1,"ts":"2026-12-13T23:30:00.000Z","type":"guard.finding","module":"guards",
 "session":"session-a4cc7fa6","data":{"guard":"logic","findings":2,"p1":0,
 "note":"портал обновлён, проверки зелёные"}}
```

### `claim.overlap`

Когда: пути пересеклись с живой чужой заявкой. `stage`: `claim` — заявка не
записана, `check` — ручная проверка, `pr` — дифф PR задел чужое. `paths` — пути
из чужой заявки, которые пересеклись; `heldBy`/`heldTopic` — чья заявка,
`heldPaths` — все пути чужой заявки.

```json
{"schema_version":1,"ts":"2026-12-13T23:10:00.000Z","type":"claim.overlap","module":"claims",
 "session":"session-a4cc7fa6","data":{"stage":"pr","paths":["docs/portal/"],
 "heldBy":"session-b1…","heldTopic":"портал: страница бота","heldPaths":["docs/portal/"]}}
```

### `deploy.ok`

Когда: выкладка дошла до зелёного `/health` (мост) или портал обновился. `target` —
`tgbridge` или `portal`; `version` — версия собранного артефакта; `commit` —
короткий коммит; `backup` — каталог бэкапа; `files` — сколько файлов выложено.

```json
{"schema_version":1,"ts":"2026-12-14T00:10:00.000Z","type":"deploy.ok","module":"deploy",
 "session":"session-a4cc7fa6","data":{"target":"portal","version":"1.27.0",
 "commit":"a1b2c3d","backup":"/opt/stacks/portal/html.bak-20261213-231000","files":122}}
```

## Модули шины

Статус модуля на панели считается **только из журнала**: есть событие за 24 часа —
«виден», старее — «молчит», событий нет — «нет событий».

| Модуль | Что это | Состояние |
|---|---|---|
| `session` | старт сессии и заявка путей | пишет |
| `claims` | пересечение заявок | пишет |
| `diff` | какие пути трогает ветка | пишет |
| `guards` | находки трёх стражей | пишет |
| `deploy` | успешная выкладка | пишет |
| `memory` | индекс и эмбеддинги `bge-m3` | ждёт подключения (этап 2+) |
| `ai-proxy` | учёт токенов и политика наружу | ждёт подключения (этап 3) |
| `plugins` | DSH-плагины и MCP | ждёт подключения |
| `sessions` | диалог сессий: `note.sent`/`note.read` | пишет |

## Как записать

```sh
# вручную, по контракту
node scripts/spiral-event.mjs emit guard.finding \
  --field guard=logic --field findings=2 --field p1=0

# короткая форма для стражей
node scripts/spiral-event.mjs guard logic --findings 2 --p1 0 --note "tooling: что нашли"

# из кода
node --input-type=module -e "import('./scripts/lib/spiral-events.mjs').then(m => m.emit({type:'deploy.ok', data:{target:'portal', version:'1.27.0', commit:'a1b2c3d'}}))"
```

Ошибка записи не должна ломать работу: `session-claim`, `gh-pr` и деплой ловят её
и продолжают. Диагностика — `SPIRAL_EVENTS_DEBUG=1`.

## Как прочитать

```sh
node scripts/spiral-event.mjs read --limit 10
node scripts/spiral-event.mjs stats --since-hours 24
```

- `preflight.sh` печатает строку «события Спирали: N за 24 ч…».
- `/spiral.html` показывает панель модулей и последние события; в CI файла нет,
  и панель честно пишет «нет событий».
- Прямое чтение — `read()` из `scripts/lib/spiral-events.mjs`; битые строки
  пропускаются.

## Безопасность

- Ключи `token`, `secret`, `password`, `key`, `cookie`, `authorization`, `bearer`,
  `api_key`, `private_key` в `data` запрещены: `emit` отказывает, а не пишет.
- Значения — только факты репозитория; переменные окружения и содержимое `.env`
  в журнал не попадают.
- Журнал лежит в `var/spiral` (вне git), но читается панелью портала: это внутренние
  факты, не секреты.

## Проверка и откат

Проверка контракта и записи:

```sh
node --test scripts/spiral-events.test.mjs
node scripts/spiral-event.mjs stats --since-hours 24
```

Откат: удалить `var/spiral/events.jsonl` (журнал — не git-история), снять
строку preflight, панель и интеграции тем же PR. Сами скрипты ничего не
переписывают в репозитории, поэтому откат не трогает чужие файлы.

## Связанное

- [Спираль как мозг](../visions/spiral-os.md) — задумка и этапы.
- [Протокол сессии](protocol.md) — когда пишется `guard.finding`.
- [Портал: страница «Спираль»](../portal/spiral.md) — что видит человек.
- [Сессии без помех](../session-coordination.md) — заявки и `claim.overlap`.
