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
| `memory-search.service` | one-shot: `refresh.sh`, `Nice=10`, таймаут 4 ч |
| `memory-search.timer` | ежедневно 04:20 + разброс до 15 мин, `Persistent=true` |
| `refresh.sh` | lock от двойного прогона, `docker exec dsh node scripts/memory-search.mjs --build`, лог в `/var/log/memory-search-refresh.log` |
| `scripts/install-memory-search-timer.sh` | установка: проверка → `--apply` |

Почему `docker exec`, а не запуск на хосте: node, скрипт и `/workspace` живут
в контейнере `dsh`; на хосте нет ни того же node, ни того же пути. Ollama при этом
на хосте — из контейнера она видна по адресу моста `172.20.0.1:11434`.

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
