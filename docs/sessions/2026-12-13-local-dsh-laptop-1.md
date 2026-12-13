---
topic: Локальный DSH на ноутбуке T490 — полигон и шаблон второго контура
branch: feat/dsh-laptop-1
worktree: .agents/worktrees/dsh-laptop-1
date: 2026-12-13
guards: логик 0, навигатор 0, методист 0
---
# Сессия 2026-12-13 — полигон на ноутбуке
## Цель и контракт
Цель: на T490 поднимается свой DSH — семь наших плагинов, короткие правила, портал и проверки; то же ставится на второй контур.
Контракт: WSL2; профиль `laptop` из шаблона `web`; пакеты `link:` на `infra/dsh-*`; портал отдаёт `/health`; прод, секреты и `ufw` не трогаются.
- приёмка: 6 вопросов, носитель — `inbox/acceptance/2026-12-13-dsh-laptop-1.md`, написаны после кода.
## План
1) каркас; 2) установщик, проверки, портал; 3) прогон в изолированном `DSH_HOME`; 4) документы и страница портала; 5) проверки и PR — done, кроме PR.
## Сделано
- `infra/dsh-laptop`: `setup.sh`, `cordis.patch.yml`, `patch-merge.mjs`, `check.mjs`, `portal/` (страница, `/health`, start/stop), `AGENTS.laptop.md` (66 строк), README, DETAIL; 25 тестов.
- `docs/local-dsh-laptop.md`, раздел «Полигон на ноутбуке» в `docs/portal/plugins.md`, область `infra/dsh-laptop/` в `portal-sync.mjs`, DC-87, журнал выкладки, бэклог.
## Проверки
- `setup.sh` в изолированном `DSH_HOME`: 7 `link:`, слой записан, `--dump-config` 7 строк, повтор идемпотентен.
- `dsh --profile laptop` на `127.0.0.1:3999`: `/` 401; manifest, `sw.js`, favicon, icon-192 — 200; `plugin-ready 0.7.1` в аудите.
- `check.mjs` — 4/6 (Ollama в песочнице нет, preflight до коммита), портал `/` 200 и `/health` 503 с причиной; 25/25 тестов.
## Открыто
- Живой прогон на T490 — 6 вопросов приёмки за владельцем; `plane-mcp` и запись тегов — P3.
## Сомнения
- WSL2 вместо native Windows — цена (адрес Ollama, второй слой ОС); обратный путь — P3.
- `stratum-mcp` без токена шумит при подключении, старт не валит (`failOnStartupError: false`).
## Публикация
нет
## Дифф
- `infra/dsh-laptop/**`, `scripts/portal-sync.mjs`, `docs/local-dsh-laptop.md`, `docs/portal/plugins.md`,
  `docs/recon/registry.md`, `docs/backlog.md`, `docs/history/dsh-laptop-2026-12-13.md`, эта карточка, `active.md`.

Простыми словами: ноутбук получил свой маленький DSH с нашими плагинами и страницей «всё ли живо», а тот же комплект ставится на второй сервер одной строкой.
