# @stratum/spiral-guards 0.1.0

Отдельный плагин-обёртка для стражей на математике: хост-маршрут
`GET /api/stratum-spiral-guards/facts` запускает детерминированный
`scripts/guard-facts.mjs --json` (карточка, портал, ссылки, заявки, дифф,
«Простыми словами») и отдаёт факты; модель не нужна.

- Ноль инструментов в схеме — **0 модельных вызовов на запрос** и 0 токенов схемы; установка через `plugin_manager` сама является модельным ходом.
- Параметры: `?card=docs/sessions/<файл>.md` (белый список пути) и
  `?session=<id>`; сеть и запись файлов не используются.
- Зависимость: в корне проекта есть `scripts/guard-facts.mjs` (или положить его
  рядом при переносе). Сам расчёт — в скрипте, плагин только транспорт.
- Тесты: `node --test test/*.test.mjs`.

Включение — `plugin_manager install_bundle /workspace/infra/dsh-spiral-guards`
после синхронизации `/workspace`; откат — `plugin_manager remove_bundle
@stratum/spiral-guards`.
