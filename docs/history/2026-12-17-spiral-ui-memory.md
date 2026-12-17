# 2026-12-17 — Spiral UI: здоровье таблиц и телеметрия памяти

## Что

- Вкладка «Память» Spiral UI 0.7.0: блок «Требует внимания» с командами догона и копированием; на всех четырёх типах — здоровье индексных таблиц, телеметрия сборки, список файлов к пересборке и спарклайн истории.
- Смысловой индекс: JSON/схема/замок/partial, прогресс и ETA оценки по partial, до 12 отставших файлов. Лёгкая память: `PRAGMA quick_check`, страницы/свободные страницы, сироты и дубли FTS5, версия схемы, рекомендация VACUUM. Карта: все расхождения. Recall: эфемерность `/tmp` и команда сборки.
- История: `scripts/memory-health.mjs --record` пишет только счётчики в `var/state/memory-health.json` (30 замеров); ночной `infra/memory-search/refresh.sh` догоняет лёгкий FTS5 и вызывает запись из контейнера dsh.
- Видимый бренд переименован в Spiral UI (заголовок, пункт панели, футер, README/CHANGELOG/DETAIL); пакет `@stratum/spiral-home` и маршрут `/api/stratum-spiral-home/state` сохранены для совместимости профиля.
- Версия `@stratum/spiral-home` 0.7.0; профиль — `link:/workspace/infra/spiral-home`.

## Где видно

- Spiral UI → «Память»: блок «Требует внимания», четыре вкладки, поля «Здоровье индексных таблиц», «Телеметрия сборки», «Файлы к пересборке», спарклайн «История».
- Снимок: `GET /api/stratum-spiral-home/state`, поле `memory` (read-only, кэш 30 с).
- История: `var/state/memory-health.json`; проверка `node scripts/memory-health.mjs --check`.

## Как проверить

```bash
node --test infra/spiral-home/test/*.test.mjs scripts/memory-health.test.mjs
node scripts/memory-health.mjs --record
node scripts/memory-health.mjs --check
node scripts/memory.mjs --stats
```

Для живой страницы нужен `git pull --ff-only` в `/workspace` и рестарт DSH в тихое окно (`node scripts/dsh-restart-guard.mjs --apply`); страж fail-closed. Откат: revert PR 0.7.0 и рестарт DSH; история — удалить `var/state/memory-health.json` (вне git, только счётчики).
