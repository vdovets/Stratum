# analytics-refresh: исправлен код 126 — 2026-12-26

- Регламент `analytics-refresh` 26.12 09:02 упал с кодом 126: `scripts/analytics-refresh-run.sh:34` содержал строку `// inventory_after_card...` — bash пытался выполнить `//` как каталог (`//: Is a directory`). Заменено на комментарий `#`.
- Проверка: `bash -n scripts/analytics-refresh-run.sh` — синтаксис ок; следующий запуск таймера `analytics-refresh.timer` — 27.12 09:09 CET. Долг ledger 768 закрыт; карточка сессии 34/43, открытых 9.
