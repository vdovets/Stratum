# Задачи: реестр и статусы

Одна страница портала (`tasks.html`) и два файла данных:

| Файл | Кто пишет | Что внутри |
|---|---|---|
| `registry.json` | человек (агент) | состав: id, тема, расписание, команда, примечание |
| `status.json` | `scripts/tasks-report.mjs --write` | последний запуск и статус каждой задачи |
| `.cache/host-status.json` | `infra/tasks/tasks-status.py` (таймер на хосте) | статусы systemd-таймеров; в git не хранится, чтобы `/workspace` не был грязным. Деплой портала копирует снимок в дерево сборки (`scripts/deploy-tgbridge.sh`), иначе страница задач покажет «нет данных» |

`registry.json` — единственный источник состава: страница и отчёт читают его,
а не список в коде. Новая задача = строка здесь, в том же PR.

- `finance-prices` (ежедневно 08:10 МСК) — автообновление официальных прайсов (DeepSeek docs + OpenRouter models API): `node scripts/finance-prices-update.mjs --apply`; source/checkedAt/lastSuccessAt, при сбое — последний проверенный прайс и `var/finance/prices-update-status.json`.

## Как собрать

```sh
node scripts/tasks-report.mjs            # таблица в терминал
node scripts/tasks-report.mjs --write    # обновить status.json (портал)
```

Задачи DSH сопоставляются по теме сессии (префикс), поэтому в `registry.json`
поле `sessionTitle` — начало темы, как она пишется в журнале.

## Статусы systemd

На хосте таймер `tasks-status.timer` раз в 10 минут запускает
`infra/tasks/tasks-status.py`: читает `systemctl list-timers --output=json`
и `systemctl is-failed` для сервисов из реестра, пишет `.cache/host-status.json` (с 13.12 — вне git).
Без этого файла страница честно показывает «нет данных» — пустой статус
не выдаётся за «всё хорошо».

## Таймеры движка и реестра тем

На хосте ещё два самостоятельных таймера: `plane-engine.timer` (каждые 5 минут —
`plane-engine.mjs --apply`, объект TM-06) и `registry.timer` (каждые 5 минут —
снимок `inbox/registry/registry.json` для витрин реестра тем). Оба запускают
прогон в контейнере `dsh` через `docker exec`; логи — `/var/log/plane-engine.log`
и лог сервиса реестра. Проверка — `systemctl list-timers plane-engine.timer registry.timer`.

## Регламент без модели (этап 1)

