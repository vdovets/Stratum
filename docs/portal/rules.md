# Карта правил

Одно место, где видно: **какое правило действует, где оно описано и чем проверяется**.
Источник — `docs/rules/registry.json` (правила с проверками) и `AGENTS.md` (разделы
правил проекта); таблица ниже генерируется `scripts/rules-map.mjs`. Обновить карту —
`node scripts/rules-map.mjs --write`; проверить актуальность — `node scripts/rules-map.mjs --check`
и `node scripts/rules-check.mjs`. Правило без проверки честно помечено `manual` — это
очередь на автоматизацию; глобальный стандарт владельца — `docs/agents-global.md`.
Карта подтверждает наличие проверки; факт её запуска виден в one-gate/CI/preflight.

<!-- rules-map:start -->
## Карта правил (генерируется `scripts/rules-map.mjs`)

Правил: 30 (аудит 11, скрипт 11, тест 8, manual 0). Источник — `docs/rules/registry.json`; обновить: `node scripts/rules-map.mjs --write`; проверить: `node scripts/rules-map.mjs --check` и `node scripts/rules-check.mjs`.

| ID | Правило | Вид | Проверка | Где описано |
|---|---|---|---|---|
| R-01 | репозиторий public, default main | аудит | GH-01 (аудит) | `docs/github-rules.md` |
| R-02 | ветка main защищена | аудит | GH-02 (аудит) | `docs/github-rules.md` |
| R-03 | ruleset: active, без обхода, squash, linear, 8 проверок, strict up-to-date | аудит | GH-03 (аудит) | `docs/github-rules.md` |
| R-04 | мерж только squash, авто-мерж и автоудаление head включены | аудит | GH-04 (аудит) | `docs/github-rules.md` |
| R-05 | открытые PR: заголовок Conventional Commit, нет конфликтов | аудит | GH-05 (аудит) | `docs/github-rules.md` |
| R-06 | нет брошенных веток без PR старше 48 ч | аудит | GH-06 (аудит) | `docs/github-rules.md` |
| R-07 | /workspace на main, чисто, 0/0, деревьев ≤ 6 | аудит | GH-07 (аудит) | `docs/github-rules.md` |
| R-08 | последний коммит main — все проверки зелёные | аудит | GH-08 (аудит) | `docs/github-rules.md` |
| R-09 | в репозитории нет секретов | аудит | GH-09 (аудит) | `docs/github-rules.md` |
| R-10 | тег релиза есть; нет дублей версий/T-ID; нет висящих PR | аудит | GH-10 (аудит) | `docs/github-rules.md` |
| R-11 | версия проекта строго выше origin/main | скрипт | `scripts/check-branch.mjs` | `docs/branch-guard.md` |
| R-12 | новые T-ID выше максимума в main, без дублей | скрипт | `scripts/check-branch.mjs` | `docs/branch-guard.md` |
| R-13 | число команд бота считается из BOT_COMMANDS | скрипт | `scripts/check-branch.mjs` | `docs/branch-guard.md` |
| R-14 | active.md генерируется из файлов сессий | скрипт | `scripts/sessions-index.mjs` | `docs/parallel-sessions.md` |
| R-15 | снимок претензий сходится с версией коммита (HEAD), а не с origin/main | скрипт | `scripts/portal-claims.mjs` | `docs/github/loop.md` |
| R-16 | в документах нет мёртвых ссылок | скрипт | `scripts/links-check.mjs` | `docs/github-rules.md` |
| R-17 | портал собирается: меню/карта/версия, без JS | скрипт | `docs/portal/test_portal.py` | `docs/portal/README.md` |
| R-18 | авто-мерж не включается для опасных путей | тест | `scripts/gh-policy.test.mjs` | `docs/github-rules.md` |
| R-19 | отставшие PR догоняются через update-branch, без мержа | скрипт | `scripts/pr-update-all.mjs` | `docs/github-rules.md` |
| R-20 | треды PR не теряются: та же ветка, тот же PR | тест | `scripts/gh-pr.test.mjs` | `docs/parallel-sessions.md` |
| R-21 | behind > 1 ч и PR без движения > 24 ч видны отдельным предупреждением | аудит | GH-11 (аудит) | `docs/github-rules.md` |
| R-22 | сборочное дерево /workspace проверяется и из worktree (main, чисто), ошибка хозяина видна другим | скрипт | `scripts/preflight.sh` | `docs/parallel-sessions.md` |
| R-23 | каждая сессия закрывается тремя стражами и строкой «стражи: …» в отчёте | тест | `scripts/gh-guards.test.mjs` | `docs/spiral/protocol.md` |
| R-24 | релиз без тега <проект>-v<версия> на коммите, с которого собран прод, не считается выложенным | тест | `scripts/release-tag.test.mjs` | `AGENTS.md` |
| R-25 | в AGENTS.md нет ссылок на несуществующие пути (P1); отсутствие источников — ошибка, а не «чисто» | скрипт | `scripts/norma.mjs` | `docs/norma/contract.md` |
| R-26 | сначала софт: файлы/картинки/сайты — скрипты/API; ИИ — только для анализа/смысла | скрипт | `scripts/software-first-check.mjs` | `docs/no-ai-first.md` |
| R-27 | каждый шаг: в плане пункт про анализ без ИИ, в чате строка «Без ИИ: …»; итог сессии — session-ai-review (R-26/софт первичен) | тест | `scripts/session-ai-review.test.mjs` | `docs/no-ai-first.md` |
| R-28 | любая хотелка — через экспертный шлюз: факты скриптами, интернет (T2/T3), 2 мнение (T3/триггеры), единое решение с «почему не очень», рисками, альтернативами, откатом и стоимостью; T3-триггеры детерминированы, понижать уровень нельзя | тест | `scripts/idea-gate.test.mjs` | `docs/expert-gate.md` |
| R-29 | ответы API с секретами (файл стека, Config.Env, JSON сервиса) печатаются только через маску `scripts/lib/secret-mask.mjs` или `node scripts/portainer-stack.mjs file <стек>` | тест | `scripts/secret-mask.test.mjs` | `docs/control-and-safety.md` |
| R-30 | правка compose-сервиса — сверять git diff именно блока сервиса; live-лимиты переносить из экспорта Portainer (`portainer-stack.mjs export`); тест паритета сверяет исполняемые строки compose с эталоном (CI на PR) | тест | `infra/dsh/test/compose.test.mjs` | `docs/stacks-policy.md` |

