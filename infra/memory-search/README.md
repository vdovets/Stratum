# memory-search — поддержание индекса «на лету»

Дата: 2026-12-13. Индекс по `docs/**/*.md` и карточкам `docs/sessions/` считает
серверный Ollama (`bge-m3`, 1024 измерения). Сам поиск и сборка — `scripts/memory-search.mjs`
(PR #552), документ — `docs/memory-search.md` (появляется тем же PR).

Здесь только **поддержание**: чтобы индекс не отставал от `docs/` молча.

## Зачем таймер, если сборка инкрементальная

Сборка пересчитывает только файлы с другим `sha1`: поправили два документа —
два вызова к Ollama, секунды. Но запускать её кто-то должен. Без таймера индекс
обновляется, только когда кто-то вспомнит про `--build`, — и первый же вопрос
после правок отвечается по устаревшим фрагментам. Владелец сформулировал это так:
«зашёл с ТГ, начал разработку — и всё устарело».

Таймер закрывает это без токенов агента: механическая работа, никакого хода модели.

## Состав

| Файл | Что делает |
|---|---|
| `memory-search.service` | one-shot: `refresh.sh`, `Nice=10`, таймаут 6 ч |
| `memory-search.timer` | ежедневно 04:20 + разброс до 15 мин, `Persistent=true` |
| `refresh.sh` | lock от двойного прогона, `docker exec memory-index node scripts/memory-search.mjs --build`, сверка `--check`, push в Kuma, лог в `/var/log/memory-search-refresh.log` |
| `scripts/install-memory-search-timer.sh` | установка: проверка → `--apply` |

Почему `docker exec`, а не запуск на хосте: node, скрипт и `/workspace` живут
в контейнере; на хосте нет ни того же node, ни того же пути. Ollama при этом
на хосте — из контейнера она видна по адресу моста `172.20.0.1:11434`.

С 14.12 работа идёт в отдельном сервисе `memory-index` стека `dsh` (тот же образ,
`entrypoint: sleep infinity`): рестарт агентского контейнера сборку больше не рвёт.
`CONTAINER=dsh` — аварийный путь, если сервиса нет.

## Тревога: монитор «Индекс памяти»

Сборка раньше была видна только в логе: «тихая зелёная ночь» и «сломалось»
выглядели одинаково. Теперь есть push-монитор Kuma **id 29 «Индекс памяти»**
(интервал 180000 с ≈ 50 ч, канал «Telegram · тема Алерты»):

- `refresh.sh` после успешной сборки пушит `up` с числом файлов и расхождений
  (`files-420-drift-0`), при падении — `down build-failed-rcN` или
  `down container-...`;
- URL пинга лежит на хосте в `/etc/stratum/kuma-memory.push` (600, как у остальных
  push-URL); значение не печатается и в git не попадает;
- нет файла — работа идёт как раньше, без пуша (тихий режим для стенда).

Проверка: `node scripts/kuma-monitor.mjs status 29` — UP и последнее сообщение;
ручной пуш с хоста: `sudo sh -c 'curl -fsS -G "$(cat /etc/stratum/kuma-memory.push)" --data-urlencode status=up --data-urlencode msg=manual >/dev/null'`.

## Незавершённая сборка

Чекпоинт каждые 20 файлов пишется в `.cache/memory-index.json.partial`, живой
индекс подменяется одним `rename` только по завершении. Поэтому во время
пересборки (раньше — 140 файлов из 420 в моменте) поиск отвечает по полному
индексу, а `--check` и `--stats` показывают «незавершённая сборка».

## Применение

На хосте одной строкой (проверка без изменений, потом с `--apply`):

```bash
sudo bash /srv/stratum/volume/scripts/install-memory-search-timer.sh
sudo bash /srv/stratum/volume/scripts/install-memory-search-timer.sh --apply
```

До мержа #552 установка невозможна не из вредности: unit ведёт на
`/srv/stratum/volume/infra/memory-search/refresh.sh`, а этого файла в `main` ещё нет.
После мержа — одна строка, таймер сам отработает в ту же ночь.

Сам `refresh.sh` до мержа безопасен: пишет «нет скрипта — пропуск» и выходит с кодом 0.

## Проверка

```bash
systemctl list-timers memory-search.timer --no-pager   # NEXT — ближайшие сутки
systemctl status memory-search.service --no-pager      # последний прогон
tail -20 /var/log/memory-search-refresh.log            # хвост сборки
docker exec -w /workspace dsh node scripts/memory-search.mjs --stats
```

Ожидаемо: первый ночной прогон после мержа — минуты (пересчитывает изменившееся
с 13.12), дальше секунды. `код 0` в логе — успех.

## Откат

Монитор и секрет откатываются отдельно от юнитов:

```bash
sudo rm -f /etc/stratum/kuma-memory.push      # тихий режим: пушей не будет
node scripts/kuma-monitor.mjs list | grep "Индекс памяти"   # id 29
# удаление — кнопкой в Kuma (или через API add-push не умеет delete)
```

```bash
sudo systemctl disable --now memory-search.timer
sudo rm /etc/systemd/system/memory-search.{service,timer}
sudo systemctl daemon-reload
```

Индекс и его файл не трогаются: после отката сборку запускают руками
(`node scripts/memory-search.mjs --build`).

## Что осталось за рамками (P2)

- **Проверка свежести при запросе** — сейчас `--query` не предупреждает, что
  индекс отстал; нужен дешёвый скан `sha1` перед поиском. Код в `scripts/memory-search.mjs`,
  поэтому отдельным PR после мержа #552.
- **Сверка `model`/`chunkChars` при переиспользовании** — смена чанка или модели
  не должна молча смешивать старые векторы с новыми.
- **Покрытие**: `AGENTS.md`, `projects/*/docs`, `infra/*.md` в индекс не входят
  (+12 % корпуса, ~17 минут разово).
- **Kuma-монитор** на свежесть индекса — сейчас видно только в журнале таймера.
