# Журнал выкладок: сайт, счётчик, портал

Короткие записи: что задеплоено, где бэкап/откат, чем проверить. Правила —
[journal.md](journal.md).

## 2026-12-02 — журнал v2.1: старт, живые читатели, популярное, тёмная тема

- Добавлены `/start.html` и `/en/start.html`, блок «сейчас на сайте» (5 минут),
  «популярное за 30 дней» (`/top`), похожие записи и кнопка «поделиться» на посте,
  тёмная тема по `prefers-color-scheme`.
- Счётчик: IPv6-диапазоны GeoIP (711 243 диапазона), `/stats.live`, `/top`,
  заголовок `X-Journal-Test` исключает трафик полигона. Тесты 41/44, 3 ручных.
- Портал: страницы `/journal-tests.html` и `/journal-findings.html`, группа
  «Тесты» в левом меню; ссылка «инциденты» теперь на всех страницах.
- Полигон: `journal/test-plan.json`, `scripts/journal-check.mjs`, образ
  `stratum/journal-tests:1.0`, скриншоты в `journal/test-artifacts/`.

## 2026-12-02 — журнал v2, счётчик, страница инцидентов

- **Сайт `offlinenet.tech`.** Двуязычная версия: RU в корне, EN под `/en/`,
  7 переводов, шапка с флагами и `info@stratum.is`, три колонки (календарь,
  поиск/лента, карта/техданные), `/map.html` и `/en/map.html`, `feed.xml`,
  `sitemap.xml`, `robots.txt`, OG/canonical/hreflang. Сборка — 7 RU + 7 EN,
  `world.svg` 175 стран, `countries.json`.
- **Счётчик `counter.offlinenet.io`.** Стек `counter` (Portainer id 13),
  контейнер `counter` на `proxy_net`, Python 3.13 + SQLite + DB-IP Lite
  (366 769 IPv4-диапазонов). NPM: proxy host id 14, сертификат id 14 (до
  2027-03-02), без Access List. DNS-запись сделана владельцем.
- **Портал `core.offlinenet.io`.** Добавлена страница `/incidents.html`
  (журнал инцидентов) и пункт «инциденты» в левом меню; сборка портала —
  50 команд, 12 доменов, 12 стеков.
- **Проверки.** `/`, `/en/`, `/map.html`, `/en/map.html`, `/style.css`,
  `/app.js`, `/world.svg`, `/countries.json`, `/feed.xml`, `/sitemap.xml`,
  `/robots.txt` — 200; EN-пост — 200; CORS счётчика — `*`; `/health` —
  `ok: true`, GeoIP загружен; `POST /hit` с браузерным UA увеличивает
  `total`, ботоподобный — нет.
- **Сброс счётчика.** После проверок таблицы `visitors`/`visits` очищены,
  счёт начинается с первого визита владельца.
- **Откат сайта.** `git revert`/переключение на предыдущий коммит ветки,
  `build.py`, `deploy.py`. Старые HTML-файлы на FTP не удаляются, кроме
  `STALE`.
- **Откат счётчика.** Portainer → Stacks → counter → Stop; данные —
  `/opt/stacks/counter/data/counter.db`; маршрут NPM и DNS можно оставить.
- **Замечания.**
  - Kuma-монитор на `https://counter.offlinenet.io/health` ещё не добавлен:
    сбой счётчика виден только по прочеркам на карте. Задача в `backlog.md`.
  - GeoIP обновлять раз в месяц; текущий файл — DB-IP Lite 2026-12.
  - IPv6-посетители пока получают страну `ZZ`.
  - `status.json` и `dist/` в git не хранятся; сборка воспроизводится
    `status.py` + `build.py`.

## 2026-12-06 — PWA «Стратум» и напоминание об антивирусе

