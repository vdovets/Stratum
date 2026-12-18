---
topic: Бэкап, память по смыслу, свежесть и Kuma
branch: fix/backup-memory-1
worktree: .worktrees/backup-memory-1
date: 2026-12-13
guards: логик 5, навигатор 3, методист 6
status: влито
---
# Сессия 2026-12-13 — бэкап на Диск, память по смыслу
## Цель и контракт
Цель: бэкап снова доезжает на Диск, память ищется по смыслу, свежесть и Kuma зелёные.
Контракт: `infra/backup` + `scripts/memory-search.mjs`; секреты только через `ask-secret`;
DNS, профиль, расписания и страницы портала не трогаем; портал — обход с причиной.
приёмка: 5 вопросов, до/после — `inbox/acceptance/2026-12-13-backup-memory.md`.
план: offsite → память → свежесть → Kuma → фрагменты → место → blocks → портал; всё done.
## Сделано
- Offsite: части 250 МБ + манифест последним, ротация комплектами; прогон 5 частей, 1131 МБ,
  `--verify` — 13 снимков; `check_space()` до выгрузки, 20 тестов.
- Свежесть: `max()` по снимкам, юнит → `/usr/local/bin`, установщик расписаний не трогает; 10 тестов.
- Память: фрагменты 1500 символов со строкой, `--query` топ-5; индекс 390 док / 2311 фрагментов.
- Kuma: `edit 14 --resend 1` (Resend = 1); журнал: `recall --blocks`, 7 тестов.

## Проверки
`test_offsite.py` 20/20; `test_freshness.py` 10/10; `memory-search` 9/9; `kuma-core` 6/6;
`recall` 7/7; `--verify` 13 снимков; `--bench` 5/5: 1,05 млн ток. против 2,2 тыс. (×477);
`links-check`, `check-branch`, `check-session-card` — чисто; портал — обход, причина в PR.

## Открыто
PR #552 ждёт мержа владельца (ветка трогает `infra/`); после мержа — уборка дерева и ветки.
## Дифф
`infra/backup/{stratum-offsite.py,test_offsite.py,backup-freshness.sh,.service,test_freshness.py}`,
`scripts/{memory-search.mjs,memory-search.test.mjs,install-backup-freshness.sh,kuma-monitor.mjs,
lib/kuma-monitor-core.mjs,kuma-monitor-core.test.mjs,recall.mjs,recall.test.mjs}`,
`docs/{offsite-backup,memory-search,recall,backlog,recon/*,knowledge-map,decisions/0020}.md`, `.gitignore`.

## Сомнения
Фрагментный индекс стоил ~2,3 ч CPU; дальше инкрементально. Комплектов 7, место проверяется.
## Публикация
нет
Простыми словами: бэкап снова уезжает наружу частями с проверкой, память отвечает строкой, мониторы зелёные.
