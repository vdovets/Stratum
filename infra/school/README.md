# Школа ИТ Stratum (`@stratum/school`)

Статическая закрытая школа: уроки, проверочные вопросы, оценки, бейджи, экзамен
блока и прогресс в браузере. Без ИИ и без сервера приложений. Сайт:
`https://ai-school.offlinenet.io/` (доступ — NPM Access List `Stratum_admin`, id 1).

## Что внутри

```
content/                     источник правды (JSON в git)
  blocks.json                курс, блоки, 2–3 урока, экзамен, бейджи, план блоков 2–8
  areas.json                 области и сквозные слои (безопасность, английский)
  english.json               банк слов: слово, перевод, фраза, перевод фразы, заметка
  concepts.json              банк понятий и синтаксиса: термин, простое объяснение, пример
  lessons/*.json             уроки: разделы, примеры, шпаргалка, вопросы; area, english, concepts, security, sources
  exams/*.json               экзамен блока: вопросы, порог, практика, бейдж
web/                         исходники статики
  styles.css                 общий стиль (светлый, без зависимостей)
  modules/progress.js        localStorage, оценки, бейджи, ошибки, экспорт/импорт
  modules/app.js             главная: прогресс, уровни, тетрадь ошибок, PWA, память свёрнутых блоков
  modules/quiz.js            проверка урока, оценка, сохранение прогресса
  modules/exam.js            экзамен блока, порог 70%, бейдж
  modules/app.js             главная: прогресс, уровни, тетрадь ошибок, PWA
build.mjs                    сборка в html/: страницы, хеши, /versions.html, PWA
test/school.test.mjs         тесты сборки, ссылок, PWA, хешей и логики прогресса
infra/school/nginx.conf      конфиг nginx (стек school)
infra/school/docker-compose.yml  стек school в Portainer
scripts/deploy-school.sh     сборка + выкладка + NPM-хост + сертификат
infra/school/rollback.sh     откат стека из каталога бэкапа
scripts/deploy-school.sh     перед изменением кладёт бэкап в /srv/stratum/volume/inbox/backups/<штамп>-school/
```

## Сборка и проверки

```sh
SCHOOL_OUT=/tmp/school SCHOOL_COMMIT=test node infra/school/build.mjs
node --test infra/school/test/school.test.mjs
```

В сборке: 3 урока блока 1, экзамен, главная, программа с областями, `/english.html`,
глоссарий из общего словаря, `/versions.html`, `manifest.webmanifest`, `sw.js`,
иконки (берутся из `infra/pwa/assets`). Версия программы — 0.2.0.
Каждая страница получает `<meta name="page-hash">` и хеш в подвале; хеш не
зависит от версии и коммита. `/versions.html` перечисляет все страницы, версию,
коммит, хеш и источник.

## Как добавить блок или урок

1. Урок — JSON в `content/lessons/` (id, block, order, area, title, minutes,
   summary, english, concepts, sections, quiz, security, sources). У quiz минимум
   2 варианта, `answer` — индекс правильного. `english` — id из `content/english.json`,
   `concepts` — непустой список id из `content/concepts.json`, `security` — поля
   what/risk/check/rollback, `sources` — файлы репозитория или внешние https-ссылки
   с лицензией и датой проверки.
2. Блок — в `content/blocks.json`: area, 2–3 урока, экзамен, бейдж. Плановые блоки
   тоже указывают область.
3. Экзамен — JSON в `content/exams/`.
4. Собрать, прогнать тесты и `bash scripts/check-secrets.sh`. Сборка упадёт, если
   урока нет, в блоке не 2–3 урока, ответ вне вариантов, нет области/английского
   слова/понятия/безопасности/источников, команда не найдена в общем словаре или
   файл-источник не существует.

## Деплой

```sh
bash scripts/deploy-school.sh            # html + nginx + Portainer + NPM + сертификат
bash scripts/deploy-school.sh --no-npm   # только сайт и стек
```

Доступ: NPM-хост `ai-school.offlinenet.io` → `school:80`, Access List
`Stratum_admin` (id 1), TLS Let's Encrypt. DNS — A-запись на `82.23.177.216`.
Откат: `sudo /srv/stratum/volume/inbox/backups/<штамп>-school/rollback.sh`
(вернёт html/nginx из каталога бэкапа и перезапустит контейнер); стек `school`
остановить в Portainer; NPM-хост отключить.

## Прогресс и «не терять ничего»

- Прогресс хранится в `localStorage` браузера (`stratum-school-progress-v1`):
  уроки (лучший %, оценка, попытки), экзамены, бейджи, тетрадь ошибок.
- Экспорт/импорт JSON на главной — чтобы перенести прогресс на другое
  устройство и не потерять при очистке браузера.
- Контент — только в git; сборка детерминированная; версии и хеши — как у портала.

## Будущее: выключатель школы

Школа закрыта и живёт отдельным стеком; отключение — остановка стека `school`
или снятие NPM-хоста. «Галка вкл/выкл» в интерфейсе — отдельная будущая фишка
(план: `docs/backlog.md`), локальный режим и доступ только у нас online.

## Связанные документы

- [docs/school.md](../../docs/school.md) — обзор для портала и карты знаний.
- [infra/command-dictionary](../command-dictionary/README.md) — общий словарь
  команд для окна одобрения и уроков.
- [infra/dsh-control](../dsh-control/README.md) — живое окно одобрения.
