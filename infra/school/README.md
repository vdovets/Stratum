# Школа ИТ Stratum (`@stratum/school`)

Статическая закрытая школа: уроки, проверочные вопросы, оценки, бейджи, экзамен
блока и прогресс в браузере. Без ИИ и без сервера приложений. Сайт:
`https://ai-school.offlinenet.io/` (доступ — NPM Access List `Stratum_admin`, id 1).

## Что внутри

```
content/                     источник правды (JSON в git)
  blocks.json                курс, блоки, 2–3 урока, экзамен, бейджи, план блоков 2–6
  lessons/*.json             уроки: разделы, примеры, шпаргалка, вопросы
  exams/*.json               экзамен блока: вопросы, порог, практика, бейдж
web/                         исходники статики
  styles.css                 общий стиль (светлый, без зависимостей)
  modules/progress.js        localStorage, оценки, бейджи, ошибки, экспорт/импорт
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

В сборке: 3 урока блока 1, экзамен, главная, программа, глоссарий из общего словаря, `/versions.html`,
`manifest.webmanifest`, `sw.js`, иконки (берутся из `infra/pwa/assets`).
Каждая страница получает `<meta name="page-hash">` и хеш в подвале; хеш не
зависит от версии и коммита. `/versions.html` перечисляет все страницы, версию,
коммит, хеш и источник.

## Как добавить блок или урок

1. Урок — JSON в `content/lessons/` (id, block, order, title, minutes, summary,
   sections, quiz; у quiz минимум 2 варианта, `answer` — индекс правильного).
2. Блок — в `content/blocks.json`: 2–3 урока, экзамен, бейдж.
3. Экзамен — JSON в `content/exams/`.
4. Собрать и прогнать тесты. Сборка упадёт, если урока нет, в блоке не 2–3
   урока, ответ вне вариантов или хеш не сошёлся.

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
