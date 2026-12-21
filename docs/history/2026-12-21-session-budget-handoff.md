# E6.16: бюджет сессии и handoff-карточка — 2026-12-21

## Что
- `@stratum/session-handoff` 0.2.5: `POST /api/stratum-session-handoff/make` по умолчанию (`target: 'docs'`) создаёт карточку `docs/sessions/YYYY-MM-DD-<тема>.md` ≤40 строк: цель/контракт, сделано, ветка/PR, следующий шаг, не трогать, проверки, дифф, сомнения, публикация «нет», долги; файл проходит `check-session-card`; имя — транслит темы, без перезаписи (`-2`, `-3`); промт короткий «Прочитай файл docs/sessions/… и продолжай». Старый `inbox/handoff-*.md` — `target: 'inbox'`.
- Восстановление состояния по файлу: `parseHandoffCard(text)` / `readHandoff({root, path})` возвращают topic/branch/worktree/pr/goal/done/next/notTouch/checks/diff/doubts/plain и prompt; тест `makeHandoff` + `checkCard` (13/13).
- Метрика контекста: в `state` добавлены `metricSource: 'session-log-usage'`, `tokenMeter: false` — DSH 0.2.2 не отдаёт `/context/token-meter`; процент считается по последнему `assistant/message.data.usage` и `request/context.data.contextWindow` из журнала. Порог 65% (для окон ≥500k — абсолютный порог 400k, поле `thresholdPct`), напоминание/вердикт уже в state.
- Spiral UI 0.10.6: вкладка «Переход» показывает бюджет (контекст %, токены/окно, порог, кэш, сообщения/запросы, вердикт/напоминание), честную пометку источника и кнопку «Сделать переход»; клиент плагина — док «Бюджет сессии» с той же кнопкой и пометкой источника. Тексты исправлены: файл в `docs/sessions`, не `inbox`.
- Откат: `scripts/dsh-install-plugins.sh --rollback <stamp> dsh-session-handoff` + рестарт DSH; Spiral UI — из `.cache/backups/<stamp>/spiral-home` + рестарт скриптом.

## Где видно
- Вкладка «Переход» Spiral UI; док «Бюджет сессии» под полем ввода; `GET /api/stratum-session-handoff/state?session=<id>`; `POST /api/stratum-session-handoff/make`; файл `docs/sessions/YYYY-MM-DD-<тема>.md`.

## Как проверить
- `node --test infra/dsh-session-handoff/test/*.test.mjs` — 13/13; `node --test infra/spiral-home/test/*.test.mjs` — 95/95.
- Live: нажать «Сделать переход» в «Переходе»/доке → появится `docs/sessions/…md` ≤40 строк, `node scripts/check-session-card.mjs docs/sessions/<файл>` ок; `state` возвращает `metricSource: 'session-log-usage'` и процент; файл восстанавливается `readHandoff`.
- Выкладка (после мержа PR): `scripts/dsh-install-plugins.sh <stamp> dsh-session-handoff` (бэкап + staging в `plugins-live`) → бэкап Spiral 0.10.5 → рестарт DSH 0.10.6 с verify; проверка UI/API; откат выше.
