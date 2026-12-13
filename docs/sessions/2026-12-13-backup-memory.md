---
topic: Бэкап, память по смыслу, свежесть и Kuma
branch: fix/backup-memory-1
worktree: .worktrees/backup-memory-1
date: 2026-12-13
guards: логик 5, навигатор 5, методист 4
---
# Сессия 2026-12-13 — бэкап на Диск, память по смыслу
## Цель и контракт
Цель: бэкап снова доезжает на Диск, память ищется по смыслу, свежесть и Kuma зелёные.
Контракт: `infra/backup` + `scripts/memory-search.mjs`; секреты только через `ask-secret`;
DNS, профиль, расписания и страницы портала не трогаем.
приёмка: 5 вопросов, до/после — `inbox/acceptance/2026-12-13-backup-memory.md`.

## Сделано
- Offsite: части по 250 МБ + манифест последним, ротация комплектами; прогон 13.12:
  5 частей, 1131 МБ (таймерный прогон), `--verify` сошёлся.
- Свежесть: `backup-freshness.sh` — `max()` по снимкам, юнит → `/usr/local/bin`,
  установщик `scripts/install-backup-freshness.sh`, 10 тестов.
- Память: `memory-search.mjs` — индекс по фрагментам 1500 символов со строкой, `--query` топ-5; `recall --blocks`; тесты.
- Kuma: `edit 14 --resend 1` — у «Бэкап restic» включён Resend (было «выкл»).

## Проверки
`test_offsite.py` 20/20; `test_freshness.py` 10/10; `memory-search.test.mjs` 9/9; `kuma-monitor-core.test.mjs` 6/6; `recall.test.mjs` 7/7; `--verify` — 13 снимков;
`--bench` 5/5: корпус ≈ 1,05 млн ток. против 2,2 тыс. в топ-5 (в ~477 раз меньше);
Kuma `status 14` и `status 28` — UP; `links-check` — чисто, `check-branch`, `check-session-card`.
## Дифф
`infra/backup/{stratum-offsite.py,test_offsite.py,backup-freshness.sh,.service,test_freshness.py}`,
`scripts/{memory-search.mjs,memory-search.test.mjs,install-backup-freshness.sh,kuma-monitor.mjs,
lib/kuma-monitor-core.mjs,kuma-monitor-core.test.mjs}`, `docs/{offsite-backup,memory-search,backlog,
recon/registry,recon/matrix,knowledge-map,decisions/0020-project-memory}.md`, `.gitignore`.

## Сомнения
- Фрагментный индекс стоил ~2,3 ч CPU; дальше — инкрементально, только изменённые файлы.
- Каждый прогон offsite создаёт новый комплект; старые живут 7 циклов.
- Диск: 3,56 из 112,7 ГБ; `check_space()` не даст выгрузить при нехватке места.

## Публикация
нет
Простыми словами: бэкап снова уезжает наружу частями с проверкой, память ищется по смыслу, мониторы говорят о свежести.
