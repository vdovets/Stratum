# Deferred loading v0.2: tool_search для DeepSeek Flash (16.12.2026)

## Что изменено
- `infra/dsh-deferred-tools` 0.2.0: для `deepseek-official`/`deepseek-flash` в схеме остаются 13 горячих инструментов и `tool_search`; остальные скрыты до поиска.
- `tool_search(query, limit?)` ищет по имени/описанию, запоминает найденные имена в agent scope; на следующем шаге они попадают в схему и agent loop шлёт `tool-addition` (Flash addition-only).
- Другие провайдеры/модели получают полный набор без изменений; откат — dispose/снять строку плагина.
- Тесты 6/6 (`node --test infra/dsh-deferred-tools/test/*.test.mjs`).

## Проверка/откат
- Ожидаемый результат после установки: первая схема Flash-сессии ≈ hot+tools_search (вместо 12–13k); `tool_search` находит, например, `schedule_list`, и следующий `request/header` содержит его.
- Установка: после бэкапа `profiles/web/package.json`, `cordis.patch.yml`, `pnpm-lock.yaml`; копия пакетов в стабильный каталог; рестарт DSH; проверка новой сессии Flash через API/`token-report --schema`; при ошибке — вернуть бэкап и рестарт.
- В профиль пока не включён: ждёт синхронизации `/workspace`/бэкапа и рестарта (долг в ledger).