## Правила в AGENTS.md (35 разделов, генерируется по файлу)

| Раздел | Суть | Где описано |
|---|---|---|
| Язык | Общение/доки/комментарии — по-русски; код, имена, ветки, коммиты/PR — по-английски (Conventional Commits); ветки `feat\|fix\|chore\|docs/<тема>-<номер>`. | `AGENTS.md` |
| План и цель (2026-12-07) | На каждом прямом ходе человека — цель (`create_goal`, ≤100) и план (`todo_write`, 3–7; в рабочем плане предпоследний пункт — «Итог сессии: ИИ/математика», последний — «Портал: …»; «точка сборки: инвентаризация» входит в пункт «Проверки»); после блока — «Про… | `AGENTS.md` |
| Карта знаний (2026-12-12) | «Где про X» — `node scripts/knowledge-map.mjs --query "X"`; новый документ — `--write`, приёмка `--accept`. | `AGENTS.md` |
| Зодчий — архитектурный диспетчер (2026-12-15) | Правило владельца: любая новая идея, требование или заметка — сначала карточка и вердикт по протоколу `docs/architecture/zodchy.md` (скилл `zodchy`); карта контура — `docs/architecture/map.yaml`. Без решения владельца архитектура не меняется: идея не прерыв… | `AGENTS.md` |
| Память проекта (2026-12-14) | Перед чтением — карта и `node scripts/memory-search.mjs --query "…"`; код 4 — индекс отстал (`--allow-stale`). Лексический «где про X» — `node scripts/memory.mjs "…"` (или инструмент `memory_search` в сессии), смысловой — `memory-search`. | `AGENTS.md` |
| Спираль: стражи (2026-12-09) | В конце сессии — Логик, Навигатор, Методист; P1 — в этой же сессии, P2/P3 — бэклог; «без субагентов» — по слову владельца. | `AGENTS.md` |
| Рестарт DSH (2026-12-10) | DSH не рестартит сессию с работой; `node scripts/dsh-restart-guard.mjs` fail-closed, перезапуск — с `--apply`; после — вход и граф. | `AGENTS.md` |
| Секреты | Никогда не выводить пароли/токены/ключи/`.env`; профиль целиком не читать; форма — `bash scripts/secret-shape.sh`; перед коммитом — `bash scripts/check-secrets.sh`. | `AGENTS.md` |
| Терминал | Владельцу — одна строка запуска; секреты не вставлять (`scripts/ask-secret.sh`). | `AGENTS.md` |
| Границы и подтверждения | Явное подтверждение: удаление данных, DROP/TRUNCATE, перезапись прод-конфигов, перезагрузка, деплой, DNS, платные ресурсы. | `AGENTS.md` |
| Фон и делегирование | Фон/субагенты — после объявления в чате (зачем, что, сколько, как остановить); не больше одного фона. | `AGENTS.md` |
| Инфраструктура | Тестовый стенд tgbridge-test всегда синхронизируется с origin/main: `bash scripts/tgbridge-test-sync.sh --apply` (без `--no-app`); правило — infra/tgbridge-test/README.md. Изменения сервера — файлом в `infra/`/`scripts/`, результат — в `docs/`; без бэкапа н… | `AGENTS.md` |
| Git | Ветки/деревья `.worktrees/<задача>`; PR — `node scripts/gh-pr.mjs`, squash после зелёных; `main` не пушить; `/workspace` — main; `git reset --hard` запрещён; синхронизация — `git pull --ff-only`; после мержа — убрать дерево/ветку. | `AGENTS.md` |
| Теги релизов | Релиз = тег `<проект>-v<версия>` на коммите прода; разрыв — `release-tag.mjs --project tgbridge --check`. | `AGENTS.md` |
| Журнал выкладки | После крупной выкладки — `docs/history/<тема>-<дата>.md`: что, где видно, как проверить/откатить. | `AGENTS.md` |
| Карточки в чате | `dsh-genui`: подписи по-русски, без служебных строк; без данных — «демонстрационные данные»; команды — `/commands.html`. | `AGENTS.md` |
| Плагины DSH | Без строгого аудита не ставить; установка — `plugin_manager`, по одному, с версией; строка в `docs/dsh-plugins.md`; откат — снять и перезагрузить. Свои `link:`-плагины обновляются в `plugins-live` скриптом `scripts/dsh-install-plugins.sh` (бэкап, `diff`, `-… | `AGENTS.md` |
| Ревью — часть PR | PR с кодом/интерфейсом — `code-review` + `ui-review`; P1 — в тот же PR; `node scripts/code-review-loop.mjs --check --base origin/main`. | `AGENTS.md` |
| GitHub-ссылки | Любое упоминание GitHub — полный URL; влито — ссылка на merge. | `AGENTS.md` |
| Второе мнение | При сомнении/триггере (T3/R-28) агент **сначала сам** запрашивает Perplexity через серверный MCP (сенсор `laptop`: `sensor_ask`/`sensor_call`, sanitized-вопрос); если MCP недоступен/ошибка/нет квоты — готовит sanitized-бриф `inbox/second-opinion-*.md`, его… | `AGENTS.md` |
| Экспертный шлюз хотелок (2026-12-18, R-28) | Любая хотелка владельца — только после заключения агента: факты скриптами → Интернет (T2 — при внешнем факте/неизвестности; T3 — обязательно) → второе мнение (T3/триггеры) → единое решение с «почему хотелка не очень», рисками, альтернативами, откатом и стои… | `AGENTS.md` |
| Готовность | Изменение описано в `docs/`, проверено, repeatable; уборка (ветка/дерево/history) — часть готовности. | `AGENTS.md` |
| Архивные сессии | На `(архив)` — точка перехода: агент запускает `node scripts/session-archive-next.mjs --handoff <файл>` (или без handoff), создаёт новую сессию с промтом «Прочитай … и продолжай», ставит текущую в архив с задержкой (`workspace/archiveSession`, `stopActivity… | `AGENTS.md` |
| Агент на сервере | Живёт на `stratum` в контейнере `dsh`, вход — `agents.offlinenet.io`; контекст — репозиторий. | `AGENTS.md` |
| Визуальный контроль | Всё с интерфейсом — в интерфейсе (Portainer, NPM, Kuma); API можно; `docker run` для сервисов запрещён; после — запись в docs. | `AGENTS.md` |
| Агент в Telegram-боте | Те же правила + ветка; деплой после «да»; без node_modules/dist/архивов; файл — кнопкой (веб — `present`). | `AGENTS.md` |
| Параллельные сессии | Одна тема — одна сессия; код — `.worktrees/<задача>`; один файл — один хозяин; ≤2 открытых PR; после мержа — уборка. Полностью — docs/parallel-sessions.md. | `AGENTS.md` |
| Кросс-тест | Новый объект — номер в `docs/recon/registry.md` и строка в `matrix.md` в том же PR; `⏸ waived` — только владелец; отчёт в Telegram/почту. Подробно — docs/recon/PLAN.md. | `AGENTS.md` |
| Нумерация сессий | Тема продолжается с номером; переход — готовый текст следующей сессии файлом: handoff `docs/sessions/YYYY-MM-DD-<тема>.md` (≤40 строк) + короткий промт «прочитай файл X и продолжай». | `AGENTS.md` |
| Регламент: сначала скрипт | Механическая задача — systemd-таймер + `infra/reglament/run.sh` без модели, строка в `docs/tasks/registry.json` (`kind: host`, `unit`); DSH-расписание — для суждения/текста; алерты — тишина/state.json/ledger. | `AGENTS.md` |
| Принцип токена | Токен — абсолютная ценность (1 токен — как 1 биткоин): скрипт / математика / кэш / пресеты → ИИ только на суждение; любой твик — с замером до/после и откатом; набор инструментов/правила не менять посреди сессии. Слоган — «Математика внутри». Подробно — docs… | `AGENTS.md` |
| Админ-операции — скриптами | Деплой, выкладка, установка/обновление плагинов, рестарт и откат, бэкап, синхронизация, проверки и снимки — только готовым скриптом/командой (0 токенов модели): ИИ выбирает и читает итог, не делает руками. Нет скрипта — сначала скрипт (PR), потом запуск. Ка… | `AGENTS.md` |
| Твик с галкой (2026-12-17) | Автоматика, которую владелец может захотеть выключить (автодосылка после рестарта, тихое переподключение после разрыва и подобное), — это твик с галкой в `@stratum/token-tweaks` (`var/token-tweaks.json`, вкладка «Экономия»), а не жёстко зашитое поведение: п… | `AGENTS.md` |
| Проверка без ИИ | Красное окно приходит автоматически (плагин no-ai-window 0.2.2, 0 токенов); дублировать не нужно; черновик вручную — `node scripts/no-ai-check.mjs --request "..."`. | `AGENTS.md` |
| Подписанные стеки | Каждый стек/контейнер — с комментарием к каждой строке; изменения — бэкап, PR, Portainer, проверка и откат. Подробно — docs/stacks-policy.md. | `AGENTS.md` |
<!-- rules-map:end -->
