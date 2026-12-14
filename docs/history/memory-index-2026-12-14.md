# Сборка индекса памяти переехала в `memory-index` — 2026-12-14

## Что влито

- PR [#676](https://github.com/vdovets/Stratum/pull/676) (`docs/memory-move-state-1`) —
  факт «перенос не применён» и карточка сессии.
- PR [#678](https://github.com/vdovets/Stratum/pull/678) (`docs/memory-apply-1`) —
  одна строка применения стека и проверка его безопасности.
- PR [#680](https://github.com/vdovets/Stratum/pull/680) (`fix/dsh-stack-memory-1`) —
  рабочий `entrypoint` сервиса и все документы, которые врали про «сборка в `dsh`».
- PR [#681](https://github.com/vdovets/Stratum/pull/681) (`fix/session-gates-1`) — гейты по находкам стражей.
- Squash-коммиты: `d011897`, `5eee379`, `7fa3732` (#676), `a8abd32` (#678), `30dfbbf`,
  `3afbf10` (#680), `6633093` (#681).
- Карточка — [сессия «Триплекс 12»](../sessions/2026-12-14-triplex-12.md).

## Что стало видно

- **Сборка идёт не в агенте.** `docker ps` → `memory-index|Up`; сборка оттуда:
  код 0, 1521 с, «447 документов, расхождений 0», `builtAt` `2026-12-14T00:32:05Z`
  (до этого — `23:35:38Z` аварийным путём `CONTAINER=dsh`).
- **Рестарт агента больше не рвёт ночь.** `dsh` при обновлении стека не пересоздался:
  `StartedAt` `2026-12-13T22:52:46Z` до и после, `RestartCount` 0.
- **Таймер снова рабочий — проверено первой ночью.** `refresh.sh` по умолчанию идёт
  в `memory-index`; прогон 14.12 в 04:27 → 05:07 дал `код 0, 2359s; индекс: 451 документов,
  расхождений 0`, монитор Kuma «Индекс памяти» (id 29) получил `up files-451-drift-0`.
- **Портал не врёт.** Страница «Память» (`docs/portal/memory.md`) пишет про отдельный сервис, а числа
  собраны из состояния при сборке страницы (#701: текст больше числа не хранит); реестр `TM-08` и README раздела — тот же факт.

## Грабли и их цена

- **`command: sleep infinity` не работает на агентском образе.** У образа entrypoint — `dsh`,
  поэтому получалось `dsh sleep infinity` и контейнер падал в цикле перезапусков
  (`profile "sleep" does not exist`). Цена: полчаса на `docker logs` и повторный
  апдейт стека; лечение — `entrypoint: ["sleep", "infinity"]`.
- **«Стек обновлён владельцем» было неверным.** В Portainer лежала копия compose без
  сервиса: 38 строк против 62 в репозитории. Цена: два круга и записанный факт
  «не применено» вместо «сделано».
- **Сборка в контейнере кажется «висящей».** Лог пишется по файлу, а `docs/backlog.md`
  — это сотня фрагментов: 8–20 минут тишины. Занятость видна по `docker top <контейнер>`
  и по задачам Ollama, а не по хвосту лога. Цена: восемь опросов с `sleep 200–270 с`
  (`docker top`, `tail`) плюс два `docker logs` в первый две минуты — один прогон-ожидание
  под `timeout 1900` был бы дешевле.

## Где видно в интерфейсе

- Portainer → Stacks → `dsh` → сервис `memory-index` в списке контейнеров (статус `running`).
- Kuma → монитор «Индекс памяти» (id 29): последнее сообщение `up files-447-drift-0`.
- Портал, страница «Память» — после выкладки версии выше `portal-v1.28.1`.

## Как проверить

`sudo docker ps | grep memory-index` → `Up`; `sudo /srv/stratum/volume/infra/memory-search/refresh.sh`
→ в `/var/log/memory-search-refresh.log` строка `код 0` и `расхождений 0`;
`node scripts/memory-search.mjs --stats` → свежий `builtAt`; номер файлов в индексе
совпадает с `grep -c '^' docs/**/*.md` (см. `--check`).

## Как откатить

Если падает сам сервис — вернуть рабочий `entrypoint: ["sleep", "infinity"]`
(агентский образ иначе запускает `dsh sleep infinity`) и повторить
`node scripts/portainer-stack.mjs deploy dsh infra/dsh/docker-compose.yml`.
Полный откат переезда: убрать блок `memory-index` из `infra/dsh/docker-compose.yml` и повторить
`node scripts/portainer-stack.mjs deploy dsh infra/dsh/docker-compose.yml`; сборка
вернётся в `CONTAINER=dsh` (`refresh.sh` берёт его переменной). Индекс — производный:
удаление контейнера его не портит, замок и чекпоинты лежат на общем томе.
