---
topic: Переход — фильтр инъекций, сжатие как триггер, безопасная кнопка
branch: fix/handoff-metrics-button-76
worktree: .worktrees/handoff-metrics-button-76
pr: #1240
status: влито
state: archived
last-touched: 2026-12-23
date: 2026-12-23
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — session-handoff 0.2.6: пользовательские сообщения без инъекций, compact-checkpoint = firm `time`/`compacted`, turns/steps/compactions; кнопка проверяет uiWorkspace до POST; Spiral Home 0.22.0 показывает компакцию; тесты handoff 15/15, Spiral Home 130/130; live и ручное нажатие кнопки — после мержа
долгов заведено: 0 / в очереди: 0
---
# Переход: метрики и кнопка — 2026-12-23
## Цель и контракт
Проверить механизм оптимальной точки перехода и кнопку: почему сессия может идти после сжатия контекста, какие ошибки в метриках/кнопке; исправить и подготовить live-тест нажатия кнопки владельцем.
## Сделано
- Найдено: `summarizeSession` включал инъекции (no-ai-window/time-context/goal/compact-checkpoint) в messages/users/title/lastUser; после авто-сжатия DSH давление падало, а `requests>=25` требовал ещё и pressure>=80k — индикатор пропадал, хотя сессия уже сжималась; кнопка делала POST /make до проверки uiWorkspace.
- `infra/dsh-session-handoff/index.js` 0.2.6: фильтр source.kind (user/без source), `compactions`/turns/steps, `compacted` — firm `verdict=time` (`reason=compacted`), `requestsTime` учитывает compacted; state/summary новые поля; `client.js`: причина compacted, счётчик сжатий, проверка workspace до POST.
- `infra/spiral-home` 0.22.0: HandoffTab показывает «контекст уже сжимался (N)»/сжатия; проверка `startSessionPrompt` до POST /make; manifest/openapi/version/tests обновлены.
- Тесты: handoff 15/15, Spiral Home 130/130; реальная сессия: messages 16 (было 83 с инъекциями), compactions 2, verdict time/reason compacted, lastUser — фактическая просьба владельца.
- Live: DSH перезагружен владельцем; verify ok 18:44:24Z (spiral 0.22.0/state 0.22.0); тест кнопки: handoff-карточка создана, новая сессия 4624cfb4 запущена с промтом и остановилась на approval/asked (чтение профиля) — см. docs/history/2026-12-23-handoff-metrics-button.md.
## Сомнения
Механизм остаётся рекомендательным (не блокирует сессию и не запускает переход сам) — это осознанно: авто-handoff опасен; теперь после сжатия DSH сигнал «пора переносить» остаётся. Ручной тест кнопки — после live-выкладки, по нажатию владельца.
## Проверки
- `node --test infra/dsh-session-handoff/test/*.test.mjs` (15/15), `infra/spiral-home/test/*.test.mjs` (130/130); `pr-ready --scope=own`, `check-secrets.sh`, `links-check.mjs`, `inventory --check`, `change-record --check`, `sessions-index --check`, `check-session-card --all`.
## Публикация
7fc1d487
## Дифф
infra/{dsh-session-handoff/{index.js,client.js,package.json,README.md,CHANGELOG.md,api/{manifest.json,openapi.json},test/session-handoff.test.mjs},spiral-home/{client.js,index.js,package.json,README.md,CHANGELOG.md,api/{manifest.json,openapi.json},test/*}}; docs/{portal/plugins.md,sessions/2026-12-23-handoff-metrics-button.md}.
## Долги
- нет
проверено: 2026-12-23, `node --test infra/dsh-session-handoff/test/*.test.mjs infra/spiral-home/test/*.test.mjs` (145/145 суммарно).
Простыми словами: раньше handoff мог взять «целью» служебную вставку и пропадал после сжатия контекста; теперь считаются только реальные сообщения, сжатие навсегда поднимает флаг «пора переносить», а кнопка не создаёт карточку впустую.
Без ИИ: разбор логов, тесты и проверки — скриптами; ИИ — только правки и выводы.
