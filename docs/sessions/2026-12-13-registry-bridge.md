---
topic: Реестр тем: живой источник с моста
branch: feat/registry-bridge-1
date: 2026-12-13
worktree: .worktrees/registry-bridge-1
guards: pending
status: влито
---
# Сессия 2026-12-13 — реестр берёт темы живьём
## Цель
`--bridge http://tgbridge:8098` даёт текущие темы; файл остаётся запасным путём.
**Контракт:** эндпоинт важнее копии; при отказе эндпоинта — файл; `topicsFromEndpoint` сводит ответ к той же карте, что `topicsFromBridge`; живая привязка важнее stale.
## Приёмка
приёмка: 3 вопроса, до — копия файла отставала; после — тестами и живым прогоном на проде.
## План
- [x] `--bridge` и запасной путь на файл
- [x] тесты на преобразование ответа и приоритет привязок
- [ ] витрины: бот, портал, PWA
## Сделано
- `scripts/topics-registry.mjs` — `--bridge`, `topicsFromEndpoint`, приоритет источников.
- `scripts/topics-registry.test.mjs` — 16 тестов (было 13).
- `docs/topics-registry.md` — порядок источников.
## Проверки
`node --test scripts/topics-registry.test.mjs` — **16 pass, 0 fail**. Живой прогон: `мост: живьём, тем 122`, строк 112.
## Сомнения
General-тема приходит с пустым `topicName` — реестр подставит тему из имени сессии; заполнение имени — долг моста.
## Публикация
нет
## Дифф
`scripts/topics-registry.mjs`, `scripts/topics-registry.test.mjs`, `docs/topics-registry.md`.
Простыми словами: реестр больше не читает вчерашнюю копию — он спрашивает мост и получает темы, которые живут сейчас.
