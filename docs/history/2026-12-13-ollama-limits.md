# Ollama: лимиты ядер и запрет свопа (2026-12-13)

Коротко: локальная модель для поиска по смыслу больше не забирает все шесть ядер,
а индекс памяти догоняет изменения сам, таймером.

## Что влито

Ветка `feat/ollama-limits-memory-timer` (PR — см. `docs/sessions/2026-12-13-ollama-limits-memory.md`):

- `infra/ollama/` — compose стека `ollama` как источник правды: `cpus: 4`,
  `mem_limit` = `memswap_limit` = 3 ГБ (своп контейнеру запрещён),
  `OLLAMA_NUM_PARALLEL=1`, `OLLAMA_MAX_LOADED_MODELS=1`, `OLLAMA_KEEP_ALIVE=10m`,
  имя контейнера `ollama`, том `ollama_ollama-models` прибит по имени.
- `infra/memory-search/` — `.service` + `.timer` (04:20 + разброс, `Persistent=true`)
  и `refresh.sh`: замок `flock` **внутри** контейнера, пропуск, пока скрипт сборки
  не вошёл в `main` (PR #552).
- `scripts/install-memory-search-timer.sh` — установка таймера: план → `--apply`.

## Что стало видно

- Dozzle показывал `ollama` 92 % CPU, но «кто заказал» работу — сборка индекса
  в контейнере `dsh` (там 0,08 ядра: скрипт только ждёт HTTP). Две картины — одна работа.
- Пять гигабайт памяти в MEM-баре Dozzle — это с page cache при лимите 3 ГБ;
  RAM машине хватало: PSI memory 0, своп не шевелился, поэтому подкачку не трогали.
- Один запрос `/api/embed` в разгар сборки — 9–11 с, после — 0,63 с (холодный старт
  с загрузкой модели 6,5 с). Медленно было не «Ollama вообще», а очередь за батчами.
- Сборка фрагментного индекса закончилась сама: 390 файлов, 2311 фрагментов, 16,7 МБ;
  load 8,2 → 1,5.

## Грабли и их цена

1. **`docker update` и пересоздание стека — разные вещи.** `docker update --cpus 4`
   действует сразу и не рвёт текущий запрос; пересоздание из Portainer обрывает его
   и снимает всё, чего нет в файле. Поэтому лимиты сначала ставили `update`, а файл
   выкатывали, когда сборка закончилась.
2. **Имя контейнера теряется, если не прибито.** Portainer после обновления стека
   назвал контейнер `ollama-ollama-1` — сломались бы `apply-limits.sh` и привычная
   строка в Dozzle. Лечится `container_name: ollama` в compose.
3. **Том без `name:` зависит от имени проекта.** Переименование стека дало бы новый
   пустой том, то есть «пропавшие» модели и повторную закачку. Теперь
   `name: ollama_ollama-models` записан в файле.
4. **`mkdir`-замок на хосте не переживает `kill -9`.** Он остался бы навсегда и каждую
   ночь молча писал «уже идёт» с кодом 0. `flock` внутри контейнера снимается вместе
   с процессом сборки — в том числе когда systemd убил клиента `docker exec`.
5. **Стек выкачен из несмёрженной ветки.** Это осознанно: владелец сказал «давай
   настроим ollama уже», а `infra/ollama/` до мержа в `main` не существует. Значит,
   до мержа любой деплой из `main` снял бы лимиты — поэтому мерж должен пройти
   в тот же день, а `docs/recon` уже знает стек как `ST-21`.

## Как проверить

```bash
docker inspect ollama --format 'cpus={{.HostConfig.NanoCpus}} mem={{.HostConfig.Memory}} swap={{.HostConfig.MemorySwap}}'
# cpus=4000000000 mem=3221225472 swap=3221225472
curl -s http://172.20.0.1:11434/api/ps          # одна модель, keep_alive 10m
docker stats --no-stream ollama                 # CPU% не выше ~400
systemctl list-timers memory-search.timer       # после установки: NEXT в сутках
```

Глазами: Dozzle → `ollama` не выше 400 %, `dsh` не голодает; Portainer → стек 21,
«Editor» совпадает с `infra/ollama/docker-compose.yml`.

## Как откатить

- Лимиты без пересоздания: `sudo docker update --cpus 0 --memory 3g --memory-swap 6g ollama`.
- Стек: выкатить предыдущую версию в Portainer (или удалить `cpus`/`memswap_limit`
  из `infra/ollama/docker-compose.yml` и обновить стек).
- Таймер: `sudo systemctl disable --now memory-search.timer`.