Механические регламенты запускает systemd на хосте, а не сессия DSH:
`infra/reglament/run.sh` делает `docker exec` в `dsh` с `flock` от наложения и пишет
лог `/var/log/reglament-<id>.log`; при коде ≠ 0 — строка P2 в `inbox/duty/ledger.md`
(повторное падение, пока открытый долг этой задачи не закрыт, дублирует только
лог и журнал запусков, но не ledger; другой код — новая строка).
Юниты: `pr-behind.timer` (ежечасно :15), `plane-am.timer`, `plane-pm.timer`,
`audit.timer`, `host-pulse.timer`, `circle.timer`, `savings-weekly.timer` (Пн 09:15 — отчёт
«Сэкономлено»: письмо и тема Telegram; считает запуски из `inbox/reglament/runs.jsonl`,
расход — через `token-report`, оценку — по `docs/tasks/savings-baseline.json`),
`plane-reconcile.timer` (09:10 — сверка Plane ↔ DSH), `audit-snapshot.timer` (1-е число
10:00 — месячный снимок аудита в ветке `docs/audit-<YYYY-MM>` с PR) и `log-watch.timer`
(каждый час :25 — сторож логов: новые ошибки из `inbox/reglament/*`, пороги (`--threshold`, ≥3 сбоя/день или ≥2 при доле ≥50%) и diff с прошлым запуском (`state.lastSnapshot`), дедуп в `watch-state.json`, классы A/B/C по 0019 (C-секреты обезличиваются и не идут модели), история алертов `watch-history.jsonl`, top-3–5 похожих через memory-search и микровызов клерка —
OpenRouter, при отказе прямой ключ DeepSeek, затем локальный Ollama (`scripts/local-ai.mjs`, отключается `--no-local`), без ИИ сигналы всё равно уходят; норма — тишина,
сигнал — тема «Алерты» + `alert@stratum.is`; собственный лог `log-watch.log` не читается, иначе алерт порождает новый сигнал по кругу), `debt-sweep.timer` (вс 20:00 — сводка
открытых долгов из `inbox/duty/ledger.md` в `docs/backlog.md` разделом «Из регламента»,
PR; очередь не правится, перенесённое помнит `debt-sweep-state.json`; счёт открытых — через `scripts/lib/duty-ledger.mjs`: строка, закрытая ссылкой `(строка N)` или `(N/M/...): ЗАКРЫТО`, открытой не считается), `portal-pulse.timer`
(ежедневно 09:45 — пульс портала: прод 200/401, сборка = PAGES, links-check, возраст
глубокого прогона ≤8 дн.; state.json + PR; проблема — `[CORE-ALERT]` и долг),
`analytics-refresh.timer` (ежедневно 09:00 — `scripts/analytics.mjs` в коротком дереве; при
изменении снимка — patch-бамп версии портала, CHANGELOG, PR и деплой портала; без изменений — тишина),
`journal-polygon.timer` (01:00 и 13:00 — `scripts/journal-test.sh` в Playwright-контейнере:
`journal/test-status.json` + `test-findings.json` → PR и деплой портала; новые FAIL — находки, не чинятся),
`journal-slot-check.timer` (01:15 и 13:15 МСК, явно  в OnCalendar — сторож слотов 00:00/12:00: нет строки в editorial-log → причина из turn/end (402 QUOTA и др.), строка «пропуск» через PR и Telegram-алерт; установка/откат — `bash scripts/install-journal-slot-timer.sh --apply|--rollback <stamp>` с бэкапом и smoke, editorial-log читается из origin/main; 0 ИИ),
`first-runs-remind.timer` (одноразово 16.12 09:30 CET — напоминание без ИИ проверить первые
прогоны analytics-refresh и journal-polygon; тема «Хост» + `stratum@stratum.is`),
`github-cycle.timer` (ежедневно 09:30 — механическая часть GitHub-цикла: rules-check,
github-audit --tg, pr-update-all --apply, collab-metrics → письмо [GH]; предложения и
loop.md — суждение, не в таймере).  и откат — `cross-test.timer` (воскресенье 10:00 — recon-run --report + письмо + Telegram; диагноз/waivers — суждение). Установка и откат —
`infra/reglament/README.md`; после проверки соответствующие расписания DSH
снимаются (иначе двойная отправка в Telegram). В `registry.json` такие задачи —
`kind: "host"`, `unit` — имя таймера.

## Ограничение

Страница статическая: `status.json` обновляется при сборке портала. Если нужен
«живой» статус — это следующий шаг (маленький серверный эндпоинт), а не этот.

Примечание: `cross-test.timer` стоит на 08:00 по хосту (CET) = 10:00 МСК — как воскресный слот кросс-теста.
Примечание (16.12.2026): `agents-diet.timer` (Пн 10:00 МСК) запускает `scripts/agents-diet.mjs --mail --tg` — недельный страж размера `AGENTS.md` без ИИ (крупнейшие разделы, тренд, полный отчёт почтой SMTP, короткая строка в Telegram «Сэкономлено»; при раздутии — код 1 и долг).

Примечание (16.12.2026): `github-cycle.timer` стоит на 08:30 по хосту (CET) = 09:30 МСК — исходный слот GitHub-цикла.
Портал-цикл: `docs/recon/loop/PROMPT.md` теперь начинается с `bash scripts/portal-loop-facts.sh` (факты скриптом, ИИ — только диагноз).
Журнал: темы «Царство скриптов и математики» (часть 1 — регламент без ИИ, часть 2 — MCP-шлюз) и «Локальный ИИ на сервере» добавлены в `journal/topics-backlog.md`.


Примечание (16.12.2026, DMARC): разовая DSH-сессия 26.12 заменена systemd-таймером `dmarc.timer` (26.12 08:00 CET = 10:00 МСК)
→ `scripts/dmarc-run.sh` (поиск писем в ящике через MCP-шлюз → `scripts/dmarc-check.mjs` → письмо `[DMARC]`).
Расписание DSH `Проверить DMARC-отчёты stratum.is` снято; DNS не меняется без «да» владельца.
Тема в журнал: «Локальный ИИ на сервере» (в `journal/topics-backlog.md`, №92).

