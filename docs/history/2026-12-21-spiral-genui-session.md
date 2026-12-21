# Spiral UI E6.13 шаг 2: персональный GenUI-тир сессии — 2026-12-21

## Что
- Новый плагин `@stratum/genui-session` 0.1.0 (`infra/dsh-genui-session/`): персональный GenUI-тир (`Off`/`Mini`/`Standard`/`Plus`/`inherit`) для выбранной сессии. Хук `system-prompt/assemble` подменяет/убирает секцию `genui:cards` только у сессии с override; рендерер `dsh-genui` и глобальный тир не меняются.
- Тексты трёх не-Off тиров извлекаются из установленного `dsh-genui` (вызов его `apply` с фиктивным контекстом); при недоступности `dsh-genui` остаётся глобальный тир, `Off` работает всегда. Субагенты наследуют тир родителя.
- Хранилище `var/spiral/genui-sessions.json`, аудит `var/spiral/genui-sessions.jsonl`; маршруты `GET /api/stratum-genui-session/state?session=<id>` и `POST /api/stratum-genui-session/set` (`{sessionId, mode, confirm:true}`).
- Spiral UI `0.10.4` (в PR; в live с 21.12): в «Твики» — блок «GenUI-тир для сессии» (список сессий из `session/list`, кнопки тиров, подтверждение, предупреждение о сбросе prefix-кэша, сообщение об аудите).
- Установщик `scripts/dsh-genui-session-install.mjs` (`--plan`/`--status`/`--apply <stamp>`/`--rollback <stamp>`): бэкап `package.json`/`pnpm-lock.yaml`/`cordis.patch.yml`/симлинков, `dsh plugin --profile web add link:...`, dependency + `dsh.profile.bundles` + симлинк, проверка `dsh --profile web --dump-config`, авто-откат при сбое.

## Где видно
- Spiral UI → «Твики» → «GenUI-тир для сессии».
- API: `/api/stratum-genui-session/state`; `/api/stratum-genui-session/set` (нужен `confirm: true`).
- Статус плагина: `node scripts/dsh-genui-session-install.mjs --status`.

## Как проверить
- `node --test infra/dsh-genui-session/test/*.test.mjs` — 5/5; `node --test infra/spiral-home/test/*.test.mjs` — 90/90; `node --test scripts/dsh-genui-session-install.test.mjs` — 2/2.
- На живом DSH после выкладки: выбрать сессию и тир, подтвердить; `GET /api/stratum-genui-session/state` показывает override; аудит пишется; красное окно/карточки рендерятся как раньше (рендерер не менялся).

## Откат
- `node scripts/dsh-genui-session-install.mjs --rollback <stamp>` (бэкап `/srv/stratum/volume/inbox/backups/<stamp>-genui-session/`), затем рестарт DSH скриптом.
- Очистить персональные тиры: удалить `var/spiral/genui-sessions.json` (аудит остаётся).

## Выложено и проверено 21.12
- PR #1147 (squash `8d2d879f`); установлен `@stratum/genui-session` 0.1.0 (`node scripts/dsh-genui-session-install.mjs --apply 20261221-genui-session`, бэкап профиля `inbox/backups/20261221-genui-session-genui-session`; dependency `link:/workspace/infra/dsh-genui-session`, bundle да, симлинк да).
- Бэкап Spiral UI 0.10.3 — `.cache/backups/20261221-spiral-home-0104/spiral-home`; спираль 0.10.4 в live.
- Рестарт: `.cache/dsh-restart-0104-status.json` → `{"ok":true,"ts":"2026-12-21T15:18:53Z","version":"0.10.4","pub":"401"}`; `node .cache/verify-spiral-0104.mjs` → `verify ok { spiral: '0.10.4', genuiSession: '0.1.0', tiers: [38475,57982,73417], rules: 30, skills: 14, tasks: 35, watchdog: 0 }`.
- API: `/api/stratum-spiral-home/state` → 0.10.4; `/api/stratum-genui-session/state` → 200, version 0.1.0, modes off/mini/standard/plus; на тестовом id `verify-genui-session` прошли POST set `off` (from inherit), `standard` (from off), `inherit` (from standard); аудит в `var/spiral/genui-sessions.jsonl` (3 записи), после inherit хранилище пустое; `/noai/state` → ok, 0.2.2, window есть (хук red window работает).
- Рендерер `dsh-genui` не менялся; `--status` установщика: dependency link, bundle да, симлинк да.
- Откат: `node scripts/dsh-genui-session-install.mjs --rollback 20261221-genui-session` + Spiral UI из `.cache/backups/20261221-spiral-home-0104/spiral-home` + рестарт DSH скриптом.
