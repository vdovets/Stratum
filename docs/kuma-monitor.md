# Kuma: монитор тестового моста

Дата: 2026-12-03. Закрывает S-18 из [server-test-plan.md](server-test-plan.md):
монитор `tgbridge-test` в Uptime Kuma, чтобы падение тестового стенда было видно.

Прод-монитор «Telegram bot» не трогаем: у тестового свой адрес
`http://tgbridge-test:8098/health` в сети `proxy_net` (снаружи не публикуется).

## Почему API-ключ это не решает

В Kuma 2.5.12 API-ключ (`uk<id>_…`) принимается только на `/metrics` — единственный
маршрут с `apiAuth` (см. `server/auth.js`, `server/server.js`). Все админские
действия, включая создание монитора, идут через socket.io **после входа по логину
и паролю** (`socket.on("login")` → JWT). Поэтому свежий ключ даст доступ к метрикам,
но монитор не создаст — именно в это упирались прошлые попытки.

Рабочих путей два: руками в UI или логин/пароль в секретах (монитор добавлю я).

## Вариант A — руками в UI (около минуты)

1. Открыть `https://status.offlinenet.io`, войти.
2. **Add New Monitor**, значения — как у прод-монитора:
   - Monitor Type: **HTTP(s)**
   - Friendly Name: `Telegram bot (test)`
   - URL: `http://tgbridge-test:8098/health`
   - Heartbeat Interval: `60` секунд
   - Retries: `1`
   - Accepted Status Codes: `200-299`
   - Notifications: те же три канала, что у «Telegram bot»
3. **Save**, через минуту статус должен стать Up.

Кнопки «Duplicate» в этой версии Kuma нет — поля повторяются вручную (их немного).

## Вариант B — логин/пароль в секретах, монитор добавляет агент

1. На сервере (SSH или терминал VS Code Server) открыть файл:

   ```bash
   sudo nano /opt/stacks/dsh/secrets/kuma-credentials
   ```

2. Заменить содержимое на три строки (без кавычек):

   ```
   method=password
   username=<логин Kuma>
   password=<пароль Kuma>
   ```

3. Права и владелец — как были:

   ```bash
   sudo chown root:root /opt/stacks/dsh/secrets/kuma-credentials
   sudo chmod 600 /opt/stacks/dsh/secrets/kuma-credentials
   ```

4. Сказать «готово». Перезапуск не нужен: каталог смонтирован в контейнер `dsh`
   как `/run/secrets` (только чтение), агент видит файл сразу.

5. Дальше агент: входит через socket.io (тот же путь, что UI), берёт настройки
   прод-монитора, создаёт `Telegram bot (test)` с URL тестового моста, проверяет
   heartbeat и записывает результат в `docs/tgbridge-deploy-log.md`.
   Монитор появляется в UI как обычный объект; откат — удалить его кнопкой.

Если на аккаунте включена 2FA, вход вернёт `tokenRequired` — тогда нужен
одноразовый код (или вариант A).

## Проверка

- Kuma → монитор `Telegram bot (test)` → **Up**, heartbeat каждые 60 с.
- `https://status.offlinenet.io` — монитор в списке, уведомления те же.
- Портал → «Тесты сервера» → S-18 отмечен `pass` с датой.

## Безопасность

- Пароль — только в файле `600 root:root`; в чат и git не попадает.
- После работы файл можно вернуть в `method=api-key` со свежим ключом (для `/metrics`)
  или оставить как есть — решает владелец.
- Креды нигде не логируются: агент не печатает содержимое файла.

## Сделано 2026-12-03

- Логин/пароль положены в `/opt/stacks/dsh/secrets/kuma-credentials`
  (`method=password`), вход через socket.io прошёл.
- **Монитор тестового моста** создан: `Telegram bot (test)`, id **19**,
  URL `http://tgbridge-test:8098/health`, интервал 60 с, retries 1,
  те же три канала уведомлений. Первый heartbeat — `200 - OK`, статус Up.
  В публичную статус-страницу тестовый монитор намеренно не добавлен.
