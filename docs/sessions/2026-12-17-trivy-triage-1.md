---
topic: Trivy triage fixable=2613
branch: feat/trivy-triage-1
worktree: .worktrees/trivy-triage-1
pr: —
status: в работе
date: 2026-12-17
guards: логик 1, навигатор 1, методист 1
---
# Сессия 2026-12-17 — Trivy triage
## Цель и контракт
Цель: разобрать fixable=2613 по образам и зафиксировать безопасный план обновлений.
Контракт: только чтение отчёта; 0 ИИ; классификация custom/base/pinned/upstream; без массового автообновления прод-образов; тесты/доки.
## Сделано
- `scripts/trivy-triage.mjs` (0 ИИ): читает `/var/lib/stratum/trivy-report.md` по SSH или `--file`, парсит таблицу, сортирует по fixable, делит образы на custom/base/pinned-stable/upstream, печатает топ/группы/план; `--json`, `--top N`.
- `scripts/trivy-triage.test.mjs` — 2/2.
- Живой разбор: 31 образ, 3362 HIGH/CRITICAL (74/3288), fixable=2613; топ: uptime-kuma 1123, NPM 351, code-server 151, postgres 98, nginx 80, stratum/dsh 76/54; группы upstream 1815, base 482, custom 190, pinned-stable 126.
- `docs/reports/2026-12-17-trivy-triage.md`, раздел в `docs/security.md`, строка в `docs/admin-scripts.md`, `docs/tasks/README.md`.
## Проверки
- `node --test scripts/trivy-triage.test.mjs` — 2/2; живой `--top 12` — ок; `check-secrets`, `links-check`, `releases --check`, `inventory --check`, `portal-sync --check`.
## Открыто
- Массовое обновление образов не выполнялось: NPM 2.17.1 и beszel 0.21.2 уже latest на Docker Hub, у uptime-kuma верхний тег 3.0.0-beta.4 (beta не ставим); base/custom требуют пересборки и staging/canary. Следующий шаг — обновление по одному с бэкапом и canary-smoke.
- 8443 — ручное решение владельца (TCP открыт, TLS www.microsoft.com, ufw ALLOW нет; не менялось).
- долгов заведено: 2 / в очередь: 1.
## Сомнения
- Fixable не равен «есть новый безопасный тег»: часть CVE уже исправлена в базовых пакетах, но образы upstream не пересобраны; поэтому автоматически обновлять образы без проверки новых тегов нельзя.
- приёмка: 0 вопросов, до кода; носитель /root/.dsh/attachments/v1/files/a1/a16e28369ed632c03769ad6e6091bc5ed2389f9107ac417cfc8d70f25ce65388/2026-12-17-server-industrial-standard.md (handoff 17.12).
## Публикация
нет
## Дифф
- `scripts/trivy-triage.mjs`, `.test.mjs`, `docs/reports/2026-12-17-trivy-triage.md`, `docs/security.md`, `docs/admin-scripts.md`, `docs/tasks/README.md`, карточка.
Простыми словами: Trivy-долг разобрали по образам и составили понятный порядок обновлений; массово ничего не обновляли, потому что безопасного нового стабильного тега для топа нет, а кастомные образы надо пересобирать.
