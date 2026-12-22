---
topic: Verify live сверяет установленные версии плагинов, а не только манифесты
branch: fix/verify-installed-version-44
worktree: .worktrees/verify-installed-44
pr: #1207
status: влито
state: archived
last-touched: 2026-12-22
date: 2026-12-22
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — verify-stratum-live сверяет /root/.dsh/plugins-live/{spiral-home,dsh-spiral-dispatcher}/package.json с infra; тест 3/3; live ok
долгов заведено: 0 / в очереди: 0
---
# Verify live-версий — 2026-12-22
## Цель и контракт
Ловить расхождение «main обновлён, live-процесс ещё старый»: каталог API v1 берёт версии из манифестов и этого не видит. Verify должен читать установленные пакеты в `plugins-live` и сверять с `infra/`.
## Сделано
- `scripts/verify-stratum-live.mjs`: `installedPluginVersion(dshHome, dir)` читает `/root/.dsh/plugins-live/<dir>/package.json` (или `DSH_HOME`), проверяет имя пакета и версию; в `verifyLive` — сравнение spiral-home и dsh-spiral-dispatcher с версиями `infra/`, ошибка при расхождении/отсутствии.
- `scripts/verify-stratum-live.test.mjs`: третий тест на `installedPluginVersion` (чтение 0.2.2, отсутствие -> throws); 3/3.
- Live-прогон 22.12: verify ok — spiral 0.14.0, plugin 0.2.2, apiPaths 7=expectedPaths 7; при этом DSH-процесс ещё на StartedAt 17:31:36Z (рестарт ждёт тишины), установленные пакеты уже 0.2.2.
- Доки: portal/plugins.md, plan, карточка.
## Сомнения
Проверяется установленный пакет, а не загруженная в память версия процесса; при рестарте guard/verify дополнительно проверяет API. Если DSH перезапустится позже, повторный verify обязателен.
## Проверки
- `node --test scripts/verify-stratum-live.test.mjs` — 3/3; `node scripts/verify-stratum-live.mjs` — verify ok (apiPaths 7=expectedPaths 7); `node scripts/pr-ready.mjs`, `check-secrets.sh` — чисто.
## Публикация
f7a02147
## Дифф
scripts/{verify-stratum-live.mjs,verify-stratum-live.test.mjs}; docs/{portal/plugins.md,program/plan.json,sessions/2026-12-22-verify-installed.md}.
## Долги
- нет; проверено: агент 2026-12-22, тесты 3/3 и live verify ok.
Простыми словами: live-проверка теперь смотрит, какая версия плагина реально установлена, а не только что написано в манифесте.
Без ИИ: код и проверки — скриптами; ИИ — только оформление.
