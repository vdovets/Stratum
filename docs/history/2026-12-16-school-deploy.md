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
  хеш `/versions.html` `254cabfbdbcb…` (полный — в `<meta name=page-hash>`).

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
копируется как `/tmp/npm-cert.cjs`; сертификат выпущен вручную тем же скриптом
(вывод: certificate 23, host 24 ssl true). Скрипт поправлен в ветке.

## Откат

1. HTML: вернуть из `/opt/stacks/school/html.bak-<штамп>` (первый деплой —
   бэкапа ещё не было, откат = остановить стек).
2. Nginx: `/opt/stacks/school/nginx.conf.bak-<штамп>`.
3. Portainer: остановить/удалить стек `school`.
4. NPM: отключить host 24; DNS-запись убирает владелец.

## Связанные документы

- [docs/school.md](../school.md)
- [infra/school/README.md](../../infra/school/README.md)
- [docs/school.md → окно одобрения](../school.md) (`@stratum/control` 0.8.0 —
  после мержа обновить live-профиль и перезагрузить DSH).
