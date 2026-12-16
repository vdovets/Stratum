# Плагины «красного окна», диета AGENTS и замеры тоннеля (16.12.2026)

## Что применено
- `@stratum/no-ai-window` 0.1.0 (`infra/dsh-no-ai-window/`): мягкое красное окно решений — пункт «Проверка» в сайдбаре, поля Вердикт/Что даст/Затрата/Анализ/Максимум без ИИ/Где нужен ИИ; хост-маршруты `/api/stratum-no-ai/state` и `/check`, состояние в `var/no-ai/last.json`; ядро `core.mjs` общее с CLI `scripts/no-ai-check.mjs`. Стоимость проверки — 0 токенов модели (локальная арифметика, без сети).
- `@stratum/agent-diet` 0.1.0 (`infra/dsh-agent-diet/`): ядро недельного стража AGENTS, маршрут `/api/stratum-agent-diet/state`; CLI `scripts/agents-diet.mjs` — обёртка, шлёт полный отчёт почтой SMTP и короткую строку в Telegram «Сэкономлено».
- `@stratum/deferred-tools` 0.1.0 (`infra/dsh-deferred-tools/`): кандидат-твик deferred loading — оборачивает `tools.definitions`, ставит `deferLoading: true` не-горячим; тесты 2, откат — снять строку плагина. **Не включён в профиль**: нужен `tool_search`/активация и проверка на новой сессии Flash; включать после мержа и синхронизации `/workspace`.
- Диета AGENTS: 12 598 → **11 164 байта** (132 строки, 32 раздела), правила размещения — `docs/agents-diet-rules.md`; полные формулировки перенесены в `docs/agents-details.md`. `agents-diet --dry`: в норме.
- Статьи в копилку: темы №94 «Практики оптимизации токенов» и №95 «Стражи на математике» в `journal/topics-backlog.md` + черновики RU/EN в `journal/drafts/`.
- Портал: исходники 1.42.0 (`docs/portal/plugins.md`, `CHANGELOG`, `catalog.json`); выкладка — после мержа/«да».

## Замеры
- Тоннель/Perplexity: `probe --host laptop-proxy --port 8412 --tools` → 4 инструмента, ~0,3k токенов (1364 символа), 18–23 мс; `--initialize` 20 мс. Снаружи — только 3 мета-инструмента шлюза (~174 токена); сворачивать прокси дальше нельзя без потери доступа к 34 инструментам. 8411 оставить (нужен обратный SSH).
- Минимум: живой замер 40 инструментов / ≈7,3k (базовая линия); кандидат оптимизации — `@stratum/deferred-tools` (после проверки), далее — tool-restrict/пресеты.
- `token-report --schema`: 56 инструментов / 12,0k токенов в обычной сессии.

## Проверка и откат
- `node --test infra/dsh-no-ai-window/test/*.test.mjs infra/dsh-agent-diet/test/*.test.mjs infra/dsh-deferred-tools/test/*.test.mjs scripts/*.test.mjs` — 14/14.
- Откат плагинов: `plugin_manager remove_bundle @stratum/no-ai-window|@stratum/agent-diet|@stratum/deferred-tools` + рестарт DSH; профиль — из бэкапа `cordis.patch.yml.bak-20261216-*`.
- Откат диеты: `git revert` коммита; полные формулировки — в `docs/agents-details.md`.
- Не сделано в этой сессии (долг): активация плагинов и рестарт DSH — `/workspace` отстаёт/грязный; делать после синхронизации с бэкапом и откатом.
