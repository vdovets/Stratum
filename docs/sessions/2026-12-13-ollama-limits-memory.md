---
topic: Лимиты Ollama и автоматическая догонка индекса памяти
branch: feat/ollama-limits-memory-timer
worktree: .worktrees/feat-ollama-limits-memory-timer
pr: "#572 — влит 7067e61"
status: влито
date: 2026-12-13
guards: логик 5, навигатор 5, методист 5
---
# Сессия 2026-12-13 — Ollama перестаёт брать все ядра, индекс догоняет сам
## Цель
Контракт: у контейнера `ollama` лимит ядер и запрещённый своп, а индекс памяти обновляется ночью таймером, который ставится одной строкой и не стоит токенов агента.
## Чем читать «кто жжёт»
Сборка индекса заняла все 6 vCPU (load 7,6–8,2, хост 99 % busy, `ollama` 92 % CPU, MEM-бар 44 % с page cache при лимите 3 ГБ, в `dsh` 0,08 ядра). Dozzle показывает **где** считается, `ps` — **кто заказал**. Подкачка не лечит CPU: PSI memory 0, оборот свопа 0, PSI cpu 19 %.
## Сделано
- `infra/ollama/`: `docker-compose.yml` (источник правды стека, том `ollama-models`, порт на мосту, `cpus: 4`, `mem_limit`=`memswap_limit`=3 ГБ, `OLLAMA_NUM_PARALLEL=1`, `MAX_LOADED_MODELS=1`, `KEEP_ALIVE=10m`), `apply-limits.sh` (те же лимиты через `docker update`), README.
- `infra/memory-search/`: `.service`, `.timer` (04:20 + разброс, `Persistent=true`), `refresh.sh` (lock, `docker exec dsh … --build`, лог `/var/log/memory-search-refresh.log`), README.
- `scripts/install-memory-search-timer.sh` — план → `--apply`; `docs/recon/`: ST-21 `ollama`, TM-08 `memory-search.timer` (TM-07 занят PR #552); `docs/history/2026-12-13-ollama-limits.md` — что выкачено, грабли, откат и «да» владельца.
## Проверки
- после мержа: таймер `memory-search.timer` установлен на хосте (`enabled/active`, NEXT 04:27 CET), первый прогон `refresh.sh` идёт и пересобирает индекс с нуля (version 3): 120 из 390 файлов на 01:30 UTC; `ollama` при этом ровно 405 % CPU — крышка держит.
- `bash -n`/`sh -n` на трёх скриптах — чисто; `links-check` — 542 файла; `knowledge-map --check` — 231/231; `portal-sync --check` — продуктовых правок нет.
- стек пересоздан из файла: `cpus=4000000000`, `mem`=`swap`=3 ГБ, env `OLLAMA_*` на месте, том `ollama-models` сохранён, имя контейнера `ollama`; load 8,2 → 1,5, `bge-m3` импульс: холодный старт 6,5 с, тёплый запрос 0,63 с.
- `refresh.sh` на хосте: без скрипта печатает «пропуск», код 0, лок снят; установка таймера — после мержа #552 (unit ссылается на `refresh.sh` в `main`).
- сборка индекса закончилась сама: 390 файлов, 2311 фрагментов, 16,7 МБ, 01:16 UTC.
## Дифф
`infra/ollama/{docker-compose.yml,apply-limits.sh,README.md}`, `infra/memory-search/{memory-search.service,memory-search.timer,refresh.sh,README.md}`, `scripts/install-memory-search-timer.sh`, `docs/recon/{registry.md,matrix.md}`, эта карточка.
## Сомнения
- Таймер не поставлен до мержа #552: unit ведёт на `/srv/stratum/volume/infra/memory-search/refresh.sh`, а в `main` его нет; ставить скриптом после мержа — одна строка.
- 4 ядра из 6 длиннее сборку примерно в 1,5 раза — цена названа осознанно; если помешает, `CPUS=3`.
- Стек пересоздан из несмёрженной ветки (в `main` `infra/ollama/` ещё нет): до мержа деплой из `main` снимет лимиты — мерж в тот же день.
- «На лету» закрыто наполовину: ночной догон есть, предупреждения о устаревшем индексе при `--query` нет — четыре P2-строки в `docs/backlog.md`.
- Код-правки индекса (свежесть при `--query`, сверка `model`/`chunkChars`, покрытие) не сделаны: файл в PR #552, чужая ветка.
## Публикация
7067e61
Простыми словами: модель для поиска больше не съедает все ядра, а индекс памяти сам догоняет документы раз в сутки, без вечерних «а не пора ли пересобрать».
приёмка: 3 вопроса, до/после — ⓐ лимиты: до load 8,2 и 92 % CPU у `ollama`; после `cpus=4`, своп 0, load 1,5; ⓑ догон индекса: до только вручную; после unit+timer 04:20 `Persistent`, установщик одной строкой; ⓒ запрос: до 9–11 с в очереди; после 0,63 с на тёплой модели. Не проверено: полная сборка под 3 ГБ без свопа (лимит памяти — прежний).
