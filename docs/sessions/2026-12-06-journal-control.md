# 2026-12-06 — контроль журнала и починка выпуска

Сессия: проверить, что за 4–6 декабря попало в посты, посмотреть журнал целиком,
тесты, GitHub и сущности; найденное — починить. Ветки: `fix/journal-release-flow`
(PR #98) и `docs/journal-objects` (этот файл). В `/workspace` не работали.

## Что проверено

- Сайт: 15 постов (15 EN-пар), фиды, sitemap (96 URL), OG-обложки, поиск, серии,
  карта, статус-виджет, счётчик.
- Тесты: `journal/test-status.json` — 74 проверки, **73 pass, 0 FAIL, 1 todo
  (J-61)**; быстрый прогон по живому сайту — те же 73/74; открытых находок 0.
- GitHub: `scripts/github-audit.mjs` — **9/9**; открытых PR 0; `main` 5/5;
  `/workspace` на `main`, чисто.
- Посты 4–6.12: сверены числа с `docs/incidents.md`, `docs/tgbridge-deploy-log.md`,
  `docs/recon/`, сессиями. Факты сходятся; в посты попало 5 крупных событий,
  4 сюжета остались за кадром (страж секретов, git reset, «Диспетчерская»,
  новый поток выпусков).

## Что исправлено

### PR #98 `fix/journal-release-flow`

1. **Авто-мерж journal.** `scripts/gh-pr.mjs` включал авто-мерж только для
   `docs/`/`chore/`, хотя GH-05 и `docs/github-rules.md` ждут его для
   `journal/`. Ветка `journal/2026-12-06-12` осталась бы без авто-мержа, дерево
   не убралось бы. Добавлен `journal` в regex; AGENTS, `docs/github-rules.md`,
   `docs/journal.md`, `docs/editorial.md` приведены к одному правилу.
2. **Дайджест.** В контейнере агента нет `python3`/`sudo` — шаг
   `sudo python3 journal/digest.py` из промта не работал. Добавлен
   `scripts/journal-digest.sh` (SSH на хост, как deploy/publish).
   `journal/digest.py` в воскресенье теперь собирает **завершившуюся** неделю
   (прошлое воскресенье — суббота), а не первый день новой; J-57 разрешает
   дату в день закрытия недели. 06.12 скрипт говорит «пропускаю» (неделя 1 уже
   была 03.12), 13.12 соберёт неделю 2.
3. **Очередь тем.** `journal/topics-backlog.md` — темы, которые не влезли в
   выпуск, с источниками и статусом; промт выпуска читает её, если свежих
   событий мало. Ничего не теряется.

Проверка: `scripts/journal-digest.sh --date 2026-12-06 --dry-run` →
«за неделю 2026-11-29 уже есть — пропускаю»; `--date 2026-12-13 --dry-run` →
черновик недели 2 (06–12.12); `journal-check --quick` — 73/74 без изменений;
`check-secrets.sh` — чисто.

### `docs/journal-objects`

- Реестр: добавлены `PR-22 /control.html`, `PR-23 /plugins.html`,
  `PR-24 /mobile.html`, `TM-04 stratum-antivirus-reminder.timer`,
  `PL-11 @stratum/control 0.4.1`, `PL-12 @stratum/approval-telegram 0.2.0`;
  PL-10 переведён в «установлен»; BT — 55 команд/1.7.3; DC-04 — 24 страницы;
  DC-05 — 55 команд; DC-07 — ADR 0001–0016.
- Дубль ADR: `0009-ask-recipes.md` → `0016-ask-recipes.md` (второй 0009 —
  `0009-journal-status-widget.md`, на него ссылается `docs/journal.md`).
- `docs/handover-journal.md`: убраны закрытые долги (FTP/Portainer), Hostkey —
  «не сделан», города — `CITY_STATS=0`, ADR до 0016.
- `docs/backlog.md`: города выключены (решение владельца), дата портала
  05.12 22:00; `docs/journal-deploy-log.md` — те же даты.
- Пост «Город видно, только если нас трое»: добавлено «Обновление 06.12» —
  слой сейчас выключен, «города скрыты» относится к флагу.
- `docs/portal-map.md` — три новые страницы и группы меню; `docs/inventory.md` —
  18 мониторов.

Проверка: `node scripts/recon-run.mjs --static` — 133 объекта, номера уникальны,
у каждого есть проверка.

## Что осталось

- J-61 закрыт 06.12: карточки в Telegram нет, владелец принял анонс с
  текстом и двумя ссылками; превью не требуется.
- Города включены 06.12 (`CITY_STATS=1`, PR #102); первый видимый — Москва (3).
- Снимок Hostkey — владелец в панели, агент рядом.
- Очередь тем: 6 строк ждут выпусков.

## Откат

- `fix/journal-release-flow` — `git revert` коммита PR #98; вернуть
  `scripts/gh-pr.mjs`, `journal/digest.py`, `journal-check.mjs`,
  `journal/test-plan.json`; удалить `scripts/journal-digest.sh`.
- `docs/journal-objects` — `git revert` squash-коммита; реестр/матрица вернутся
  к 03.12, ADR — к двум 0009.

## Итог

- PR #99 (`docs(journal): sync the object registry and the control notes`) влит
  squash-коммитом `8db535b`; PR #98 (`fix(journal): auto-merge journal PRs and run
  the digest via the host`) — `2953637`. `main` = `2953637`.
- Деревья `.worktrees/journal-fixes`, `.worktrees/journal-objects` и локальные
  ветки убраны; `.worktrees/journal-close` — этот файл — убирается после мержа.
- Проверено на `main`: `scripts/journal-digest.sh --date 2026-12-06 --dry-run` →
  «за неделю 2026-11-29 уже есть — пропускаю»; `recon-run --static` — 133 объекта,
  номера уникальны; `github-audit` — 9/9 (GH-07 видит два дерева других сессий,
  не наши); `check-secrets` — чисто.
- Выпуск 12:00 идёт уже по новому потоку: короткое дерево, `journal/` PR с
  авто-мержем, дайджест через `scripts/journal-digest.sh`. Сегодня дайджест
  пропускается, следующий — 13.12 за неделю 2.
