---
topic: Spiral UI E6.13 шаг 2: персональный GenUI-тир сессии
branch: docs/genui2-live-record-21
worktree: .worktrees/genui2-live-record
pr: #1147
status: выложено
state: archived
last-touched: 2026-12-21
date: 2026-12-21
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — E6.13 шаг 2 закрыт: 0.10.4 и @stratum/genui-session в live
долгов заведено: 1 / в очередь: 0
---
# Spiral UI E6.13 шаг 2 — 2026-12-21
## Цель и контракт
Добавить персональный GenUI-тир (Off/Mini/Standard/Plus/как глобально) для сессии отдельным плагином @stratum/genui-session без изменения рендерера dsh-genui; в Spiral UI — выбор сессии и тира, подтверждение, предупреждение о сбросе prefix-кэша, аудит; live — с бэкапом.
## План (статусы)
1. Плагин — сделан: `infra/dsh-genui-session` (индекс, cordis.patch.yml, package.json, CHANGELOG), хук `system-prompt/assemble`, извлечение текстов тиров из dsh-genui с fallback, `var/spiral/genui-sessions.json`, аудит `genui-sessions.jsonl`, маршруты `/api/stratum-genui-session/{state,set}` (`confirm: true`); 5 тестов.
2. Spiral UI 0.10.4 — сделан: «Твики» → «GenUI-тир для сессии» (сессии из session/list, Off/Mini/Standard/Plus/Как глобально, подтверждение, предупреждение о кэше); 90/90 тестов.
3. Установщик — сделан: `scripts/dsh-genui-session-install.mjs` (бэкап → `dsh plugin add link` → dependency+bundles+симлинк → dump-config → авто-откат); тест 2/2.
4. Live — сделано 21.12: PR https://github.com/vdovets/Stratum/pull/1147 (squash 8d2d879f); `--apply 20261221-genui-session` rc=0 (бэкап профиля в журнале выкладки); Spiral 0.10.3 → бэкап `.cache/backups/20261221-spiral-home-0104/spiral-home`, 0.10.4 в live; рестарт verify ok (`ok:true, version 0.10.4, pub 401, ts 15:18:53Z`).
5. Живая проверка — `/state` 0.10.4; `/api/stratum-genui-session/state` 200 (0.1.0, modes off/mini/standard/plus); set на тестовом id: off из inherit, standard из off, inherit из standard; аудит 3 записи, хранилище после inherit пустое; `/noai/state` 0.2.2 window есть; тиры извлечены (38475/57982/73417); рендерер не тронут.
6. Следующий шаг — E6.14 MCP-шлюз, пресеты и тумблеры (план обновлён: current E6.14, next E6.15).
7. Итог сессии: ИИ/математика — персональный тир, извлечение текстов, подтверждение/аудит; без ИИ тесты и выкладка.
8. Портал: docs/portal/plugins.md — 0.10.4 live + @stratum/genui-session live; portal-sync --check.
## Проверки
`node .cache/verify-spiral-0104.mjs` ok; `node --test infra/spiral-home/test/*.test.mjs` 90/90; `infra/dsh-genui-session/test` 5/5; `scripts/dsh-genui-session-install.test.mjs` 2/2; `plugin-versions --check` ок; check-session-card/sessions-index/inventory/portal-sync/counters-guard — зелёные; точка сборки: инвентарь и индекс пересобраны.
## Сомнения
Тексты тиров извлекаются из внутреннего apply `dsh-genui` (P3 в бэклоге; при сбое глобальный тир, Off работает всегда); рендерер не тронут; откат — `--rollback 20261221-genui-session` и Spiral из бэкапа + рестарт.
## Публикация
8d2d879f
## Дифф
`infra/dsh-genui-session/*`, `infra/spiral-home/*` (0.10.4), `scripts/dsh-genui-session-install.{mjs,test.mjs}`, docs/portal/plugins.md, docs/dsh-plugins.md, docs/history/2026-12-21-spiral-genui-session.md, docs/program/plan.json.
## Долги
- решён: E6.13 шаг 2 — PR https://github.com/vdovets/Stratum/pull/1147 (merge 8d2d879f), live 0.10.4 + @stratum/genui-session; проверено 2026-12-21 (docs/history/2026-12-21-spiral-genui-session.md).
- решён: установка плагина — `--apply 20261221-genui-session`, dependency/bundle/симлинк да; проверено 2026-12-21 (docs/history/2026-12-21-spiral-genui-session.md).
Простыми словами: E6.13 шаг 2 закрыт — у сессии теперь свой GenUI-тир в Spiral UI, плагин и 0.10.4 в live, проверено через API и аудит.
Без ИИ: тесты, установка, рестарт, verify, API-проверки, инвентарь и портал — скриптами; ИИ — только код хука, UI и тексты.
