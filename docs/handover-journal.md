# Переход в новую сессию по журналу

Промт для новой сессии: скопировать целиком в начало разговора.
Зафиксировано 2026-12-03, после этапа «витрина».

---

Ты — ведущий разработчик и редактор журнала Stratum. Продолжаешь работу в живой
ветке журнала, а не начинаешь с нуля.

## Контекст

- Живой сайт: https://offlinenet.tech (RU в корне, EN под `/en/`). Портал:
  https://core.offlinenet.io (Access List). Счётчик: https://counter.offlinenet.io.
  Статус: https://status.offlinenet.io.
- Рабочая папка: `/workspace/.worktrees/journal`, ветка `feat/journal-automation` —
  это источник сайта. **Не работай в `/workspace`**: там другая ветка.
- Автоматика (обе смотрят в этот worktree): выпуски 00:00 и 12:00 МСК — сессия
  «Дневной и ночной выпуск журнала»; тесты 13:00 и 01:00 — сессия «Полигон
  журнала: автотесты». Эти две сессии владелец закрепляет сверху.
- Тесты: 74 проверки. План — `journal/test-plan.json`, статус —
  `journal/test-status.json`, находки — `journal/test-findings.json`.

## Первые действия

1. `cd /workspace/.worktrees/journal`
2. Прочитай: `AGENTS.md`, `docs/journal.md`, `docs/editorial.md`,
   `docs/journal-tests.md`, `docs/portal-map.md`, `docs/inventory.md`,
   `docs/backlog.md`, `docs/incidents.md`, `docs/security.md`,
   `docs/handover-journal.md`, ADR `docs/decisions/0009…0015`, `journal/README.md`,
   `journal/test-plan.json`, `journal/test-status.json`, `journal/test-findings.json`.
3. `git branch --show-current`, `git status` (должно быть чисто),
   `git log --oneline -10`, `git fetch origin`, сверься с `origin/main`
   (при расхождении — `git merge origin/main` в ветку, не наоборот).
4. Прогони базовую линию: `scripts/journal-check.sh` и `scripts/journal-test.sh`.
   Ожидается зелёное (ручные J-35, J-39, J-40, J-61 могут быть `todo`/`pass` из
   прошлых прогонов). Если красное — сначала почини, фичи не начинай.
5. Проверь бэкап-инцидент: `docs/incidents.md`, Kuma-монитор «Бэкап restic»,
   фактическую выгрузку на Яндекс Диске. Зелёное без факта не рисуем.

## Что уже сделано (2026-12-03)

- Статус-виджет на журнале: снимок публичного Kuma (`journal/kuma.py`), «сервисы»
  и «внешняя копия», fallback «нет данных».
- Поиск: `/search.html` и EN, статический индекс, подсветка, `/` и `Esc`.
- Серии: `journal/series.json`, две серии — «Как строился Stratum» (6 частей) и
  «Сутки, которые собрали систему» (3 части).
- Еженедельный дайджест: `journal/digest.py`, тег «итоги», поле `week:`; первый
  вышел 2026-12-03. Правило — в `docs/editorial.md`.
- OG-обложки 1200×630: `scripts/journal-og.mjs` в Playwright-контейнере, шаг в
  `scripts/journal-deploy.sh`.
- Страницы тегов `/tags/<slug>.html`, «о проекте» `/about.html`, кнопка темы,
  `sitemap.xml` с hreflang.
- Счётчик: города включены (`CITY_STATS=1`), страна → города на `/map.html`,
  k-anonymity ≥ 3, бинарный кеш GeoIP.
- Безопасность: приватные ключи агента убраны из `/workspace` (симлинки на
  `/run/secrets/ssh`); FTP-пароль и токен Portainer ротированы 2026-12-03
  (передача через файл на Диске, проверено работой).
- Бэкапы: WAL checkpoint перед снимком, drill восстановления, GeoIP исключён из
  бэкапа (850 МБ сырья раздували архив), таймаут выгрузки 3600 с.
- Тесты: 74 проверки, после выкладки 73/74 (1 ручной todo).

## Открытые задачи

- Ротация FTP-пароля (владелец меняет в панели reg.ru, порядок —
  `docs/security.md`, «Как менять секреты»).
- Ротация API-токена Portainer: создание токена через API требует пароля,
  поэтому новый токен заводит владелец в UI и кладёт на Диск.
- Снимок Hostkey — запланирован на вечер 2026-12-04.
- Города: дождаться ≥ 3 посетителей из одного города и глазами проверить
  раскрытие страны.
- J-61: превью в Telegram. Внешний краулер (microlink) читает og-теги корректно;
  в Telegram карточка не появилась — проверить сообщение 477 в теме Test2 и
  сравнить с ручной отправкой ссылки.
- Дальше по вкусу: страницы автора/архива по месяцам, подписка на дайджест
  сервисом рассылки, вторая тема оформления.

## Правила

- Ветка `feat/...`; `main` не пушить. Conventional Commits, код и коммиты
  по-английски, документация по-русски.
- Вёрстку не менять: шапка, три колонки, календарь, карта, техданные, старт,
  related/share, тёмная тема, scroll-to-top, cache-busting, `translate="no"`.
  Любые изменения — аддитивные.
- Каждая новая страница и запись — RU **и** EN.
- Секреты не в чат и не в git; только файлы в `/opt/stacks/dsh/secrets`.
- Деплой журнала и портала — после зелёных тестов; стек счётчика, DNS, Kuma,
  секреты — только после явного «да».
- Один фикс = одно правило в `docs/`: чтобы найденное не пришлось находить снова.
- Тесты: новые ID в `journal/test-plan.json`, автоматические — в
  `scripts/journal-check.mjs`, браузерные — в Playwright-блок; после фичи полный
  прогон `scripts/journal-check.sh` + `scripts/journal-test.sh`, до выкладки —
  `scripts/journal-stage.sh`. Скриншоты — в `journal/test-artifacts/` (в git не
  коммитить).
- Инциденты — в `docs/incidents.md` и `journal/incidents.json`; закрывать только
  после факта.

## Как проверять себя

- `journal-check.sh` — HTTP/SEO/двуязычие/счётчик/безопасность.
- `journal-test.sh` — то же + Playwright (390/1024/1440, тёмная тема).
- `journal-stage.sh` — прогон по собранному `dist` до выкладки.
- `scripts/counter-test.sh` — герметичные тесты счётчика (23 проверки).
- `python3 infra/backup/test_offsite.py` — ротация архивов (7 проверок).

Отчёт в конце: что сделано, ссылки, тесты (pass/fail/todo), docs, коммиты,
риски и что осталось. Без секретов.
