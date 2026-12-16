---
topic: Экономия токенов — хвост работ
branch: docs/handoff-ekonom-1216
worktree: .worktrees/handoff-ekonom-1216
prs: []
pr: —
status: ждёт ревью
date: 2026-12-16
guards: логик 6, навигатор 5, методист 3
---
# Переход: экономия токенов (2026-12-16)
## Цель и контракт
Цель: пресеты/ToolRestriction в Spiral Home, portal-loop и DMARC скриптами, ленивые скиллы; без потери скорости и качества. Контракт: каждый пункт с замером до/после и откатом; чужой active.md и профиль целиком не трогаем.
## План
1. Пресеты/ToolRestriction в Spiral Home — done (feat/token-presets-1216)
2. portal-loop (факты скриптом + мини-ИИ), DMARC скриптом — done (#885/#886)
3. Ленивые скиллы и токен-бюджет контекста — done (feat/token-presets-1216)
4. Портал: продуктовых правок нет, portal-sync зелёный — done
## Сделано
- MCP-шлюз `infra/spiral-home/gateway/index.mjs` (3 инструмента: 694 симв. ≈174 токена без префикса; 753/188 с префиксом `mcp__spiral_gateway__`): https://github.com/vdovets/Stratum/pull/872 , https://github.com/vdovets/Stratum/pull/873 ; включение за владельцем: сервис spiral-gateway + MCP-строки профиля + рестарт DSH, затем `node scripts/token-report.mjs --schema` (ожидание ~51,2k→174).
- AGENTS.md 55 127→14 360 байт (#865/#868/#878), принцип токена (#881), страж в `scripts/links-check.mjs` ≤16384 байт/160 строк, секция ≤2048, ≈токены bytes/3.8 (#882/#883).
- Таймеры: first-runs-remind (#864), github-cycle (#870), cross-test (#879) + 10:00 МСК (#880). Активных DSH-расписаний 4: журнал, portal-loop (вс 10:00 МСК), Спираль (вс 19:00 МСК), разовый DMARC 26.12.
- Ресёрч deferred: `docs/experiments/deferred-loading.md` (#874–#877): поддержан только Flash, производителя флага в ядре DSH нет; ~6,5–7k/запрос после правки ядра.
- 16.12: portal-loop и DMARC — скриптами (#885/#886); пресеты `admin`/`planner`/`developer` + вкладка «Твики → Пресеты» + ленивые скиллы и бюджет — в ветке `feat/token-presets-1216`.
## Проверки
- `check-session-card`, `sessions-index --check`, `inventory --check`, `links-check`, `portal-sync --check --base origin/main` (продуктовых правок нет) — чисто; `check-secrets.sh` — чисто.
## Открыто
- Включение патчей пресетов в профиль и рестарт DSH — владелец; живой замер `token-report --schema`.
- Deferred для Flash — ждёт решения владельца по ядру DSH; долг Gemini: `inbox/duty/ledger.md:310` (Portainer env + отзыв ключа).
- долгов заведено: 0 / в очередь: 0.
## Сомнения
- Оценка токенов AGENTS bytes/3.8 (±15%); цены пресетов — оценка по tool-catalog DSH.
- приёмка: 0 вопросов, до/после
## Публикация
нет
## Дифф
- docs/sessions/2026-12-16-ekonomiya-tokenov.md, docs/sessions/active.md, docs/recon/inventory.json
Простыми словами: записал короткий файл-переход, чтобы следующая сессия сразу продолжила с пресетов, скриптов портала и DMARC, не теряя уже сделанную экономию.
