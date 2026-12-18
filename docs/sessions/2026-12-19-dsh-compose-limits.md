---
topic: "pwm3-остаток п.1: лимиты стека dsh live→repo + тест"
branch: chore/dsh-compose-limits-1
branches: [chore/dsh-compose-limits-close]
worktree: .worktrees/dsh-compose-limits-1
pr: "#1069"
date: 2026-12-19
last-touched: 2026-12-19
status: влито
state: archived
session: session-e47c7959-63f3-498a-8e99-c6c529cb71bd
guards: логик 2, навигатор 3, методист 3
приёмка: 0 вопросов — задача владельца из промта следующей сессии 18.12
долгов заведено: 0 / в очередь: 0
---
# Сессия 2026-12-19 — pwm3-остаток п.1: лимиты compose live→repo
## Цель
Вернуть в `origin/main:infra/dsh/docker-compose.yml` лимиты и `NODE_OPTIONS` из живого стека pwm3; контракт: паритет с live, тест зелёный, PR влит, прод без «да» не трогаем.
## План
1. Preflight и live-экспорт — done
2. Compose live→repo — done
3. Тест паритета — done
4. Проверки, ревью, стражи, PR #1069 — done (влит squash 9681401d)
5. Портал: `docs/portal/tools.md` — лимиты стека dsh — done
## Сделано
- `infra/dsh/docker-compose.yml`: memory-index pids 1024/mem 1g/memswap 1536m/cpus 3; dsh mem_limit 6g + `NODE_OPTIONS 4096`; laptop-proxy, spiral-gateway pids 512/mem 256m/memswap 384m.
- `infra/dsh/test/compose.test.mjs` — 5 проверок паритета (лимиты + команды запуска); `docs/history/2026-12-19-dsh-compose-limits.md` — что/проверка/откат.
## Проверки
- `node --test infra/dsh/test/compose.test.mjs` — 5/5; `node scripts/portainer-stack.mjs export dsh` — live совпал; ревью: P1 (удалённый `command` laptop-proxy) исправлен.
## Дифф
- `infra/dsh/docker-compose.yml`, `infra/dsh/test/compose.test.mjs`, `docs/history/2026-12-19-dsh-compose-limits.md`, `docs/portal/tools.md`, `docs/portal/code-review.json`, карточка.
## Сомнения
- Нет: значения из live-экспорта, образ pwm3 уже в main; `command` laptop-proxy восстановлен и покрыт тестом.
## Открыто
- Выкладка портала — только после «да»; push/PR/уборка — done.
## Публикация
9681401d
## Долги
- нет — проверено: сессия 2026-12-19, live-экспорт Portainer и тест паритета.
Простыми словами: лимиты памяти, процессов и CPU, уже живущие в контейнере, теперь записаны и в репозиторий с тестом, чтобы выкладка из репо их не потеряла.
