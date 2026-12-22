# Серверная локализация Диспетчерской и паритет ключей (2026-12-22)

## Что сделано
- `@stratum/spiral-dispatcher` 0.1.2: 192 runtime-строки/шаблона хоста
  (`lib/index.js`: CLI `/sessions`, ошибки, health-отчёты, cleanup/generation)
  переведены на русский; аудит AST — 0 runtime CJK-строк в хосте. Комментарии
  в коде остаются на китайском и пользователю не видны.
- Тесты паритета ключей: `dispatcher.test.mjs` сравнивает ru/en в обеих клиентских
  таблицах (97 + 101 ключ) и проверяет отсутствие CJK в ru; `spiral-home.test.mjs`
  сравнивает `locale/ru.json` ↔ `locale/en.json` и проверяет отсутствие CJK в ru.
- Решения владельца: автопилот снят с планов; языконезависимость ядра (алгоритмы/API/JSON
  не зависят от языка, UI/сообщения/форматирование — зависят) и мультиязычный контент
  (память, заметки, план, названия, история) записаны в `inbox/duty/ledger.md` и план.
- E2.4.1 переподтверждён 22.12.2026 в одноразовом DSH `0.2.2-rc.5`: `allow` →
  `effect=true`, журнал 12 строк; `reject`/`cancel`/`timeout`/`none` → `effect=false`,
  журнал 6 строк (`NO_EFFECT`); живой профиль `web` не менялся.

## Где видно
- DSH → «Диспетчерская»: служебные ошибки, health-отчёты и CLI `/sessions` на русском;
  подписи и вкладки уже были переведены в 0.1.1.
- Кнопка языка RU/EN в шапке Spiral UI по-прежнему переключает Spiral, DSH и Диспетчерскую.

## Live
- - 22.12 06:56:23Z рестарт DSH: verify ok, pub 401; `/api/stratum-spiral-home/state` → 200,
  version 0.12.2; плагин live 0.1.2; `/dispatcher` → works 5; `session-catalog` → 200,
  items 1205; favorites/health → 200; старый `/manage-session/api/session-catalog` → 405;
  живой host-файл содержит русские строки (`sessions — консоль сессий`).
- PR #1183, squash `548e41f7`; Spiral UI не менялся; плагин обновлён
  `scripts/dsh-install-plugins.sh`.

## Как проверить / откатить
- Проверка: `node --test infra/spiral-home/test/*.test.mjs
  infra/dsh-spiral-dispatcher/test/*.test.mjs` (118/118);
  `node scripts/e2-slice-probe.mjs allow|reject|cancel|timeout|none`;
  `node .cache/verify-spiral-0123.mjs`.
- Откат: плагин 0.1.1 через `sudo -n bash /srv/stratum/volume/scripts/dsh-install-plugins.sh
  --rollback 20261222-dispatcher-server-0122 dsh-spiral-dispatcher`, затем рестарт DSH;
  Spiral UI не менялся (0.12.2, бэкап `.cache/backups/20261222-dispatcher-server-0122/spiral-home`).
- Остаток: комментарии в коде и неполные локали ja/ko/fr/de/it/es/pt (падают в ru/en) —
  следующий международный шаг; контент памяти — отдельный долг P3.
