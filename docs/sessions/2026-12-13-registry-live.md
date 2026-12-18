---
topic: Реестр тем: снимок по таймеру и метки
branch: feat/registry-live-1
date: 2026-12-13
worktree: .worktrees/registry-live-1
guards: pending
status: влито
---
# Сессия 2026-12-13 — реестр обновляется сам
## Цель
Витрины получают снимок реестра раз в 5 минут без запросов в Telegram и без секретов на хосте.
**Контракт:** `infra/registry/` — timer/service/run/install/uninstall; прогон через `docker exec dsh`; атомарная запись `inbox/registry/registry.json`; при ошибке старый снимок сохраняется; метки темы и группировка по папкам в текстовом выводе.
## Приёмка
приёмка: 3 вопроса, до — реестр только по кнопке; после — прогон таймера и файл-снимок.
## План
- [x] таймер и установщик (образец — `infra/plane/engine/`)
- [x] атомарность и замок
- [x] метки темы в строке, группировка по папкам
- [ ] живой `/topics.json` на мосте — следующая сессия
- [ ] витрины (бот, портал, PWA) — после эндпоинта
## Сделано
- `infra/registry/registry-run.sh` — прогон из контейнера, `tmp+mv`, `flock`.
- `infra/registry/registry.service` / `.timer`, `install.sh`, `uninstall.sh`, `README.md`.
- `scripts/topics-registry.mjs` — метки `[...]` в строке, вывод по папкам.
## Проверки
`node --test scripts/topics-registry.test.mjs` — **13 pass, 0 fail**; `links-check` чисто; живой прогон на состоянии моста — 112 строк с потоками `#номер`.
## Сомнения
Установка таймера — root на хосте: файлы готовы, установку делает владелец. Снимок и живой эндпоинт будут расходиться на 5 минут — это осознанно.
## Публикация
нет
## Дифф
`infra/registry/**` (новый), `scripts/topics-registry.mjs`, `docs/topics-registry.md`.
Простыми словами: реестр теперь обновляет себя сам раз в пять минут и не трогает ни мост, ни Telegram.
