---
topic: Серверная локализация Диспетчерской, паритет ключей и E2.4.1
branch: docs/e6-26-close
worktree: .worktrees/e6-26-close
pr: #1183
status: выложено
state: archived
last-touched: 2026-12-22
date: 2026-12-22
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — в runtime-строках хоста Диспетчерской нет китайского, ru/en покрывают все ключи, тесты паритета зелёные, E2.4.1 подтверждён в одноразовом DSH
долгов заведено: 2 / в очереди: 2
---
# Серверная локализация Диспетчерской — 2026-12-22
## Цель и контракт
Добить языковой остаток Диспетчерской: перевести серверные строки хоста (`/sessions`, ошибки, health), закрепить тестом паритет ключей ru/en в обеих клиентских таблицах и локалях Spiral UI; подтвердить E2.4.1 в одноразовом профиле DSH. Функциональность и API не меняются.
## Сделано
- `infra/dsh-spiral-dispatcher/lib/index.js`: 192 китайские runtime-строки/шаблона переведены на русский (CLI, ошибки, health-отчёты, cleanup/generation); аудит AST: 0 runtime CJK-строк.
- Тесты: `dispatcher.test.mjs` проверяет паритет ключей ru/en в обоих словарях и отсутствие CJK в ru; `spiral-home.test.mjs` — паритет `locale/ru.json` ↔ `locale/en.json` и отсутствие CJK в ru.
- Версия `@stratum/spiral-dispatcher` 0.1.2; решения владельца записаны в `inbox/duty/ledger.md` (языконезависимость ядра, контент, автопилот снят с планов).
- E2.4.1 переподтверждён 22.12.2026 в одноразовом DSH 0.2.2-rc.5: allow → effect=true/journal=12; reject/cancel/timeout/none → effect=false/journal=6.
## Проверки
- `node --test infra/spiral-home/test/*.test.mjs infra/dsh-spiral-dispatcher/test/*.test.mjs` — 118/118; E2.4.1: `node scripts/e2-slice-probe.mjs allow|reject|cancel|timeout|none` — все 5 режимов прошли; live verify ok 22.12 06:56:23Z.
## Сомнения
Переведены runtime-строки, комментарии в host/client остаются на китайском (не видны пользователю). Другие локали Диспетчерской (ja/ko/fr/de/it/es/pt) по-прежнему имеют неполные ключи и падают в ru/en — это следующий международный шаг, не текущий регресс. Долги записаны в inbox/duty/ledger.md: P2 — языконезависимость ядра (тесты паритета ru/en уже есть), P3 — мультиязычный контент; автопилот снят с планов.
## Публикация
548e41f7
## Дифф
infra/dsh-spiral-dispatcher/{lib/index.js,package.json,CHANGELOG.md,test/*}; infra/spiral-home/test/spiral-home.test.mjs; docs/{history/2026-12-22-dispatcher-server-ru.md,portal/plugins.md,dsh-plugins.md,spiral-ui-plan.md,program/plan.json,sessions/*}; inbox/duty/ledger.md.
## Долги
- нет; проверено: агент 2026-12-22, тесты 118/118.
Простыми словами: в «Диспетчерской» переведены не только кнопки, но и серверные сообщения/ошибки; тест следит, чтобы русский и английский словари не разошлись, а в русском не было китайского.
Без ИИ: аудит строк и перевод — скриптом по таблице, тесты паритета — Node built-ins; ИИ — перевод формулировок и выбор ключей.