Примечание (16.12.2026): `token-tweaks-ab-remind.timer` (Пн 10:05 МСК) запускает `scripts/token-tweaks-ab-remind.mjs` — без ИИ, читает `token-tweaks-ab --json` и напоминает, когда после точки 16.12 13:00Z набрано ≥10 длинных сессий; Telegram «Хост» + `stratum@stratum.is`. Файлы и тесты готовы, установка таймера — после «да» и синхронизации /workspace.

## Plane: секреты и рестарт (17.12.2026)

- Ротация `POSTGRES_PASSWORD`/`RABBITMQ_DEFAULT_PASS` — `scripts/plane-secrets-rotate.mjs` (бэкап, проверка SCRAM, откат); `AMQP_URL` без литерального пароля.
- Политика `restart: unless-stopped` — в `infra/plane/docker-compose.yml`; живьём применяет `scripts/plane-restart-policy.mjs --apply` (бэкап, ожидание свежих контейнеров, проверка `/api/instances/`).
- Осталось: MinIO/AWS-ключи и beszel `KEY`/`TOKEN` — отдельным планом.

## Админ-страница портала (17.12.2026)

- `admin.html` (группа «Инфраструктура») показывает ОС/ядро, доступные apt-обновления и `unattended-upgrades`, Trivy/restore-drill, ufw/правила, fail2ban/auditd, systemd-таймеры и установленные скрипты.
- Данные пишет тот же host-сборщик `stratum-dispatcher-collect.timer` раз в 60 с в `/admin/status.json` (секретов нет); страница обновляется сама раз в 30 с.
- Автоматика сейчас: `unattended-upgrades` + apt-таймеры, `trivy-scan.timer` (еженедельно), `restore-drill.timer` (квартал), `audit.timer`, `stratum-backup.timer`, `stratum-dispatcher-collect/alerts`; ufw/fail2ban — активные службы со статичными правилами, полный `host-patch-upgrade.sh --apply` — по скрипту/запросу.

## Автоматика и firewall (17.12.2026, уточнение)

- Полное `apt upgrade` — ежемесячный таймер `stratum-host-patches.timer` (первое воскресенье 04:30, Persistent, бэкап в `/srv/stratum/volume/inbox/backups/*-host-patches`); **без авто-перезагрузки** — `reboot_required` показывает `admin.html` и шлёт алерт. Ставится `node scripts/deploy-host-patches.mjs --apply`.
- ufw: авто-применения правил **нет и не будет** — только вручную: проверить правила/доступ (SSH/HTTPS), затем применять; напоминание выведено на `admin.html`. `admin.html` также показывает сроки сертификатов (алерты `cert_expiring`/`cert_check_failed` при <14 дней/ошибке).

## Самообучение firewall (17.12.2026)

- Сборщик строит **только рекомендации** (0 ИИ, без авто-применения правил): сравнивает внешние слушающие порты и правила ufw, запоминает базовый набор портов (`firewall-baseline.json`), считает новые порты/порты без ALLOW/лишние правила и топ `UFW BLOCK` (последние 2000, внешние IP); алерты `fw_new_public_port`, `fw_port_without_rule` в общий поток.
- Порядок изменения правил прежний, ручной: правила → тест доступа (SSH/HTTPS) → применение. «Самообучение» — это накопление наблюдений и подсказок, а не автоматическая правка ufw.
- На `admin.html` также: NTP/часовой пояс, failed systemd units, needrestart-сервисы.

## Админ-страница: доступ, inode/SMART, тренды/SLO (17.12.2026)

- Кнопка **«Проверить доступ»** на `admin.html` — только обновляет live-статус (HTTPS-пробы core/agents/plane/infra + локальные TCP 2222/443), ничего не меняет.
- Добавлены inode `/`, блочные устройства, SMART (если установлен `smartctl`; сейчас не установлен), SLO/burn-rate по истории (цель 99.5%: health-контейнеры и HTTP agents/plane) и тренды 24ч (mem/swap/running/restarts).

## Служебные темы 1.33.6

- 511 «Алерт · срочно», 224 «Алерт · сводка», 510 «Информирования»; plane-engine/plane-reconcile и отчёты перенастроены на них.

## Утренний дайджест 05:00 МСК (17.12.2026)

