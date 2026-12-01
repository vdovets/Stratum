# Журнал деплоев tgbridge

Короткие записи: что задеплоено, где бэкапы, чем проверить, как откатить.
Каталог приложения — `/opt/stacks/tgbridge/app`, состояние — `/opt/stacks/tgbridge/data/state.json`.

## 2026-12-01 — этап 1: модель привязок

- Ветка: `feat/tgbridge-bindings`, коммиты `e3ad9fd` (этап 1), `9e90a4c`
  (`TOPIC_NOT_MODIFIED` + сборка портала) и `abe1ff9` (`checkedAt` в reconcile,
  тихий лог `TOPIC_NOT_MODIFIED`). В `main` не влито.
- Что поменялось: `state.bindings` вместо `threads` (с проекцией для отката),
  `reconcile()` при старте/после `/open`/перед `/sync`/раз в 5 минут, watcher
  с несколькими целями и backoff, догон пропуска по курсору, команды `/rebind`,
  `/unbind`, `/bindings`. B1–B12 закрыты, тесты 46/46.
- Деплой: `scripts/deploy-tgbridge.sh` (полный, с рестартом и порталом), три прогона
  2026-12-01 07:02–07:08 UTC: первый — код и рестарт (портал не собрался из-за прав),
  второй — портал + `TOPIC_NOT_MODIFIED`, третий — `checkedAt`.
- Бэкапы:
  - приложение: `/opt/stacks/tgbridge/app.bak-20261201-070726` (до третьего),
    `…070407` (до второго), `…070252` (до первого, это состояние «до этапа 1»);
  - состояние: `/opt/stacks/tgbridge/data/state.json.bak-20261201-070725`,
    `…070405`, `…070248` (до первого — чистая копия без bindings).
- Проверки после:
  - `/health` → `{"ok":true,"transport":"api",…}`;
  - в `state.json` 3 записи `bindings`, все `active`, `threads` — 3 (проекция);
  - в логах `reconcile: проверено 3 active 3 stale 0 переименовано 0` (имя уже
    синхронизировано), ошибок `TOPIC_NOT_MODIFIED` после `abe1ff9` нет;
  - у всех трёх привязок заполнены `checkedAt` и (кроме General) `topicName`;
  - страница кода на портале собрана (355 КБ, `bindings.js` внутри).
- Откат кода:

  ```bash
  sudo rm -rf /opt/stacks/tgbridge/app/src
  sudo cp -a /opt/stacks/tgbridge/app.bak-20261201-070252/src /opt/stacks/tgbridge/app/src
  sudo install -m 644 /opt/stacks/tgbridge/app.bak-20261201-070252/bridge.js /opt/stacks/tgbridge/app/bridge.js
  # Portainer → Stacks → tgbridge → Restart
  ```

  Старый код читает `state.threads`; миграция его не удаляет, поэтому темы после
  отката остаются. Откат состояния (только если миграция что-то испортила):

  ```bash
  sudo cp -a /opt/stacks/tgbridge/data/state.json.bak-20261201-070248 /opt/stacks/tgbridge/data/state.json
  ```

- Замечания:
  - первый прогон оставил портал без обновления: новые файлы были с правами `600`,
    хостовый `python3 docs/portal/build.py` не смог их прочитать. Исправлено
    `chmod 644`; файлы в git права не хранят, повторять не нужно.
  - Telegram на первое переименование темы отвечает `TOPIC_NOT_MODIFIED` (имя уже
    такое). С `9e90a4c` это считается успешной синхронизацией: имя сохраняется в
    привязке, и каждые 5 минут API больше не дёргается; с `abe1ff9` строка не
    пишется в лог как ошибка.
  - `checkedAt` обновляется на каждой сверке (раньше у переименованной темы
    оставался «никогда»).