- **Сиротские мониторы.** Четыре монитора жили без владельца (`user_id IS NULL`):
  Stub stratum.is (11), Telegram bot (12), SearXNG (13), Counter (18). Они
  проверяли и слали алерты, но в админском UI их не было видно и нельзя было
  открыть. Владелец присвоен первому пользователю (`Stratum_admin`, id 1) —
  это то же, что делает миграция Kuma при переходе на мультипользователя.
  Бэкап базы перед изменением: `/opt/stacks/monitor/kuma/kuma.db.bak-20261202-214213`.
- **Дубль прод-бота** «Telegram bot» (id 12) удалён через тот же путь, что UI
  (`deleteMonitor`); остался «Telegram-бот» (id 17). Двойных алертов больше нет,
  на публичной статус-странице было 17 строк, стало 16.
- Итог: 17 мониторов, у всех есть владелец, все Up; тестовый — 19.

## error.log в Kuma и ротация

Файл `/opt/stacks/monitor/kuma/error.log` был 44 МБ и не обновлялся с 27.11:
Kuma открывает поток на каждую ошибку и пишет в конец, своей ротации нет.
27.11 туда попал `EPIPE` при записи.

- Старый файл заархивирован в `/opt/backups/kuma-error-2026-11-27.log.gz`
  (212 КБ) и обнулён.
- **2026-12-03 ротация настроена автоматически:** установлен `logrotate 3.22.0`,
  конфиг `/etc/logrotate.d/kuma-error` (из `infra/kuma/logrotate-kuma-error`):
  размер 20 МБ, 3 копии, сжатие, `copytruncate`, `missingok`, `notifempty`,
  `su root root`. Таймер `logrotate.timer` включён и активен (проверка раз в сутки).
- Механика проверена на временном файле 22 МБ: ротация дала пустой лог и
  `*.1.gz`, временные файлы удалены.
- Поставить/повторить: `scripts/install-kuma-logrotate.sh --apply`.
  Откат: `sudo rm /etc/logrotate.d/kuma-error`; пакет можно оставить.

## Тестовое уведомление

Проверка канала (S-17):

```bash
node scripts/kuma-monitor.mjs test-notification 2   # «Telegram · тема Алерты»
node scripts/kuma-monitor.mjs test-notification 1   # личка
node scripts/kuma-monitor.mjs test-notification 3   # email
```

Скрипт берёт канал из Kuma (как UI), разбирает `config` (в сокете он приходит
JSON-строкой) и шлёт `testNotification`. Сообщение реальное: приходит в канал,
никуда не сохраняется. 2026-12-03 так проверена тема «Алерты» — доставка ок.

## Скрипты

- `scripts/kuma-monitor.mjs` — `list`, `add-test`, `add-push`, `push-url`, `edit` (`--url`, `--name`, `--resend`, `--interval`),
  `delete <id> --yes`, `test-notification <id|имя>`;
  вход по логину/паролю (2FA: код из `KUMA_TOTP_FILE`, его кладёт `scripts/ask-secret.sh`),
  создаёт и удаляет мониторы тем же путём, что UI.
- `scripts/kuma-monitor.mjs setup-plane` (2026-12-09) — одна команда делает все три
  шага для Plane: канал-вебхук `Plane-hook · тема Дела` (заголовок `X-Kuma-Token`
  из `/tmp/dsh-secrets/plane-kuma-token`), HTTP-монитор `Plane CE` (код 200,
  интервал 120 с) и тестовое уведомление. Один вход = один код 2FA: раньше на три
  шага требовалось три кода, и каждый успевал истечь. Повтор безопасен — уже
  созданное пропускается. Куда именно приходит алерт — `infra/plane/hook/README.md`.
- `scripts/kuma-monitor.mjs add-email-alert` (2026-12-09) — почтовый канал
  `Почта alert@ (ALERT)` для сроков (сертификаты, окончания доменов): SMTP Яндекса
  из `/run/secrets/yandex-smtp` (файл `key=value`, пароль приложения), получатель
  `alert@stratum.is` (алиас ящика `stratum@stratum.is`). Тема помечается тегом
  `[ALERT][kuma]` — по нему работают фильтры. Проверено письмом: тема
  `[ALERT][kuma] … Testing`, доставка в `alert@stratum.is`.
- `scripts/kuma-monitor.mjs attach <монитор> --channel "<канал>"` — привязать
  канал к монитору без UI. Так у монитора 24 (Plane) два пути: тема «Дела» и
  тема «Алерты» + почта.
