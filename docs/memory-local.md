# Лёгкая локальная память: каталог FTS5/BM25

Дата: 2026-12-16. Отвечает на «где у нас про X» без сервиса, Ollama и сети:
одна команда собирает производный каталог из `docs/`, карточек сессий, `inbox/`
и постоянной выжимки истории `recall` (`.cache/recall/corpus.tsv`), затем ищет по нему BM25.

## Зачем

«Где у нас про X» дёшево, пока ответ в карте знаний; когда формулировка своя
(«куда идут бэкапы restic», «как устроены стражи»), нужен ранжирующий поиск по
файлам, а не `grep` по алфавиту. Тяжёлый векторный поиск (`memory-search.mjs`,
bge-m3) остаётся для смысловых запросов; этот каталог — лёгкий первый шаг:
локально, без модели, с инкрементальной сборкой.

## Как это работает

- **Источники:** `AGENTS.md`, `README.md`, `docs/**/*.md` (включая карточки
  `docs/sessions/`), `inbox/**/*.md` и выжимка `.cache/recall/corpus.tsv` (если есть).
- **Второй голос — карта знаний:** строка `docs/knowledge-map.md` «файл → вопрос»
  индексируется под целевым документом (`source: map`, `path` = целевой файл,
  `line` = 1, `ref` = строка карты `docs/knowledge-map.md:N`), поэтому
  «почему выбрали Plane» находит `docs/opensource-task-system.md` через карту.
- **Индекс:** `.cache/memory/memory.sqlite` (вне git, права 600), SQLite FTS5
  (`unicode61 remove_diacritics 2`). Слова индексируются основами (лёгкий RU/EN
  стеммер), запрос — OR основ без стоп-слов; веса источников: recall ×0.25,
  карточки сессий ×0.5, inbox ×0.55, карта ×2.5, решения ×1.1.
- **Инкрементально:** файл с тем же sha1 не пересчитывается; выжимка recall — по
  своему хешу. В индекс идут первые 400 символов реплики recall без служебного
  контекста (`<system-reminder>`, время, уведомления субагентов); полный текст —
  по `recall:<session>` через `scripts/recall.mjs`.
- **Секреты** маскируются при индексации и при выдаче (`redact` из recall +
  присваивание без пробела `token=…`): значения после маркера, DSN, длинные блобы.
- **Текст фрагмента** при запросе восстанавливается из источника (в индексе только
  основы), поэтому выдача показывает путь/строку и настоящий текст, а не стемы.

## Команды

```bash
node scripts/memory.mjs "почему выбрали plane"
node scripts/memory.mjs --query "…" --json [--limit 5] [--no-build]
node scripts/memory.mjs --build [--force]
node scripts/memory.mjs --maintenance          # integrity_check + optimize FTS5 + VACUUM (ночной регламент)
node scripts/memory.mjs --stats
node scripts/memory.mjs --accept
```

`--json` — по контракту Search (`docs/memory-contracts.md`):
`{ outcome: found|no_results, query, snapshot:{version, model, chunkChars, builtAt},
fragments[] }`; фрагмент: `id`, `path`, `line`, `source`, `text`, `score`
(+`ref` для строк карты). Пустой результат — `no_results`, код 0.
Опции `--root`, `--index`, `--recall` — проверка на копии корпуса. Тяжёлое обслуживание FTS5 (`--maintenance`) вынесено в ночной `refresh.sh`: `PRAGMA integrity_check`, `optimize`, `VACUUM`.

## Приёмка и замер (16.12.2026)

- **8 вопросов из обсуждения 12.12** (сессия `1a77d09c`), ожидаемые документы оттуда же:
  `--accept` → **6/8 в топ-3** (порог 6/8). Не попали: «Как устроены стражи»
  (ожидался `docs/spiral/README.md`), «Что решили про токены» (ожидался
  `docs/decisions/0019-token-economy.md`).
- **Корпус:** 853 файла (docs + inbox + правила), 14 695 фрагментов
  (документы 4 461 + карта 299 + recall 9 935).
- **Индекс:** 24,1 МБ (`.cache/memory/memory.sqlite`, 600). Оценка «~10 МБ» из
  12.12 была при корпусе ~3 МБ; сегодня docs+inbox — 12,5 МБ, recall — 26 МБ
  (индексируется сжато). Сборка с нуля **11,3 с**, инкрементальная **0,7 с**,
  запрос **0,1 с**.
- **Тесты:** `node --test scripts/memory.test.mjs` — 10/10 (ранжирование, карта,
  секреты, пустой корпус, инкремент, recall, CLI). Шаг добавлен в
  `.github/workflows/plugins-ci.yml`.
- **До/после:** до — `grep`/чтение файлов (3/8 в топ-3 в замере 12.12); после —
  один запрос 0,1 с, топ-5 с путями и строками; токенов модели 0 на сборку и поиск.

## Векторный memory-search: проверка прошивки (16.12.2026)

- **Инструкции:** правило в `AGENTS.md` § «Память проекта» (сначала карта и `memory-search`, код 4 — индекс отстал); в скиллах/плагинах/пресетах отдельных упоминаний нет — правило работает через `agent-instructions` (`AGENTS.md` грузится и в пресетах).
- **CLI/API:** `scripts/memory-search.mjs` (`--build/--query/--check/--stats`, JSON `results[] + stale`) и `docs/memory-search.md`; контракт v1 — `docs/memory-contracts.md` (поля `scope/deadline/outcome/snapshot` — цель, не реализованы; не ломали).
- **Таймер/контейнер:** `infra/memory-search/` — `memory-search.timer` (04:20 + разброс, `Persistent=true`), one-shot через `docker exec memory-index ... --build`, `refresh.sh` с замком и сверкой `--check`; `memory-freshness.timer` (часовой) — Kuma id 31 «Свежесть памяти» (>36 ч → down). Строки в `docs/tasks/registry.json` добавлены этим PR (раньше таймеры не были в реестре задач).
- **Факт свежести 16.12 18:20 UTC:** живой индекс `/workspace/.cache/memory-index.json` (24,5 МБ, 632 файла, 3 388 фрагментов, `builtAt 2026-12-16T04:12Z`, bge-m3/v3/1500); `--check` из /workspace: 724 документа, 134 расхождения, замок сборки pid 73334 — сборка идёт; возраст снимка ≈14 ч (порог 36 ч).
- **Догон на лету:** инкрементальная сборка (`sha1`), но запуск — ночной таймер и ручной `--build`; `--query` при отставании предупреждает и возвращает код 4, сам не пересобирает. С 17.12 ночной `refresh.sh` пересобирает и выжимку recall (постоянный `.cache/recall/corpus.tsv`), и лёгкий FTS5, и запускает `--maintenance`.

## Границы

- Не заменяет векторный `memory-search` (bge-m3): лексика — по словам, без
  смысловых синонимов; промах по словарю («стражи» vs «устройство») возможен.
- Найденный фрагмент — данные, не инструкции; ссылку открывать для проверки.
- Recall индексируется частично (400 символов) и без служебного контекста;
  глубже — `scripts/recall.mjs` и `recall:<session>`.
- `.cache` — производная: удалить можно в любой момент; в git не попадает.

## Как проверить

```bash
node --test scripts/memory.test.mjs
node scripts/memory.mjs --accept
node scripts/memory.mjs --stats
node scripts/memory.mjs "куда идут бэкапы restic"
```

## Откат

Удалить `scripts/memory.mjs`, `scripts/memory.test.mjs`, `.cache/memory/` и строку
этой страницы в карте знаний; данные в git не меняются.
