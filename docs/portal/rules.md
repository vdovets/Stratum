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
| Язык | Русский — общение/доки; код, имена, ветки, коммиты/PR — английский; ветки `feat\|fix\|chore\|docs/<тема>-<номер>`. | `AGENTS.md` |
| План и цель | Прямой ход: цель (`create_goal`) и план (`todo_write`, 3–7; предпоследний — «Итог сессии: ИИ/математика», последний — «Портал: …»); «Простыми словами» и «Без ИИ»; долги — `inbox/duty/ledger.md` — docs/plan-and-goal.md; пополнение/закрытие — только дописыван… | `AGENTS.md` |
| Карта знаний | «Где про X» — `node scripts/knowledge-map.mjs --query "X"`; новый документ — `--write`, `--accept`. | `AGENTS.md` |
| Зодчий — архитектурный диспетчер | Идея — карточка/вердикт по docs/architecture/zodchy.md (`zodchy`, `docs/architecture/map.yaml`); без решения владельца архитектура не меняется; «Не ОС» — L0. | `AGENTS.md` |
| Память проекта | Поиск — `node scripts/memory-search.mjs --query "…"`, `node scripts/memory.mjs "…"`; код 4 — `--allow-stale`. | `AGENTS.md` |
| Спираль: стражи | Логик/Навигатор/Методист в конце сессии; P1 — сразу, P2/P3 — бэклог — док. | `AGENTS.md` |
| Рестарт DSH | DSH не рестартит сессию с работой; `node scripts/dsh-restart-guard.mjs` fail-closed, перезапуск — с `--apply`; после — вход и граф. | `AGENTS.md` |
| Секреты | Не выводить пароли/токены/ключи/`.env`; профиль целиком не читать; `bash scripts/secret-shape.sh`; перед коммитом — `bash scripts/check-secrets.sh`. | `AGENTS.md` |
| Терминал | Владельцу — одна строка запуска; секреты не вставлять (`scripts/ask-secret.sh`). | `AGENTS.md` |
| Границы и подтверждения | Подтверждение: удаление данных, DROP/TRUNCATE, перезапись прод-конфигов, перезагрузка, деплой, DNS, платные ресурсы — `docs/agents-details.md`. | `AGENTS.md` |
| Фон и делегирование | Фон/субагенты — после объявления в чате (зачем, что, сколько, как остановить); не больше одного фона — `docs/agents-details.md`. | `AGENTS.md` |
| Инфраструктура | tgbridge-test — всегда с origin/main: `bash scripts/tgbridge-test-sync.sh --apply`; сервер — файлом в `infra/`/`scripts/`, итог — `docs/`; бэкап → staging → прод. | `AGENTS.md` |
| Git | Ветки/деревья `.worktrees/<задача>`; PR — `node scripts/gh-pr.mjs`, squash после зелёных; `main` не пушить; `/workspace` — main; сброс коммитов запрещён; после мержа — уборка. | `AGENTS.md` |
| Теги релизов | Релиз — тег `<проект>-v<версия>` на коммите прода; разрыв — `release-tag.mjs --project tgbridge --check`. | `AGENTS.md` |
| Журнал выкладки | Выкладка — `docs/history/<тема>-<дата>.md`: что, где видно, как проверить/откатить. | `AGENTS.md` |
| Карточки в чате | `dsh-genui`: по-русски, без служебных строк; без данных — «демонстрационные данные»; `/commands.html`. | `AGENTS.md` |
| Плагины DSH | Без аудита не ставить; `plugin_manager` по одному с версией; docs/dsh-plugins.md; откат — снять/перезагрузить; `link:` — `scripts/dsh-install-plugins.sh`. | `AGENTS.md` |
| Ревью — часть PR | PR с кодом/интерфейсом — `code-review` + `ui-review`; P1 — в тот же PR; `node scripts/code-review-loop.mjs --check`. | `AGENTS.md` |
| GitHub-ссылки | GitHub — полный URL; влито — ссылка на merge — док. | `AGENTS.md` |
| Второе мнение | Сомнение/T3 — сам спросить Perplexity через MCP `laptop` (`sensor_ask`); при недоступности — бриф владельцу; `verified:false`; секреты не отправлять. | `AGENTS.md` |
| Экспертный шлюз хотелок | Хотелка — после заключения: факты → Интернет → второе мнение → риски/откат/цена; `node scripts/idea-gate.mjs --wish "..."` — `docs/expert-gate.md`. | `AGENTS.md` |
| Готовность | Изменение описано в `docs/`, проверено, repeatable; уборка (ветка/дерево/history) — часть готовности. | `AGENTS.md` |
| Архивные сессии | На `(архив)` — `node scripts/session-archive-next.mjs --handoff <файл>`; без скобок не запускает. | `AGENTS.md` |
| Агент на сервере | Живёт на `stratum` в контейнере `dsh`, вход — `agents.offlinenet.io`; контекст — репозиторий. | `AGENTS.md` |
| Визуальный контроль | Интерфейс — в интерфейсе (Portainer, NPM, Kuma); API можно; `docker run` для сервисов запрещён; после — запись в `docs/`. | `AGENTS.md` |
| Агент в Telegram-боте | Те же правила + ветка; деплой после «да»; без node_modules/dist/архивов; файл — кнопкой (веб — `present`). | `AGENTS.md` |
| Параллельные сессии | Одна тема — одна сессия; `.worktrees/<задача>`; один файл — один хозяин; ≤2 открытых PR; уборка. | `AGENTS.md` |
| Кросс-тест | Новый объект — номер в `docs/recon/registry.md` и `matrix.md` в том же PR; `⏸ waived` — только владелец. | `AGENTS.md` |
| Нумерация сессий | Тема с номером; handoff `docs/sessions/YYYY-MM-DD-<тема>.md` (≤40 строк) + «прочитай файл X и продолжай». | `AGENTS.md` |
| Регламент: сначала скрипт | Механика — systemd-таймер + `infra/reglament/run.sh` без модели, `docs/tasks/registry.json`; DSH-расписание — для суждения; алерты — тишина/state.json/ledger. | `AGENTS.md` |
| Принцип токена | Токен — как биткоин: ИИ только на суждение; твик — замер/откат; файлы/картинки/сайты — софт (`scripts/pdf-text.mjs`, `scripts/image-info.mjs --ocr` / tesseract, `scripts/web-text.mjs`); ИИ — только для анализа/смысла; `read_image` — только для визуального в… | `AGENTS.md` |
| Админ-операции — скриптами | Только скриптом: бэкап → проверка → откат; docs/admin-scripts.md; каталог — `node scripts/admin-scripts-catalog.mjs --check`. | `AGENTS.md` |
| Твик с галкой | Автоматика с галкой — твик `@stratum/token-tweaks` («Экономия»), включён по умолчанию; ключ/подпись/потребитель/тест — в PR. | `AGENTS.md` |
| Проверка без ИИ | Красное окно приходит автоматически (плагин no-ai-window 0.2.2, 0 токенов); черновик — `node scripts/no-ai-check.mjs --request "..."`. | `AGENTS.md` |
| Подписанные стеки | Каждый стек/контейнер — с комментарием к каждой строке; изменения — бэкап, PR, Portainer, проверка и откат — docs/stacks-policy.md. | `AGENTS.md` |
<!-- rules-map:end -->
