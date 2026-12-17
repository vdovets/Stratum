# Дайджест 05:00 МСК и runbook’и инцидентов (17.12.2026)

Основание: владелец — «делаем» по списку долгов. PR
[#1013](https://github.com/vdovets/Stratum/pull/1013) (merge `da8ba3ca`) и
фикс [#1014](https://github.com/vdovets/Stratum/pull/1014) (merge `0ba2b51e`).

## Что сделано

- `scripts/dispatcher-digest.mjs` (0 ИИ): дайджест из `status.json` и
  `admin-status.json` (хост, apt, контейнеры, ресурсы/PSI/steal, SLO/burn,
  тренды 24ч, сертификаты, доступ, firewall-рекомендации, бэкапы, алерты);
  отправка в Telegram (тема «Хост») и почтой SMTP; история
  `.cache/dispatcher/digest-history.jsonl` (последние 400 строк).
- `scripts/deploy-digest.mjs`: `stratum-dispatcher-digest.timer` —
  ежедневно **02:00 UTC = 05:00 МСК**, `Persistent=true`; сервис
  `docker exec dsh node /workspace/.cache/dispatcher/dispatcher-digest.mjs`;
  скрипт и `lib/smtp.mjs` копируются в `.cache/dispatcher` (не зависят от
  устаревшего `/workspace` main); бэкап/`--rollback`/`--status`/`--test`.
- `docs/runbook.md`: раздел «Инциденты: быстрые runbook’и» — диск/inode,
  сертификат, контейнер/OOM, доступ/8443, молчание сборщика/таймеров.
- `docs/tasks/registry.json` + `docs/tasks/README.md`: задача
  `dispatcher-digest`.
- Первый запуск упал: `ROOT` оказался `.cache` и не нашёл `status.json`;
  исправлено `findRoot`/`DISPATCHER_WORKSPACE` (PR #1014).

## Живая проверка (17.12 ~19:35 МСК)

- `systemctl is-active stratum-dispatcher-digest.timer` → **active**;
  next: `Fri 2026-12-18 03:00:00 CET` = `02:00 UTC` = **05:00 МСК**.
- `deploy-digest.mjs --test`: сервис `success`, Telegram **отправлено**,
  почта `stratum@stratum.is` **отправлено**; история: `sent {tg:true,mail:true}`;
  последняя запись `ts_msk=2026-12-17 19:34:09 MSK` (плановый запуск — 05:00).
- Дайджест содержит: SLO health 99.819% (burn 0.36), HTTP 100% (burn 0),
  тренды mem 4.37→5.14 GiB, swap 0.6→3.04 GiB, firewall 8443 без ALLOW
  (рекомендации, авто-применение выключено), бэкап `last_rc=0`.
- Бэкап установки: `/root/stratum-opt-backup/dispatcher-digest-2026-12-17T1634`.

## Откат

`node scripts/deploy-digest.mjs --rollback` (в dsh; снимает таймер/сервис из
backup и делает `daemon-reload`). Файлы в `.cache/dispatcher` можно удалить
после отката.

## Осталось

404-фильтр сканеров, staging/canary + smoke, ротации MinIO/AWS и beszel,
Trivy `fixable=2613`; 8443 — ручное решение владельца (факт: TCP открыт,
TLS `www.microsoft.com`, ufw ALLOW нет; не менялось).
