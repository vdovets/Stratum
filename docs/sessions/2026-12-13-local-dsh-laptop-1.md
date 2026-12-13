---
topic: Локальный DSH на ноутбуке T490 — полигон и шаблон второго контура
branch: feat/dsh-laptop-1
worktree: .agents/worktrees/dsh-laptop-1
date: 2026-12-13
status: влито
pr: "#655"
guards: логик 10, навигатор 10, методист 6
---
# Сессия 2026-12-13 — полигон на ноутбуке
## Цель и контракт
Цель: на T490 поднимается свой DSH — семь наших плагинов, короткие правила, портал и проверки; то же ставится на второй контур.
Контракт: WSL2; профиль `laptop` из шаблона `web`; пакеты `link:` на `infra/dsh-*`; портал отдаёт `/health`; прод, секреты и `ufw` не трогаются.
- приёмка: 6 вопросов, носитель — `inbox/acceptance/2026-12-13-dsh-laptop-1.md`, написаны после кода.
## План
1) каркас; 2) установщик, проверки, портал; 3) прогон в изолированном `DSH_HOME`; 4) документы и страница портала; 5) проверки и PR — done, кроме PR.
## Сделано
- `infra/dsh-laptop`: `setup.sh`, `cordis.patch.yml`, `patch-merge.mjs`, `check.mjs`, `portal/` (страница, `/health`, start/stop), `AGENTS.laptop.md` (67 строк), README, DETAIL; 26 тестов.
- `docs/local-dsh-laptop.md`, раздел «Полигон на ноутбуке» в `docs/portal/plugins.md`, область `infra/dsh-laptop/` в `portal-sync.mjs`, DC-90, журнал выкладки, бэклог.
## Проверки
- `setup.sh` в изолированном `DSH_HOME`: 7 `link:`, слой записан, 7 строк полигона в `--dump-config`, повтор идемпотентен.
- `dsh --profile laptop` на `127.0.0.1:3999` (`--dsh http://127.0.0.1:3999`, не 3080): `/` 401; manifest, `sw.js`, favicon, icon-192 — 200; `plugin-ready 0.7.1` в аудите.
- `DSH_HOME=/workspace/.tmp/lh/.dsh node infra/dsh-laptop/check.mjs --dsh http://127.0.0.1:3999 --audit /workspace/.tmp/lh/dsh/audit` → 4/6: Ollama нет, preflight до коммита; портал `/` 200, `/health` 503 с причиной.
- `node --test infra/dsh-laptop/test/*.test.mjs` — 26/26 (каталог без маски не берётся: `node --test <dir>` падает).
- Машинные: `portal-sync --check` — «страницы обновлены», `links-check` — 596 файлов чисто, `knowledge-map --check` — 240/240, `check-session-card --all` — 136 ок, `check-branch` — 0 ошибок.
## Открыто
- Живой прогон на T490 — 6 вопросов приёмки за владельцем; `plane-mcp` и запись тегов — P3; приёмка после кода — P2 в бэклоге.
## Сомнения
- WSL2 вместо native Windows — цена (адрес Ollama, второй слой ОС); обратный путь — P3.
- `stratum-mcp` без токена шумит при подключении, старт не валит (`failOnStartupError: false`).
## Публикация
aeb42d1
## Дифф
- `infra/dsh-laptop/**`, `scripts/portal-sync.mjs`, `docs/local-dsh-laptop.md`, `docs/portal/plugins.md`,
  `docs/recon/registry.md`, `docs/recon/matrix.md`, `docs/knowledge-map.md`, `docs/backlog.md`,
  `docs/history/dsh-laptop-2026-12-13.md`, эта карточка, `active.md`.

Простыми словами: ноутбук получил свой маленький DSH с нашими плагинами и страницей «всё ли живо», а тот же комплект ставится на второй сервер одной строкой.
