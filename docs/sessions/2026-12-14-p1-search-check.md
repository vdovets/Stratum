---
topic: P1: факты, память, портал и лог бэкапа
branch: fix/backup-log-1
branches: [fix/journal-check-stale-1, feat/journal-tests-stale-1]
worktree: .worktrees/backup-log-1
pr: "#728 влит b5da037; #734 (портал 1.30.2 + гейт) и #736 (лог бэкапа) открыты, ждут «да»"
prs: [728, 734, 736]
status: ждёт мержа
date: 2026-12-14
guards: логик 7, навигатор 13, методист 9
---
# Семь P1: факты, память, портал и лог бэкапа

## Цель и контракт
Цель: каждый из семи P1 закрыт фактом или строкой бэклога; проверки и бэкап оставляют след, а не полагаются на память.
Контракт: число — с командой и временем среза; непроверенное видно и в консоли, и на странице; причина сбоя — в файле и в Kuma.
План: #728 → страница портала (#734) → лог бэкапа (#736) → выкладка по «да» → стражи.

## Сделано
- #728 влит: `skip()` помечает `stale`; браузер стоит, прогон `--playwright` — `pass 74, fail 0, notRun 4`, J-52/J-53 зелёные (`journal/test-status.json`, срез 11:40 МСК); P1-6, P1-5, P1-2 (причина — `docs/offsite-backup.md` и память: токен Диска, 401), GEMINI (решением) закрыты; открыты два (Conduit, спор правил) и один переведён в P2.
- `feat/journal-tests-stale-1` (PR #734): `/journal-tests.html` показывает «в этом прогоне не проверялось: причина» и «не проверялось сейчас: N»; портал 1.30.2; `scripts/portal-sync.mjs` — область «проверки журнала» (тесты 16/16).
- `fix/backup-log-1` (PR #736): `stratum-backup.sh` пишет `/var/log/stratum-backup.log`, `backup-last-rc` и `backup-last-error`, строку — в Kuma; `docs/offsite-backup.md` и `docs/backup-checks.md`; `python3` P3 уточнён (есть через uv, не в PATH).

## Проверки
- `journal-check --playwright` 74/74; `test_portal.py /tmp/portal` зелёный; `portal-sync.test.mjs` 16/16; тесты бэкапа 6/6, 10/10, 23/23; `check-branch`, `links-check`, `check-secrets` чисто.

## Сомнения
- приёмка: 3 вопроса, после кода — записано задним числом, за «до» не выдаю.
- долгов заведено: 1 / в очередь: 1 (гейт «число с командой» — строка P2 в бэклоге); после мержа #736 переустановить скрипт на хосте.
- `Dockerfile`-вариант браузера в `dsh` откатил: постоянный путь уже есть — образ `journal-tests`.

## Публикация
нет

## Дифф
- `scripts/journal-check.mjs`, `journal/test-status.json`, `docs/journal-tests.md`, `docs/backlog.md`, `docs/portal/journal_tests.py`, `docs/portal/build.py`, `docs/portal/CHANGELOG.md`, `docs/portal/claims.json`, `scripts/portal-sync.mjs`, `infra/backup/stratum-backup.sh`, `docs/offsite-backup.md`, `docs/backup-checks.md`, карточка, `active.md`.

Простыми словами: честность проверок видна и на странице, причина сбоя бэкапа больше не теряется, а гейт не даст изменениям проверок пройти мимо портала.
