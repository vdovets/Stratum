# E3.1 — спайк перехвата LLM-вызовов в DSH (24.12.2026)

## Вопрос (гейт E3.1)
DSH позволяет перехватывать/подменять вызовы LLM без форка — да/нет?

## Ответ: ДА (по установленному ядру `@deepseek-ai/dsh@0.2.2-rc.5`)
Проверял по типам установленного ядра: `/usr/local/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-llm/lib/types/index.d.ts`.

1. **Waterfall-хук на каждый стриминговый вызов** — событие `'llm/stream'` с режимом `waterfall`:
   - строка 2: «LLM service: adapter registry with a waterfall-interceptable streaming call»;
   - строки 44–46: `'llm/stream'(this: LlmRuntime, options: GenerateOptions, next: () => AsyncIterable<StreamChunk>): AsyncIterable<StreamChunk>;` (`@mode waterfall`);
   - строка 442: «the chunk stream, possibly wrapped by `llm/stream` listeners».
   Значит, плагин может: изменить `options` до `next()` (модель/провайдер/параметры/сообщения), обернуть поток, подменить/урезать чанки или не вызывать `next()` вовсе (отказ/кэш-ответ), не форкая ядро.
2. **Собственный адаптер провайдера** — `LlmRuntime.registerAdapter(providers: string[], adapter: LlmAdapter)` (строка 273) и `listProviders`; адаптер — это класс с `stream(options): AsyncIterable<StreamChunk>` (строки 126/207). Полная подмена транспорта/провайдера без форка.
3. **События агента до вызова** — `agent/pre-step`, `agent/request`, `agent/assistant-stream` (в `@deepseek-ai/dsh-agent`): подходят для политики/учёта до и после вызова.

## Что это значит для E3.2 (политика, кэш, токены на модуль, отчёт)
- Политика отказа: слушатель `llm/stream` проверяет `options` и либо не вызывает `next()` (синтетический отказ/ошибка в формате `StreamChunk`), либо бросает ошибку — доработать на реальном типе `StreamChunk` при реализации.
- Кэш: ключ — хэш нормализованного `options` (модель/сообщения/параметры); отдача сохранённых чанков без `next()`; для tool-call-ответов кэш включать только по явной политике.
- Токены на модуль: сумма `usage` из чанков `llm/stream` (или `agent/assistant-stream`) с группировкой по рабочему пространству/плагину (атрибуция в `dsh-llm/attribution`).
- Отчёт экономии: считать сэкономленные/закэшированные токены и отказы; вывести баннер/вкладку на портале и строку в ledger отчёта.

## Ограничения и риски
- Это ядро 0.2.2-rc.5; при переезде на 0.3.x проверить, что `llm/stream` и `registerAdapter` сохранились (см. `docs/dsh-next/code-map.md`).
- Waterfall-порядок и нормализация ошибок: тест должен доказать, что отказ не ломает цикл агента и не пропускает вызов к провайдеру.
- Плагин — только после аудита и отдельного «да» на установку/рестарт (прод не трогался).

## Вывод
Гейт E3.1 — **да**; E3.2 разблокирован (policy → cache → per-module tokens → savings report). Артефакт спайка: этот файл + ссылки на типы ядра.
