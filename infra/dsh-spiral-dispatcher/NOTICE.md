# NOTICE

`@stratum/spiral-dispatcher` — производная работа от
[`dsh-manage-session`](https://github.com/drscrewdriver/dsh-manage-session) версии 2.1.4
(MIT, Copyright (c) 2026 drscrewdriver). Оригинальная лицензия сохранена в `LICENSE`.

Изменения Stratum:
- переименование пакета/плагина и панели в «Диспетчерская»;
- добавлена вкладка «Очередь» (read-only данные Spiral UI `/api/stratum-spiral-home/dispatcher`)
  и русские/английские подписи;
- панель запускается как самостоятельная запись `sidebar.panellist` / `main`
  (`spiral-dispatcher`); старые пути хранения данных сохранены;
- автопилот `session-dispatcher --run` в панели не используется;
- удалённые/очищенные данные по-прежнему проходят через архив → корзину/tombstone.
