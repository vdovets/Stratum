# Плагин стражей @stratum/spiral-guards (16.12.2026)

- Отдельный пакет `infra/dsh-spiral-guards` 0.1.0: хост-маршрут
  `GET /api/stratum-spiral-guards/facts` запускает `scripts/guard-facts.mjs --json`
  и отдаёт факты (карточка, портал, ссылки, заявки, дифф, «Простыми словами»).
- 0 инструментов в схеме → 0 токенов модели; только локальный скрипт.
- Валидация `card` (`docs/sessions/*.md`) и `session`; тесты 2/2.
- Не включён в профиль: ждёт синхронизации `/workspace` и рестарта DSH; откат —
  `plugin_manager remove_bundle @stratum/spiral-guards`.
- Портал 1.42.1: страница плагинов, каталог, CHANGELOG; PL-33 в реестре/матрице.