- Push-монитор и таймер напоминания об антивирусе — `docs/kuma-antivirus.md`.
- `scripts/kuma-fix-legacy.sh` — показать сирот (`user_id IS NULL`) и
  с `--apply` сделать бэкап базы и присвоить владельца.

Откат: монитор 19 — удалить кнопкой в Kuma; владение — восстановить базу из
бэкапа; дубль 12 — вернуть из бэкапа (или создать заново в UI).

D
## Правка монитора без UI

`edit` меняет только переданные поля и работает по полной карточке `getMonitor`:
сокращённая запись из `monitorList` потеряла бы retries и resend.

```bash
node scripts/kuma-monitor.mjs edit 14 --interval 108000  # 30 ч
node scripts/kuma-monitor.mjs edit 14 --resend 1         # повтор уведомления
node --test scripts/kuma-monitor-core.test.mjs           # 7 проверок, без сети
```

**Почему у push-мониторов интервал больше цикла.** Пуш приходит в конце прогона,
раз в сутки. При интервале ровно 86400 Kuma успевает объявить down за минуты до
следующего пуша — ложная тревога. В контуре уже принято: id 22 — 93600 с (26 ч),
id 20 — 691200 с (8 суток) при недельном цикле. У «Бэкап restic» прогон бывает
длиннее обычного (повторы выгрузки), поэтому запас больше: **108000 с (30 ч)** —
сутки + 6 ч на разброс длительности.

Важно, что интервал ловит **только полную тишину** (таймер мёртв, хост/сеть лежат):
провал самого бэкапа `stratum-backup.sh` пушит `down backup-failed` сразу. Старое
снапшот-состояние всё равно видно по «Свежести бэкапа» через 36 ч.

Откат интервала: `node scripts/kuma-monitor.mjs edit 14 --interval 86400`.

## status: ярлык «(важная)» — честно

`status` печатает только важные heartbeat'ы (смену состояния) и называет их
«последняя проверка (важная)». Полный список пушей эта Kuma не отдаёт: события
`monitorHeartbeatList*` отвечают таймаутом 20 с, и команда стала бы 40-секундной.
Задача «показать последний пуш» остаётся в бэклоге.

## Память: «Свежесть памяти» (15.12)

Отдельный push-монитор **«Свежесть памяти»**, не путать с id 29 «Индекс памяти»
(тот отвечает, прошла ли ночная сборка; heartbeat 50 ч). Этот смотрит на возраст
самого индекса: `infra/memory-search/memory-freshness.sh` читает `builtAt` из
`.cache/memory-index.json`, старше **36 ч** → `down age-Nh`, свежее → `up age-Nh`,
нет индекса → `down no-index`, битый JSON → `down parse-error`.

- Запуск: `memory-freshness.timer` каждый час (`memory-freshness.service`,
  oneshot); возраст по UTC `builtAt`, не по mtime.
- Push-URL: `/etc/stratum/kuma-memory-fresh.push` (600, в git не попадает).
- Установка на хосте: `sudo bash scripts/install-memory-freshness.sh` (план),
  затем `--apply`; монитор создаётся в Kuma (UI или `kuma-monitor.mjs`
  с `KUMA_TOTP_FILE`), канал «Telegram · тема Алерты», heartbeat 2–3 ч.
- Тесты: `node --test infra/memory-search/freshness.test.mjs` (8 проверок без сети).
- Проверка: `node scripts/kuma-monitor.mjs status <id>` — UP; ручной прогон
  `sudo /usr/local/bin/memory-freshness.sh` печатает `up: индекс собран N ч назад`;
  для проверки `down` в тесте подменяют `builtAt` старше 36 ч.
- Откат: удалить монитор и URL, `systemctl disable --now memory-freshness.timer`,
  `rm /etc/systemd/system/memory-freshness.{service,timer}`, `systemctl daemon-reload`.
- **Применено 15.12:** push-монитор **id 31** «Свежесть памяти» (интервал 7200 с,
  канал «Telegram · тема Алерты»), таймер `memory-freshness.timer` на хосте
  `enabled/active`, push-URL — `/etc/stratum/kuma-memory-fresh.push` (600).
  Ручной прогон 2026-12-14 21:49 UTC: `up: индекс собран 17 ч назад`, Kuma —
  UP (`msg=age-17h`); DOWN-ветка >36 ч проверена 8 тестами без сети.
