---
topic: Экспертный шлюз хотелок (R-28), токен-политика, аудит стеков
branch: feat/expert-gate-1218
worktree: .worktrees/expert-gate-1218
pr: —
status: в работе
date: 2026-12-18
guards: логик 13 (P1 3, P2 6, P3 4), навигатор 12 (P1 2, P2 7, P3 3), методист 15 (P1 3, P2 7, P3 5) — P1 исправлены; P2/P3 частично в бэклог
---
# Сессия 2026-12-18 — экспертный шлюз хотелок и токен-политика
## Цель и контракт
Цель: любая хотелка владельца — через экспертное заключение (агент + Интернет + 2 мнение) и единое решение; качество, а не количество; токены — бюджет, кэш, батчи; правило глобальное; аудит 23 групп/43 контейнеров — кластерами C1–C5, 2 мнение на кластер (не на контейнер).
## Сделано
- `docs/expert-gate.md`: R-28, уровни T1/T2/T3, детерминированные T3-триггеры (агент только повышает), ADR-lite, override владельца, токен-политика (кэш/TTL 60–90, батчи, резерв T3), иерархия T1/T2/T3, источники (AWS ADR, OpenRouter, Annie Duke) и 2 мнение.
- `scripts/idea-gate.mjs` + 11 тестов: классификатор, `--write`, `--check-file` (нельзя понизить T3→T1; T3 требует ссылки http(s), `verified:false`, файл `inbox/second-opinion-*.md`, `status: accepted|rejected|deferred`; T2-источники условны; T1 — короткое Решение с риском/откатом); пилот — `docs/decisions/2026-12-18-expert-gate.md`.
- `scripts/agents-global-sync.sh` + 7 тестов: непустой источник и 4 блока, уникальный бэкап, сохранение прав 600, `--check/--apply/--rollback`, fallback корня; глобальные правила — `docs/agents-global.md` (блок `expert-gate-rule` + обновлённое второе мнение), `AGENTS.md`, R-28 в реестре; MCP-first синхронизировано в скилле second-opinion, портале, agents-details, experience/registry.
- `docs/stack-audit.md` + `docs/reports/2026-12-18-stack-inventory.md`: 23 группы/43 running (сырой `docker ps/inspect`), кластеры C1–C5; C1 базово проверен 18.12, хвост C1 (ingress/x-ui/school/spiral/stub) — в C2/C4 без 2 мнения для T1; C2–C5 = 4 узких вопроса 2 мнения.
- 2 мнение по правилу: `inbox/second-opinion-2026-12-18-expert-gate.md` (sanitized, `verified:false`, sha256 в ADR); портал 1.45.34 подготовлен; живые контейнеры не менялись, pwm3 не трогал.
## Проверки
- `node --test scripts/idea-gate.test.mjs scripts/agents-global-sync.test.mjs` — 18/18; `bash -n`; `idea-gate --check-file docs/decisions/2026-12-18-expert-gate.md` — ok.
- `node scripts/rules-check.mjs` — 28 правил; `rules-map --check`; `admin-scripts-catalog` 48; `knowledge-map`, `inventory`, `scripts-catalog`, `sessions-index`; `links-check`, `check-secrets`, `agents-rule-guard`, `agents-diet` — чисто.
- `docker ps`/`docker inspect` (host, sudo) — 43 running, 23 группы; сеть/DNS 18.12: NPM 23/23, портал 6/6, proxy-net 11/11 live ok.
## Сомнения
- Приёмка: 0 вопросов, до кода; запрос владельца — глобальное правило, токен-бюджет, аудит всех стеков и 2 мнение по каждому.
- Буквальное «2 мнение по каждому контейнеру» = 43 запроса — отклонено как бюрократия/расход; принято по кластерам (4 вопроса C2–C5 + уже C1/R-28) с обоснованием в ADR.
- Бэклог (ledger): скрипт `stack-audit-inventory`, автопроверка дрейфа глобального AGENTS/PR-гейт `--check-file` для новых решений, чистка `active.md` (лимит ≤2 сессий); текущие сессии подхватят глобальное правило после рестарта.
## Публикация
нет
## Дифф
- `AGENTS.md`, `docs/agents-global.md`, `docs/expert-gate.md`, `docs/stack-audit.md`, `docs/reports/2026-12-18-stack-inventory.md`, `docs/decisions/TEMPLATE.md`, `docs/decisions/2026-12-18-expert-gate.md`, `docs/history/2026-12-18-expert-gate.md`, `scripts/idea-gate.*`, `scripts/agents-global-sync.*`, `.agents/skills/second-opinion/SKILL.md`, `docs/portal/second-opinion.md`, `docs/portal/rules.md`, `docs/portal/tools.md`, `docs/portal/build.py`, `docs/portal/CHANGELOG.md`, `docs/agents-details.md`, `docs/experience/registry.json`, `docs/rules/registry.json`, `docs/admin-scripts.md`, `.github/workflows/plugins-ci.yml`, `docs/knowledge-map.md`, `docs/scripts/registry.json`, `docs/recon/inventory*`, `docs/sessions/active.md`, карточка, ledger.
## Открыто
- долгов заведено: 3 (C2–C5/хвост C1; stack-audit-inventory; drift/PR-гейт/active cleanup) / в очереди: pwm3 end-to-end — после «да».
Без ИИ: `docker ps/inspect` → сырой снимок и матрица, классификация/валидация/тесты, синк с бэкапом, реестр/карты, проверки — скриптами; ИИ — синтез источников/2 мнения и формулировки правила.
Простыми словами: любая ваша хотелка теперь сначала получает заключение агента с фактами, рисками и альтернативами (T3 — ещё Интернет и второе мнение), и только потом работу; токены экономим уровнями, батчами и кэшем; все 43 контейнера разложены по 5 кластерам, 4 кластера ждут своих вопросов.
