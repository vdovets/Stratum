# Регламент без модели: отчёт «Сэкономлено» и волна 2 (2026-12-16)

## Что влито

- PR #848 — недельный отчёт «Сэкономлено»: scripts/savings-report.mjs (тесты 7/7),
  infra/reglament/savings-weekly.{service,timer}, журнал запусков
  inbox/reglament/runs.jsonl в run.sh, тема Telegram «Сэкономлено» (thread 15612,
  docs/savings/notify.json), базовый замер docs/tasks/savings-baseline.json.
  Squash-коммит d5a6762.
- PR #849 — волна 2 (часть 1): plane-reconcile.{service,timer} (09:10) и
  audit-snapshot.{service,timer} (1-е 10:00) + scripts/audit-snapshot-run.sh
  (дерево от origin/main, снимок, ветка docs/audit-<YYYY-MM>, PR).
- Профиль: убран дубль llm-pi-ai (остался один блок — openrouter); бэкап
  /tmp/cordis.patch.yml.bak-2026-12-16-gemini-dup.
- Gemini: ключ/провайдер удалены живыми настройками и PR #845; долг на удаление
  GEMINI_API_KEY из Portainer/env dsh и отзыв ключа в Google AI Studio — в
  inbox/duty/ledger.md (P2, 16.12).

## Что установлено на хост (16.12)

- savings-weekly.timer (Пн 09:15) — включён, смоук: Telegram message 15623 в теме
  «Сэкономлено», письмо на stratum@stratum.is ушло.
- plane-reconcile.timer (09:10) — включён, смоук: сообщение 15630 в тему 7450.
- audit-snapshot.timer (1-е 10:00) — включён; прогон не запускался (ждать 1-е число).
- Сняты DSH-расписания: «Сверка Plane ↔ DSH в тему «Планер · алерты»»
  (252fc5ae…) и «Снимок аудита за прошлый месяц» (c56d4207…).

## Как проверить

1. systemctl list-timers savings-weekly.timer plane-reconcile.timer audit-snapshot.timer
2. sudo systemctl start savings-weekly.service; tail -20 /var/log/reglament-savings-weekly.log
3. inbox/reglament/runs.jsonl — появляется по строке на запуск run.sh.
4. Тема Telegram «Сэкономлено»; письмо раз в неделю; отчёт считает оценку по
   базовому замеру (14 дн. до 16.12) и честно отмечает шум медианы дня.

## Осталось (следующая работа)

- Волна 2, часть 2: portal pulse, analytics refresh, debt-sweep, journal polygon
  (нужны обёртки с веткой/PR/деплоем; каждая — отдельным PR).
- Лог-сторож + эмбеддинги + клерк; страница портала «Движок и задачи» и статья
  в журнал; витрина «Сэкономлено» в Spiral UI (бриф уже с фичей H).
