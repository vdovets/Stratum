# Регламент без модели: systemd-таймеры (2026-12-15)

## Что влито

- PR #842 — `infra/reglament/`: `run.sh` + 6 юнитов (`pr-behind`, `plane-am`,
  `plane-pm`, `audit`, `host-pulse`, `circle`), реестр `docs/tasks/registry.json`
  переведён на `kind: host` + `unit`; добавлены `host-pulse` и `circle`.
  Коммиты: `d96d642` (squash PR #842), до него — `2e62dab`/`52a08ca` в ветке.
- PR #841 (модели/портал) — в `main` (`353d249`).
- `fix(portal-sync): register infra/reglament area` — часть PR #842:
  `scripts/portal-sync.mjs` знает область `инфра/reglament`, иначе CI `plugins`
  падал на тесте покрытия областей.
- `docs(tasks): describe reglament systemd timers` — часть PR #842: раздел в
  `docs/tasks/README.md` (портал: продуктовая правка требует страницы).

## Что установлено на хост (15.12)

- Юниты скопированы в `/etc/systemd/system/`, `daemon-reload`, включены 6 таймеров:
  `pr-behind.timer` (:15 ежечасно), `plane-am.timer` (08:00), `plane-pm.timer` (20:00),
  `audit.timer` (09:00), `host-pulse.timer` (07:30), `circle.timer` (Пн 09:00).
- Проверка: `systemctl list-timers` — все 6 в списке; смоук `systemctl start
  pr-behind.service` — код 0, лог `/var/log/reglament-pr-behind.log`:
  «PR behind с авто-мержем: 0 из 27 — нечего обновлять».
- Сняты 6 дублирующих расписаний DSH: «Догон behind PR с авто-мержем»,
  «Утренний дайджест Plane», «Вечерний дайджест Plane», «Ежедневная сводка аудита
  DSH», «Ночной пульс хоста», «Недельный отчёт «Круг»». Если бы остались — двойная
  отправка в Telegram.

## Грабли и цена

- Первый CI-прогон PR #842 упал на `plugins`: тест `portal-sync.test.mjs` требует,
  чтобы каждый каталог `infra/` принадлежал области в `AREAS`. Добавили
  `infra/reglament/` в «таймеры и панели».
- Второй прогон упал на `portal`: изменение области требует правки страницы портала.
  Добавили раздел в `docs/tasks/README.md` — это и документация, и требование гейта.
- Синхронизация `/workspace` с `origin/main` встретила незакоммиченную строку
  чужой сессии в `docs/sessions/active.md`: строка временно убрана в stash,
  после `pull --ff-only` возвращена, конфликт сведён с сохранением обеих строк.
  Чужую работу не потеряли; `main` остался с одной незакоммиченной строкой.

## Как проверить

1. `systemctl list-timers 'pr-behind.timer' 'plane-am.timer' 'plane-pm.timer'
   'audit.timer' 'host-pulse.timer' 'circle.timer'`.
2. `sudo systemctl start pr-behind.service && tail -5 /var/log/reglament-pr-behind.log`.
3. `schedule_list` в DSH: шести тем больше нет; остались журнал, GitHub-цикл,
   Спираль, кросс-тест, DMARC, аналитика, сверка Plane, полигон журнала, свод долгов,
   портал-цикл, снимок аудита.
4. Страница `tasks.html` после ближайшего деплоя портала покажет задачи с
   `kind: host` и их unit.

## Откат

`infra/reglament/README.md` § «Откат»: `systemctl disable --now ...`,
удалить юниты из `/etc/systemd/system/`, `daemon-reload`, вернуть расписания
в DSH через `schedule_create`. Удаление юнитов и возврат расписаний — сделать
обе операции вместе, иначе останется разрыв в отчётах.

## Что дальше

Волна 2 (скрипты с git/PR): `plane-reconcile`, `portal pulse`, `audit-snapshot`,
`analytics refresh`, `debt-sweep`, `journal polygon` — отдельными PR. Страница
«Сэкономлено» и журнальная статья — после волны 2, когда будет что считать.
