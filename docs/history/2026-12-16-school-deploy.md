# Выкладка школы ИТ Stratum — 2026-12-16

## Что выложено

- Сайт **`https://ai-school.offlinenet.io/`** — статическая школа (блок 1:
  3 урока + экзамен, прогресс/бейджи/экспорт в браузере, PWA, `/versions.html`).
- Стек `school` в Portainer (id 22), контейнер `school` (nginx:1.27-alpine),
  html из `/opt/stacks/school/html`, конфиг `/opt/stacks/school/nginx.conf`.
- NPM host **24** → `http://school:80`, Access List `Stratum_admin` (id 1),
  сертификат Let's Encrypt **23** (до 2027-03-16), SSL forced.
- DNS `ai-school.offlinenet.io` A → `82.23.177.216` (запись создана владельцем).
- Коммит сборки: `32433f9d` (ветка `feat/school-1`), версия школы 0.1.0,
  хеш `/versions.html` `9b49f47c4557…` (полный — в `<meta name=page-hash>`); повторная выкладка после ревью — коммит `b0856416`.

## Где видно

- `https://ai-school.offlinenet.io/` — при запросе без входа отвечает **401
  Basic Auth** (Access List `Stratum_admin`), это подтверждает закрытость.
- `http://ai-school.offlinenet.io/` → 301 на HTTPS.
- Portainer → Stacks → `school`; NPM → Hosts → `ai-school.offlinenet.io` (id 24).
- Содержимое: `index.html`, `program.html`, 3 урока, `exams/exam-block-1.html`,
  `/versions.html`, `assets/`, `manifest.webmanifest`, `sw.js`.

## Как проверить

```sh
getent hosts ai-school.offlinenet.io
curl -sI https://ai-school.offlinenet.io/ | head -3        # HTTP/2 401 — закрыто
curl -sI http://ai-school.offlinenet.io/ | head -3         # 301 → https
sudo docker ps --filter name=school
sudo docker exec school ls /usr/share/nginx/html
```

Войти — через Access List (логин `Stratum_admin`), затем открыть главную:
«Начать» → урок 1, «Проверить ответы» → оценка, «Прогресс» — экспорт JSON.

## Что пошло не так

Первый запуск `deploy-school.sh`: `npm-cert.mjs` копировался в контейнер как
`.mjs`, а в Node 26 `.mjs` — ESM, `require` упал. Исправлено: в контейнер
копируется как `/tmp/npm-cert.cjs`; сертификат выпущен тем же скриптом
(certificate 23, host 24 ssl true).
Повторная выкладка после ревью (коммит `b0856416`): перед изменением создан
бэкап `/srv/stratum/volume/inbox/backups/20261216-144934-school/` —
`docker-compose.yml`, `nginx.conf`, `html/`, `env.names`, `profile.note`,
`rollback.sh`; стек обновлён (id 22), сайт 7 страниц + версии, HTTPS 401.
Первый деплой шёл в новый стек без прежнего состояния (бэкапить было нечего);
теперь у каждой следующей выкладки бэкап и `rollback.sh` — часть скрипта.
После повторной выкладки сайт отдавал 403 (`directory index ... forbidden`):
контейнер держал bind-mount на старый inode каталога, потому что скрипт делал
`rm -rf html && mv html.new html`. Контейнер `school` перезапущен 16.12 — он
снова видит новый каталог; `scripts/deploy-school.sh` теперь обновляет содержимое
`/opt/stacks/school/html` на месте (inode сохраняется) и не ломает mount.
После мержа PR #917 `@stratum/control` в live-профиле — 0.8.0 (plugin-ready в
аудите), DSH перезапущен 16.12; портал 1.42.8 выложен тегом `portal-v1.42.8`.

## Откат

1. Безопасный откат: `sudo /srv/stratum/volume/inbox/backups/<штамп>-school/rollback.sh`
   (вернёт html/nginx и перезапустит контейнер; compose лежит рядом для сверки).
2. Portainer: остановить/удалить стек `school`.
3. NPM: отключить host 24; DNS-запись убирает владелец.

## Связанные документы

- [docs/school.md](../school.md)
- [infra/school/README.md](../../infra/school/README.md)
- [docs/school.md → окно одобрения](../school.md) (`@stratum/control` 0.8.0 —
  после мержа обновить live-профиль и перезагрузить DSH).
