# Язык ядра (P2)

Контракт: вычислительные/серверные модули Stratum не читают язык интерфейса и не импортируют `i18n.mjs`. Подписи переводятся в UI-слое (`infra/spiral-home/i18n.mjs`, `client.js`, `locale/*.json`), ядро возвращает данные и коды; русские/английские тексты в данных — контент, а не зависимость от локали.

## Ядро под стражем
`infra/spiral-home/{e620,memory,reglament,dispatcher,checks,noai,scheme,audit,mcp-servers,selfdev,updates}.mjs`, `infra/spiral-finance/{core,extras}.mjs`.

Запрещено в ядре: импорт `i18n.mjs`, `localePayload`, `ctx.locale`, свойство `.locale`, путь `locale/`. Разрешено: UI-слой (`index.js` — маршрут `/i18n`, `i18n.mjs`, `client.js`, `locale/*.json`).

## Команды
```bash
node scripts/core-language-guard.mjs --check          # exit 1 при нарушении
node scripts/core-language-guard.mjs --json           # машинный отчёт
node --test scripts/core-language-guard.test.mjs      # 3 теста
```
Отчёт: `ядро языка: файлов 13, нарушений 0, отсутствует 0`.

## Аудит 22.12.2026
Прогон по main: нарушений 0, все 13 файлов на месте. Ранее известное замечание — русские подписи в `spiral-finance/core.mjs`/`extras.mjs` — это данные/тексты ответа, не импорт i18n; вынос в ключи не требуется для независимости расчётов.

## Откат и стоимость
Страж только читает файлы (0 ИИ, 0 сети); откат — удалить скрипт/тест/док. CI-прогон быстрый; при добавлении ядра — дописать путь в `CORE_FILES` и тест не требуется.

## Остаётся
P2 долг «аудит/страж языка ядра» закрывается этим стражем; полный P3 (переводы с пометкой, FTS5/BM25, UI) остаётся в `docs/content-language.md`.