- **Иконка и имя PWA (агент DSH).** Плагин `@stratum/pwa-brand` 0.1.0
  (`infra/dsh-pwa/`) установлен в профиль `web` по «да» владельца; перезапуск не
  потребовался. Отдаёт `/manifest.webmanifest` («Стратум», `theme_color #0d1631`),
  `/icon-192.png`, `/icon-512.png`, `/icon-maskable-512.png`, `/apple-touch-icon.png`
  и метку `apple-mobile-web-app-title` = «Стратум». Проверено: манифест 200 и наши
  размеры PNG, метка в html, владелец подтвердил иконку на iPhone.
  Откат: `plugin_manager remove_bundle @stratum/pwa-brand`.
- **Монитор Kuma «Антивирус сайтов (неделя)»** — id 20, тип push, интервал 691200 с,
  канал «Telegram · тема Алерты». Создан агентом через socket.io после входа по
  2FA-коду владельца (`scripts/kuma-monitor.mjs add-push`).
- **Таймер на хосте** `stratum-antivirus-reminder.timer` (ежедневно 09:00 CET):
  пингует монитор `up`/`down` по возрасту отметки `/var/lib/stratum/antivirus-check`;
  push-URL — в `/etc/stratum/kuma-antivirus-push` (600). Установлен
  `scripts/install-antivirus-reminder.sh --apply`; отметка выставлена на реальную
  проверку 2026-12-05 22:50 МСК (`antivirus-check-mark.sh --since …`), монитор `UP`.
- **Попутно исправлен канал алертов**: `fix-notification` пересохранил
  `webhookAdditionalHeaders` строкой — алерты в тему «Алерты» не уходили с 29.11
  (`docs/incidents.md`, запись 2026-12-05).
- Откат: `docs/kuma-antivirus.md` (раздел «Откат»), `docs/pwa-ios.md` +
  `plugin_manager remove_bundle @stratum/pwa-brand`.

### 2026-12-06 22:00 — портал: страница «с телефона»

`deploy-tgbridge.sh --portal-only` (по «да» владельца). Выложено: `mobile.html`
(иконка «Стратум», порядок «сначала вход в Safari, потом иконка», cookie 30 дней,
push — в Telegram) и пересобранные остальные страницы.

Попутно найден дефект: `mobile.html` собирался, но **ни разу не устанавливался** —
его не было в списке `sudo install` в `scripts/deploy-tgbridge.sh`. Добавлен.

Что осталось: таблицы «Вход» и «Проверки хостинга» из `docs/inventory.md` на
`resources.html` не попадают вовсе (`build.py` берёт только «Домены» и «Стеки») —
записано в бэклог, пункт 10.

Проверка: `sudo ls -l /opt/stacks/portal/html/mobile.html` (mtime 22:00),
`sudo docker exec portal wget -qO- http://localhost/mobile.html | grep -c Стратум` → 3.
Откат: файлы портала в git не хранятся; вернуть прежний текст — повторная сборка
из предыдущего коммита `docs/portal/mobile.md` (`git revert` + `--portal-only`).

### 2026-12-06 22:03 — портал: `resources.html` показывает доступы и проверки

Закрыт дефект из записи выше: `docs/portal/build.py` (`inventory_tables()`) брал из
`docs/inventory.md` только «Домены» и «Стеки», поэтому таблицы «Вход» и «Проверки
хостинга» на сайт не попадали никогда. Теперь страница собирает пять таблиц:
«Домены», «Стеки», «Таймеры», «Вход», «Проверки хостинга» — вместе с новой строкой
`stratum-antivirus-reminder.timer` и строкой про монитор Kuma id 20.

Выложено `--portal-only`. Проверка:
`sudo grep -c "Таймеры\|Вход\|Проверки хостинга" /opt/stacks/portal/html/resources.html`
и `sudo docker exec portal wget -qO- http://localhost/resources.html | grep -c stratum-antivirus-reminder.timer` → 2.
Откат: `git revert` правки `build.py` + `scripts/deploy-tgbridge.sh --portal-only`.
