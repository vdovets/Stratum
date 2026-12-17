# Выкладка Школы ИТ 0.2.0 и портала — 2026-12-17

## Что выложено

- **`https://ai-school.offlinenet.io/`** — статическая Школа ИТ **0.2.0**:
  области и сквозные слои, `/english.html`, английские слова с фразами в трёх
  уроках, мини-блоки понятий, свёрнутые EN/код/команды/безопасность/источники,
  `/versions.html` со всеми страницами. Сборка — из коммита `f8afe0fe` (содержимое
  совпадает с squash-мержем PR [#1029](https://github.com/vdovets/Stratum/pull/1029)
  `f2b31a4e`), 8 страниц.
- Стек `school` в Portainer (id 22) и NPM-хост 24
  `ai-school.offlinenet.io` → `http://school:80`, Access List `Stratum_admin` (id 1),
  сертификат 23 до 2027-03-16.
- Бэкап перед выкладкой: `/srv/stratum/volume/inbox/backups/20261217-173653-school/`
  (`html/`, `nginx.conf`, `docker-compose.yml`, `env.names`, `profile.note`, `rollback.sh`).
- **Портал `core.offlinenet.io`**: тег `portal-v1.45.22` на коммите `0fc0b348`
  (включает `f2b31a4e` и исправление таблицы админ-скриптов из PR
  [#1030](https://github.com/vdovets/Stratum/pull/1030)); страница «Плагины»
  содержит раздел «Школа ИТ 0.2.0: области, английский и синтаксис».
  Повторная выкладка через `deploy-tgbridge.sh --portal-only` не потребовалась:
  версия уже выложена; PR [#1031](https://github.com/vdovets/Stratum/pull/1031)
  добавил карточку, историю релиза и инвентарь.

## Где видно

- `https://ai-school.offlinenet.io/` — закрыто Access List: без входа HTTP 401
  (это норма); после входа — главная, `/program.html` (области и блоки 2–8),
  `/english.html` (`execute`, `redirect`, `permission`), уроки с `english-fold`.
- В контейнере `school`: `/usr/share/nginx/html/english.html`,
  `/usr/share/nginx/html/lessons/lesson-01-command.html` с `english-fold`.
- На хосте: `/opt/stacks/portal/html/plugins.html` содержит строку
  «Школа ИТ 0.2.0»; `/opt/stacks/school/html/` обновлён 17.12.
- Portainer → Stacks → `school` (id 22); NPM → Hosts → `ai-school.offlinenet.io`
  (id 24); резервные копии `html.bak-20261217-173653` в `/opt/stacks/school/`.

## Проверки

```sh
curl -sI https://ai-school.offlinenet.io/ | head -3          # 401 — закрыто
node --test infra/school/test/school.test.mjs                 # 13/13
ssh ... 'sudo docker exec school wget -qO- http://127.0.0.1/english.html | grep -c "Английский для кода"'
ssh ... 'sudo grep -c "Школа ИТ 0.2.0" /opt/stacks/portal/html/plugins.html'
node scripts/maps-sync.mjs --check                            # 4/4 ok
```

Факт: `school_status:4`, `english_status:1`, `lesson_fold:1`,
`portal_school:1`; внешний `https://ai-school.offlinenet.io/` — HTTP 401.
После PR #1029 тесты `13/13`; `maps-sync --check` — 4/4; `inventory --check`,
`links-check`, `check-secrets`, `code-review-loop --check` — зелёные.

## Что было не так

- Выкладка портала сначала падала на `maps-sync`: коммит PR
  [#1028](https://github.com/vdovets/Stratum/pull/1028) добавил строку Trivy и
  случайно вернул неэкранированные `|` в строках Plane MinIO/AWS и Beszel.
  PR [#1030](https://github.com/vdovets/Stratum/pull/1030) и
  [#1031](https://github.com/vdovets/Stratum/pull/1031) восстановили `\|` и
  пересобрали карты; PR #1031 также обновил `releases.json` и инвентарь.
- `portal-v1.45.22` уже был поставлен на `0fc0b348`, поэтому скрипт
  `deploy-tgbridge.sh --portal-only` штатно сказал «версия уже выложена»;
  страница Школы уже входила в этот тег, что проверено на хосте.
- Школа выложена штатным `bash scripts/deploy-school.sh`; перезапуск контейнера
  не потребовался, каталог `html` обновлён на месте (inode сохранён).

## Откат

1. Школа: `sudo /srv/stratum/volume/inbox/backups/20261217-173653-school/rollback.sh`
   (вернёт html/nginx и перезапустит контейнер); альтернатива — Portainer:
   остановить стек `school`, NPM: отключить host 24.
2. Портал: предыдущий бэкап `/opt/stacks/portal/html.bak-*` (взять ближайший до
   выкладки 17.12) или выкладка предыдущего коммита по регламенту;
   проверить `https://core.offlinenet.io/plugins.html`.
3. Коммиты: `git revert f2b31a4e` для Школы; портальный тег `portal-v1.45.22`
   не удалять без согласования — он отмечает уже выложенный коммит.

## Связанные документы

- [docs/school.md](../school.md)
- [docs/school-schedule.md](../school-schedule.md)
- [infra/school/README.md](../../infra/school/README.md)
- [инструкция по порталу](../portal/README.md)
