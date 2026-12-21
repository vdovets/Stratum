# Spiral UI E6.13 шаг 2: персональный GenUI-тир сессии — 2026-12-21

## Что
- Новый плагин `@stratum/genui-session` 0.1.0 (`infra/dsh-genui-session/`): персональный GenUI-тир (`Off`/`Mini`/`Standard`/`Plus`/`inherit`) для выбранной сессии. Хук `system-prompt/assemble` подменяет/убирает секцию `genui:cards` только у сессии с override; рендерер `dsh-genui` и глобальный тир не меняются.
- Тексты трёх не-Off тиров извлекаются из установленного `dsh-genui` (вызов его `apply` с фиктивным контекстом); при недоступности `dsh-genui` остаётся глобальный тир, `Off` работает всегда. Субагенты наследуют тир родителя.
- Хранилище `var/spiral/genui-sessions.json`, аудит `var/spiral/genui-sessions.jsonl`; маршруты `GET /api/stratum-genui-session/state?session=<id>` и `POST /api/stratum-genui-session/set` (`{sessionId, mode, confirm:true}`).
- Spiral UI `0.10.4` (PR): в «Твики» — блок «GenUI-тир для сессии» (список сессий из `session/list`, кнопки тиров, подтверждение, предупреждение о сбросе prefix-кэша, сообщение об аудите).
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
