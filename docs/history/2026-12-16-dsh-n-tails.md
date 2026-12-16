# Хвосты DSH N: замер пресета, слоган журнала, локальный ИИ (16.12.2026)

## Что применено
- Замер пресета `minimum` в новой сессии через DSH API (`agentPreset: minimum`, короткий ответ «тест»): живая шапка `request/header` — **40 инструментов, ≈7 320 токенов**; `token-report --schema` на копии этой сессии — 7,3k. Оценка `preset-report` (2 586 / 15 инструментов) расходится с живым профилем — расхождение записано долгом.
- Журнал пересобран и выложен со слоганом **«Математика внутри»** (`journal/build.py`, `journal/static/style.css` из #902) и постом №90 «Царство скриптов и математики — часть 1: регламент без ИИ»; анонс отправлен (`journal-publish.sh`, message 77).
- Темы №91–93 (часть 2 про MCP-шлюз, локальный ИИ, диета AGENTS.md) лежат в `journal/topics-backlog.md` с черновиками RU/EN в `journal/drafts/` — выпускать по графику 0:00/12:00; 16.12 лимит 4 постов в сутки уже исчерпан.
- Бандл `@stratum/dsh-stratum-mcp` удалён из профиля через `plugin_manager remove_bundle`; инструменты Stratum идут через MCP-шлюз (сервер `stratum`).
- В `scripts/log-watch.mjs` добавлен фолбэк на локальный Ollama (`scripts/local-ai.mjs`): цепочка OpenRouter → DeepSeek → local → без ИИ; флаг `--no-local` отключает локальный шаг; тест `clerkChain` добавлен.
- `docs/experiments/tool-presets.md` и `docs/portal/plugins.md` обновлены живым замером и удалением бандла; портал поднят до 1.41.1 (исходники, выкладка портала ждёт «да»).

## Где видно
- `node scripts/token-report.mjs --schema --sessions-dir /tmp/min-sessions` (копия сессии minimum) → «~7.3k токенов, 40 инструментов»; живая сессия называется «Замер пресета minimum» (артефакт сделан из живой шапки сессии, проверка — `docs/experiments/tool-presets.md`).
- https://offlinenet.tech/ — слоган в шапке; `/posts/2026-12-16-kingdom-of-scripts-1.html` и EN-пара — 200; `/og/ru/2026-12-16-kingdom-of-scripts-1.png` — 200.
- `plugin_manager remove_bundle @stratum/dsh-stratum-mcp` → applied, packageResult exit 0; в `/root/.dsh/profiles/web/node_modules/@stratum/` нет `dsh-stratum-mcp`; `/workspace/infra/dsh-stratum-mcp` в репозитории остался (код не удаляли).
- `node --test scripts/log-watch.test.mjs scripts/local-ai.test.mjs` — 9/9.
- `node scripts/portal-sync.mjs --check --base origin/main` — страница плагинов обновлена.

## Проверка и откат
- Проверка журнала: RU/EN посты 200, feed.xml и sitemap.xml 200, слоган в `/` — 1, `brand-slogan` в шапке; откат — redeploy предыдущего коммита журнала (`journal-deploy.sh` из нужного коммита) и `git revert` записи.
- Откат бандла: `plugin_manager install_bundle /workspace/infra/dsh-stratum-mcp` и рестарт DSH (владелец/оператор).
- Откат log-watch: `git revert` правки `scripts/log-watch.mjs` (фолбэк необязателен, сигналы уходят и без ИИ).
- Портал: `docs/portal/build.py` версия 1.41.1; выкладка — `bash scripts/deploy-tgbridge.sh --portal-only` после «да» владельца.
