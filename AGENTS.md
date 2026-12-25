# AGENTS.md

Правила работы агента; читаются в начале каждой сессии. Детали — [docs/agents-details.md](docs/agents-details.md).

## Язык
Русский — общение/доки; код, имена, ветки, коммиты/PR — английский; ветки `feat|fix|chore|docs/<тема>-<номер>`.

## План и цель
Прямой ход: цель (`create_goal`) и план (`todo_write`, 3–7; предпоследний — «Итог сессии: ИИ/математика», последний — «Портал: …»); «Простыми словами» и «Без ИИ»; долги — `inbox/duty/ledger.md` — [docs/plan-and-goal.md](docs/plan-and-goal.md); пополнение/закрытие — только дописывание: `node scripts/duty-append.mjs --line "..."` (flock, бэкап, отказ на дубль и повторное закрытие).

## Карта знаний
«Где про X» — `node scripts/knowledge-map.mjs --query "X"`; новый документ — `--write`, `--accept`.

## Зодчий — архитектурный диспетчер
Идея — карточка/вердикт по [docs/architecture/zodchy.md](docs/architecture/zodchy.md) (`zodchy`, `docs/architecture/map.yaml`); без решения владельца архитектура не меняется; «Не ОС» — L0.

## Память проекта
Поиск — `node scripts/memory-search.mjs --query "…"`, `node scripts/memory.mjs "…"`; код 4 — `--allow-stale`.

## Спираль: стражи
Логик/Навигатор/Методист в конце сессии; P1 — сразу, P2/P3 — бэклог — [док](docs/agents-details.md).

## Рестарт DSH
DSH не рестартит сессию с работой; `node scripts/dsh-restart-guard.mjs` fail-closed, перезапуск — с `--apply`; после — вход и граф.

## Секреты
Не выводить пароли/токены/ключи/`.env`; профиль целиком не читать; `bash scripts/secret-shape.sh`; перед коммитом — `bash scripts/check-secrets.sh`.

## Терминал
Владельцу — одна строка запуска; секреты не вставлять (`scripts/ask-secret.sh`).

## Границы и подтверждения
Подтверждение: удаление данных, DROP/TRUNCATE, перезапись прод-конфигов, перезагрузка, деплой, DNS, платные ресурсы — `docs/agents-details.md`.

## Фон и делегирование
Фон/субагенты — после объявления в чате (зачем, что, сколько, как остановить); не больше одного фона — `docs/agents-details.md`.

## Инфраструктура
tgbridge-test — всегда с origin/main: `bash scripts/tgbridge-test-sync.sh --apply`; сервер — файлом в `infra/`/`scripts/`, итог — `docs/`; бэкап → staging → прод.

## Git
Ветки/деревья `.worktrees/<задача>`; PR — `node scripts/gh-pr.mjs`, squash после зелёных; `main` не пушить; `/workspace` — main; сброс коммитов запрещён; после мержа — уборка.

## Теги релизов
Релиз — тег `<проект>-v<версия>` на коммите прода; разрыв — `release-tag.mjs --project tgbridge --check`.

## Журнал выкладки
Выкладка — `docs/history/<тема>-<дата>.md`: что, где видно, как проверить/откатить.

## Карточки в чате
`dsh-genui`: по-русски, без служебных строк; без данных — «демонстрационные данные»; `/commands.html`.

## Плагины DSH
Без аудита не ставить; `plugin_manager` по одному с версией; [docs/dsh-plugins.md](docs/dsh-plugins.md); откат — снять/перезагрузить; `link:` — `scripts/dsh-install-plugins.sh`.

## Ревью — часть PR
PR с кодом/интерфейсом — `code-review` + `ui-review`; P1 — в тот же PR; `node scripts/code-review-loop.mjs --check`.

## GitHub-ссылки
GitHub — полный URL; влито — ссылка на merge — [док](docs/agents-details.md).

## Второе мнение
Сомнение/T3 — сам спросить Perplexity через MCP `laptop` (`sensor_ask`); при недоступности — бриф владельцу; `verified:false`; секреты не отправлять.

## Экспертный шлюз хотелок
Хотелка — после заключения: факты → Интернет → второе мнение → риски/откат/цена; `node scripts/idea-gate.mjs --wish "..."` — `docs/expert-gate.md`.

## Готовность
Изменение описано в `docs/`, проверено, repeatable; уборка (ветка/дерево/history) — часть готовности.

## Архивные сессии
На `(архив)` — `node scripts/session-archive-next.mjs --handoff <файл>`; без скобок не запускает.

## Агент на сервере
Живёт на `stratum` в контейнере `dsh`, вход — `agents.offlinenet.io`; контекст — репозиторий.

## Визуальный контроль
Интерфейс — в интерфейсе (Portainer, NPM, Kuma); API можно; `docker run` для сервисов запрещён; после — запись в `docs/`.

## Агент в Telegram-боте
Те же правила + ветка; деплой после «да»; без node_modules/dist/архивов; файл — кнопкой (веб — `present`).

## Параллельные сессии
Одна тема — одна сессия; `.worktrees/<задача>`; один файл — один хозяин; ≤2 открытых PR; уборка.

## Кросс-тест
Новый объект — номер в `docs/recon/registry.md` и `matrix.md` в том же PR; `⏸ waived` — только владелец.

## Нумерация сессий
Тема с номером; handoff `docs/sessions/YYYY-MM-DD-<тема>.md` (≤40 строк) + «прочитай файл X и продолжай».

## Регламент: сначала скрипт
Механика — systemd-таймер + `infra/reglament/run.sh` без модели, `docs/tasks/registry.json`; DSH-расписание — для суждения; алерты — тишина/state.json/ledger.

## Принцип токена
Токен — как биткоин: ИИ только на суждение; твик — замер/откат; файлы/картинки/сайты — софт (`scripts/pdf-text.mjs`, `scripts/image-info.mjs --ocr` / tesseract, `scripts/web-text.mjs`); ИИ — только для анализа/смысла; `read_image` — только для визуального вывода; vision — `@stratum/vision-guard` — [docs/no-ai-first.md](docs/no-ai-first.md).

## Админ-операции — скриптами
Только скриптом: бэкап → проверка → откат; [docs/admin-scripts.md](docs/admin-scripts.md); каталог — `node scripts/admin-scripts-catalog.mjs --check`.

## Твик с галкой
Автоматика с галкой — твик `@stratum/token-tweaks` («Экономия»), включён по умолчанию; ключ/подпись/потребитель/тест — в PR.

## Проверка без ИИ
Красное окно приходит автоматически (плагин no-ai-window 0.2.2, 0 токенов); черновик — `node scripts/no-ai-check.mjs --request "..."`.

## Подписанные стеки
Каждый стек/контейнер — с комментарием к каждой строке; изменения — бэкап, PR, Portainer, проверка и откат — [docs/stacks-policy.md](docs/stacks-policy.md).