- `scripts/dispatcher-digest.mjs` (0 ИИ) читает `.cache/dispatcher/status.json` и `admin-status.json`, собирает короткий дайджест (хост, apt, контейнеры, ресурсы/PSI/steal, SLO/burn, тренды 24ч, сертификаты, firewall-рекомендации, бэкапы, алерты), отправляет в Telegram (`docs/host/notify.json`) и почтой SMTP, пишет историю в `.cache/dispatcher/digest-history.jsonl` (последние 400 строк).
- Таймер `stratum-dispatcher-digest.timer`: ежедневно `02:00 UTC` (05:00 МСК), Persistent; сервис `docker exec dsh node /workspace/scripts/dispatcher-digest.mjs`. Установка/откат: `node scripts/deploy-digest.mjs --apply|--rollback|--status`; тест: `--test`; ручной сухой прогон: `node scripts/dispatcher-digest.mjs --dry`.

## 404-фильтр NPM и canary/smoke (17.12.2026)

- `scripts/npm-404-filter.sh` (0 ИИ, на хосте stratum): добавляет `map $request_uri $stratum_access_log` в `/data/nginx/custom/404-filter.conf` и `if=$stratum_access_log` к `access_log` прокси-хостов; известные scanner-пути (`wp-login.php`, `xmlrpc.php`, `.env`, `.git/`, `phpmyadmin`, `actuator`, …) не пишутся в access-логи, запросы не блокируются. Защита: бэкап `proxy_host`+`custom` → `nginx -t` → reload → авто-откат; режимы `--check|--apply|--status|--rollback|--smoke`.
- `scripts/canary-smoke.mjs` (0 ИИ): public-проверки (`agents/core/infra`, `plane /health`) + health прода/staging (`tgbridge`/`tgbridge-test`); staging = tgbridge-test; exit 1 при FAIL.

## Ротации MinIO/AWS и beszel (17.12.2026)

- `scripts/plane-minio-rotate.mjs` (0 ИИ): `--plan|--check|--apply|--rollback <бэкап>` — ротирует `MINIO_ROOT_USER`/`MINIO_ROOT_PASSWORD`/`AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY`, заменяет литерал `MINIO_ROOT_USER` на `${MINIO_ROOT_USER}`; проверка S3 через `mc` внутри MinIO и API Plane; авто-откат; бэкап в `inbox/backups/<штамп>-plane-minio-rotate`.
- `scripts/beszel-key-rotate.mjs` (0 ИИ): `--plan|--check|--apply|--rollback <бэкап>` — генерирует новый SSH-ключ хаба, обновляет token в `fingerprints`, Portainer env, перезапускает hub/agent; проверка `token_matches/key_matches`, WebSocket/HTTP; бэкап ключа и БД; авто-откат.

## Trivy triage (17.12.2026)

- `scripts/trivy-triage.mjs` (0 ИИ, только чтение): читает `/var/lib/stratum/trivy-report.md` по SSH или `--file`, ранжирует по fixable, делит на custom/base/upstream/pinned-stable; `--json`, `--top N`. Живой разбор — `docs/reports/2026-12-17-trivy-triage.md`: 31 образ, fixable=2613; массовое обновление не применялось (нет подтверждённых безопасных stable-тегов для топа; base/custom — через пересборку и staging/canary).

## Бэкапы данных (C3 R-28, 18.12.2026)

Добавлены host-задачи реестра: `plane-db-dump` (таймер `plane-db-dump.timer`, 03:00 —
логический дамп Plane) и `plane-minio-mirror` (`plane-minio-mirror.timer`, 03:05 —
`mc mirror` бакета `uploads` + sha256). `restore-drill.timer` переведён на ежемесячный
(15-е 04:30) и проверяет восстановление Plane/BTC и MinIO. Установка/откат —
`bash scripts/install-plane-data-backup.sh --apply|--status|--rollback <бэкап>`;
подробности — `docs/backup-checks.md`.

## Страж счётчиков (21.12.2026)

`counters-guard.timer` (ежечасно :40) запускает `scripts/counters-guard.mjs --check --require-ledger`
через `infra/reglament/run.sh`: берёт `origin/main` в `.cache/reglament/guard`, читает живой
`inbox/duty/ledger.md` и проверяет: завершённые/пустые статусы не активны (`deriveState`),
`status.json` покрывает весь `registry.json`, портал читает ledger (а не `docs/backlog.md`),
выкладка передаёт ledger в сборку. Нарушение — `ERROR` в логе, `run.sh` заводит P2-долг;
установка/откат — `scripts/install-counters-guard-timer.sh --apply|--rollback <бэкап>|--status`.
В CI/PR без ledger страж не падает без `--require-ledger`; `pr-ready` включает шаг
«счётчики дел». `tasks-report.mjs --write` обновляет `status.json` после правки реестра.
