---
topic: Spiral UI — здоровье таблиц и телеметрия памяти, чистка долгов
branch: feat/spiral-ui-memory-1217
worktree: .worktrees/spiral-ui-memory-1217
pr: 977
status: ждёт ревью
date: 2026-12-17
guards: логик 5, навигатор 5, методист 3
приёмка: 0 вопросов — рутина по прямой просьбе владельца («делаем»)
долгов заведено: 2 / в очередь: 0
---
# Сессия 2026-12-17 — Spiral UI: память
## Цель и контракт
Цель: по прямой просьбе владельца вывести здоровье индексных таблиц, телеметрию сборки, «Требует внимания», файлы к пересборке и спарклайны истории на всех четырёх типах памяти; переименовать видимый бренд в Spiral UI; закрыть долги прошлой сессии. Контракт: снимок только чтение, без текста документов и разговоров; команды догона показывает UI, запуск — владелец/скрипт.
## План
1. Ветка/дерево, заявка, сервер и клиент Spiral UI — done
2. Догнать индексы, карту и recall; проверить живой снимок и UI — в работе
3. Долги, тесты, ревью, PR с авто-мержем и рестарт — в работе
4. Итог сессии: ИИ/математика — в работе (детерминированные проверки/догон без ИИ)
5. Портал: страницы памяти/плагинов и снимки — в работе (docs/portal обновлены, выкладка после мержа)
## Сделано
- `infra/spiral-home/memory.mjs`: для каждого слоя `tables`, `telemetry`, `staleFiles`, `trend` (map/recall тоже); у проверок команды догона и `health.attention`; FTS5 — `quick_check`, страницы/свободные страницы, сироты/дубли, версия схемы, VACUUM-рекомендация; вектор — JSON/схема/замок/partial, прогресс и ETA оценки; карта — все расхождения; recall — эфемерность `/tmp`.
- `infra/spiral-home/client.js`: блок «Требует внимания» с копированием команд, «Здоровье индексных таблиц», «Телеметрия сборки», «Файлы к пересборке», спарклайн истории, заголовок/футер/пункт «Spiral UI».
- `scripts/memory-health.mjs` + тест: история `var/state/memory-health.json` (30 замеров, только счётчики); `infra/memory-search/refresh.sh` догоняет лёгкий FTS5 и пишет историю из контейнера dsh.
- Версия `@stratum/spiral-home` 0.7.0; README/CHANGELOG/DETAIL/presets/gateway переименованы в Spiral UI.
- Доки: `docs/memory-quality.md`, `docs/portal/{memory,plugins}.md`, `docs/dsh-plugins.md`, `docs/recon/{registry,matrix}.md`, карточка прошлой сессии — статус «влито (PR #946, squash dad5f4df)»; видимый бренд Spiral UI вычищен из docs/portal, сайта, scripts и журналов (33+ файлов).
## Проверки
- `node --test infra/spiral-home/test/*.test.mjs` — 35/35; `scripts/memory-health.test.mjs` — 3/3; `memory-search.test` + `memory-quality.test` + `service.test` — 71/71 вместе.
- `memory-health --record` до догона: 43% (warn), история из 1 замера; после догона — см. финальный замер.
- `links-check` — чисто; `check-secrets.sh` — чисто; `entity-registry-check` — 0; `inventory --check` — актуален; `portal-sync` — обновлены; `code-review-loop --check` — чисто; `ui-review` — P1 нет (P3: вкладки без aria-controls, цель кнопки <44px).
## Открыто
- Оперативно: догнать `memory-search`, `knowledge-map`, `recall` и лёгкий FTS5 после мержа; записать финальный замер истории.
- Живой профиль: 0.7.0 подхватится после `git pull` и рестарта DSH (guard fail-closed); до этого UI показывает 0.6.0.
- Тяжёлый `PRAGMA integrity_check` и `VACUUM/optimize` — вне снимка (P3, ledger); recall всё ещё в `/tmp` (P2, ledger); заявка расширена на все пути диффа.
## Сомнения
- История пишется при `memory-health --record` (ночной refresh.sh + ручной запуск); пакет и маршрут остаются `@stratum/spiral-home` / `/api/stratum-spiral-home/state`, переименован видимый бренд.
## Публикация
нет
## Дифф
- `infra/spiral-home/{memory.mjs,client.js,index.js,package.json,README.md,CHANGELOG.md,test/}`, `scripts/{memory-health.mjs,memory-health.test.mjs}`, `infra/memory-search/{refresh.sh,service.test.mjs}`, доки памяти/портала/реестра, карточки, история.
Простыми словами: в «Памяти» появились таблицы, телеметрия, команды лечения и история на всех четырёх вкладках, а бренд — Spiral UI.