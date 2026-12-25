# Язык контента (P3): метаданные без перевода

Дата: 2026-12-22. Статус: первый слой — детекция и метаданные; перевод и смена языка памяти не выполняются.

## Контракт

- **Язык контента** — свойство текста (ru / en / zh / mixed / und), а не настройка интерфейса. Он не меняет ядро, API и математику.
- **Не переводим молча**: ни заметки, ни память, ни план, ни названия сессий, ни история не переводятся автоматически и не переписываются. Детектор только читает текст и пишет метаданные.
- **Хранение**: sidecar `.cache/content-lang.json` (version 1, вне git): `files[path] = {lang, confidence, sha1, bytes}`; запись атомарная (`*.tmp` → `rename`). Если sidecar отсутствует/битый — пустая карта, поиск работает без языка.
- **Детекция**: детерминированная эвристика по письменностям (кириллица/латиница/CJK), без модели и без сети; `und` — нет букв, `mixed` — ни одна письменность < 50% (кроме CJK ≥ 30% для `zh`). Это классификация, а не лингвистическая экспертиза.
- **Поиск**: `memory-search --query ... --lang ru|en|zh|mixed|und` фильтрует фрагменты по определённому языку; результат (JSON и текст) содержит `lang`. Семантический поиск bge-m3 остаётся мультиязычным; фильтр — уточнение, а не отдельный индекс. Русский стеммер BM25 по-прежнему влияет только на лексическую часть.
- **Границы**: мультиязычный контент — про хранение и поиск; UI-словари (`locale/*.json`) и «ядро без языка» — отдельный контракт ([memory-contracts](memory-contracts.md), [memory-search](memory-search.md)). Переводы с пометкой — следующий шаг, требуют отдельного решения (кто переводит, где хранится, как помечается).

## Команды

```bash
node scripts/content-lang.mjs --scan                    # пересканировать docs, AGENTS.md, infra → .cache/content-lang.json
node scripts/content-lang.mjs --scan --root . --out .cache/content-lang.json --dirs docs,projects/ioainet_io/docs
node scripts/content-lang.mjs --check                   # сверка sidecar с текущим текстом (код 1 при дрейфе)
node scripts/content-lang.mjs --detect "текст"          # {"lang":"ru","confidence":...,"counts":...}
node scripts/memory-search.mjs --query "…" --lang ru    # фильтр по языку фрагментов
node --test scripts/content-lang.test.mjs scripts/memory-search.test.mjs
```

## Пример

```json
{ "version": 1, "scannedAt": "2026-12-22T…Z", "files": { "docs/…md": { "lang": "ru", "confidence": 0.98, "sha1": "…", "bytes": 1234 } } }
```

## Откат и стоимость

- Откат: удалить sidecar/скрипт и фильтр `--lang`; контент и индекс не менялись. Стоимость сканирования — чтение markdown-файлов, 0 токенов модели.
- Что осталось: переводы с пометкой, передача языка в заголовках/фронтматтере (сейчас sidecar), мультиязычные анализаторы для FTS5/BM25 (сейчас русский стеммер + bge-m3), учёт языка в UI.
Простыми словами: мы запоминаем, на каком языке написан каждый документ, и умеем искать только по нужному языку; ничего автоматически не переводим и не переписываем.
Без ИИ: детекция по буквам, сканирование, sidecar, фильтр поиска и тесты — скриптами (0 токенов модели).


## Язык из frontmatter (22.12.2026)
- Если markdown-файл начинается с YAML frontmatter и содержит `lang: ru|en|zh|mixed|und`, сканер берёт этот язык (confidence 1, source=frontmatter, declared=язык) и не перетирает его детекцией.
- Неизвестный/отсутствующий `lang` -> прежняя детекция по письменности (source=detected); переводов по-прежнему нет.
- Функция `frontmatterLanguage(text)` в `scripts/lib/content-lang.mjs`; тесты content-lang 29/29 (вместе с memory-search).
- Остаётся: переводы с пометкой, мультиязычные анализаторы FTS5/BM25, UI.


## Переводы с пометкой (22.12.2026)
- Реестр `.cache/content-translations.json` (version 1, items) хранит пары `source -> translation`, язык перевода, sha1 исходника и перевода, время пометки; сам текст не переводится и не перезаписывается.
- Пометка: `node scripts/content-lang.mjs --mark-translation docs/ru.md --translation docs/en.md --lang en`; проверка: `node scripts/content-lang.mjs --check-translations` (exit 1, если файл пропал или исходник/перевод изменились после пометки; stale reasons: source/translation/lang).
- Функции `readTranslationMap`, `writeTranslationMap`, `makeTranslationEntry`, `checkTranslations` в `scripts/lib/content-lang.mjs`; тесты content-lang+memory-search — 30/30.
- Остаётся в P3: мультиязычные анализаторы FTS5/BM25 и UI отображения языка.


## Экран переводов и сегментация (23.12.2026)
- Spiral Home 0.18.0 (live в составе 0.19.0): в снимке «Памяти» тип content-lang содержит `translations` — source, translation, lang, статус ok/stale/missing, причина, markedAt (только пути/метаданные, не тексты); UI показывает таблицу «Переводы».
- BM25 `tokenize` для Han: словарная сегментация `segmentHan` по встроенному `CJK_DICTIONARY`, фолбэк — биграммы.
