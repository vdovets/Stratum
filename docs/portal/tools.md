# Инструменты агента: что он умеет звать

Одна страница-справочник: **какой инструмент, зачем, чего стоит и как выглядит
запрос.** Составлена 14.12, когда заработал мост на ноутбук; всё, что ниже,
проверено на этом контуре.

## Как читать

| Столбец | Что значит |
|---|---|
| Инструмент | как он называется у агента |
| Зачем | какую работу закрывает, одной фразой |
| Цена | что тратится: квота Perplexity, токены, ничего |
| Пример | фраза, с которой начинать |

## Perplexity Pro через ноутбук

Агент на сервере зовёт Perplexity как обычный инструмент, хотя Pro из дата-центра
блокируется Cloudflare. Инструмент живёт на ноутбуке владельца, сервер ходит к нему
по обратному SSH-туннелю (устройство — [Perplexity](perplexity.html), решение — [0022](https://github.com/vdovets/Stratum/blob/main/docs/decisions/0022-laptop-mcp-bridge.md)).

| Инструмент | Зачем | Цена | Пример |
|---|---|---|---|
| `pplx_usage` | сколько квоты осталось | **бесплатно** | «сколько у меня поисков осталось» |
| `pplx_smart_query` (intent `quick`) | быстрый факт, погода, дата | 1 Pro-поиск | «какая завтра погода в Москве» |
| `pplx_smart_query` (intent `standard`) | как сделать, сравнить | 1 Pro-поиск | «сравни два подхода к кешу» |
| `pplx_ask` / `pplx_query` | вопрос с выбором модели | 1 Pro-поиск | «объясни, почему упал тренд BTC» |
| `pplx_deep_research` | длинный отчёт по теме | **месячная квота** | только по прямой просьбе |
| `pplx_list_threads` / `pplx_get_thread` | старые треды, продолжить разговор | **бесплатно** | «найди мой тред про n8n» |
| `pplx_auth_status` | живой ли вход | бесплатно | «давно входил? проверь» |

Правила, которые не обсуждаются:

- **сначала `pplx_usage`**, потом тратить квоту;
- `pplx_deep_research` — только когда человек попросил, не «на всякий случай»;
- модель по имени (`pplx_claude_sonnet` и ещё двенадцать) — только по просьбе:
  каждая тоже стоит Pro-поиск;
- **цена в контексте:** у сенсора 34 инструмента, их описание ≈ **6,8k токенов**
  в каждом запросе агента. Поэтому набор нельзя расширять «просто так».

## Наши плагины: что они дают человеку

| Плагин | Зачем | Как проверить |
|---|---|---|
| `@stratum/control` | карточки подтверждений «Риск / Что будет / Где», плашка режима прав, аудит | спросить прочитать `.env` — придёт карточка, а не тишина |
| `@stratum/reconnect` | чип связи и починка журнала после сна вкладки | усыпить вкладку на полминуты — ⟳ и восстановление |
| `@stratum/push` | уведомления на телефон без Telegram | настройки → «Уведомления» → «проверить» |
| `@stratum/spiral-home` | дом проекта: кнопка Spiral выше панелей и полноэкранная панель с шестью разделами портала; **0.2.0 установлен из main; живой снимок, 10 тестов** | обновить DSH — Spiral первой; видны план, заявки, заметки и события; «Полный экран» работает |

**Spiral UI** — дом проекта в DSH: кнопка `Spiral` первой в меню, полноэкранная
панель и шесть входов в портал. Версия 0.2 показывает живой снимок плана, заявок,
заметок и событий через один read-only маршрут; управления сессиями и плагинами пока нет.

## Наши данные и задачи

- **Мост Stratum** (`mcp.offlinenet.io`) — журнал сигналов и снимок рынка,
  только чтение: [мост Stratum](mcp.html).
- **Plane** — задачи и доски: [планер](plane.html).
- **Команды бота** — короткие фразы для телефона: [команды](commands.html).

## Когда инструмент молчит

| Симптом | Причина | Что делать |
|---|---|---|
| `туннель есть, но MCP-демон на ноутбуке не запущен` | ноутбук включён, демон `pwm serve-mcp` не поднят | запустить демон на ноутбуке |
| `туннель не поднят (ноутбук выключен или ssh-сессия закрыта)` | ноутбук выключен или окно туннеля закрыто | поднять туннель, `bridge.bat -All` |
| ответ пришёл, но пустой | в Perplexity кончилась квота | `pplx_usage`, ждать обновления |
| «странный» ответ модели | вопрос был `standard`, а хватило бы `quick` | уточнить intent |

Выключенный ноутбук — штатное состояние сенсора: остальной агент продолжает
работать, а Perplexity-инструменты честно отвечают ошибкой за десятки миллисекунд.

## Лимиты стека dsh (compose)
- Репозиторий `infra/dsh/docker-compose.yml` повторяет живой compose pwm3: `pids_limit`, `mem_limit`, `memswap_limit`, `cpus` и `NODE_OPTIONS`.
- Проверка паритета: `node --test infra/dsh/test/compose.test.mjs` — 6 проверок (лимиты, `mem_limit` у каждого сервиса, `NODE_OPTIONS`, команды запуска и эталон всех исполняемых строк compose — правило R-30, S-2026-12-0124).
- Тест сверяет исполняемые строки compose (сервисы и `networks`; без комментариев) с эталоном `compose.golden.json` (R-30): пропажа `command`, `entrypoint`, `environment`, тома или строки `logging` ловится в CI на PR.
- Связь репозитория с live — `node scripts/compose-drift.mjs --check`; живой стек без «да» не меняется: сначала `node scripts/portainer-stack.mjs export dsh <dir>`, затем deploy с бэкапом и откатом.

<!-- tools-map:start -->
## Карта инструментов (генерируется `scripts/tools-map.mjs`)

Одна таблица всех инструментов: что это, куда входить, чем проверить и сколько стоит. Источник — `docs/tools/registry.json`; править только его, затем `node scripts/tools-map.mjs --write`.

| Инструмент | Вид | Вход | Проверка | Цена | Где читать |
|---|---|---|---|---|---|
| Один гейт | комбайн проверок | `infra/dsh-one-gate` | `node scripts/one-gate.mjs` | 0 токенов | `docs/portal/plugins.md` |
| Проверить AGENTS | кнопка в DSH | `infra/dsh-one-gate/client.js` | `node scripts/agents-rule-guard.mjs --base origin/main; node scripts/agents-diet.mjs --dry --json` | 0 токенов | `docs/portal/plugins.md` |
| Новые строки AGENTS → ссылка/скрипт | страж правил | `scripts/agents-rule-guard.mjs` | `node --test scripts/agents-rule-guard.test.mjs` | 0 токенов | `docs/agents-details.md` |
| Диета AGENTS (байты/строки/разделы) | страж размера | `scripts/agents-diet.mjs` | `node scripts/agents-diet.mjs --dry --json` | 0 токенов | `infra/dsh-agent-diet/README.md` |
| Чек-лист и проверка ритуала сессии | помощник ритуалов | `scripts/session-ritual.mjs` | `node scripts/session-ritual.mjs --start` | 0 токенов | `docs/ritual-helper.md` |
| Бэкап → выполнение → проверка → откат | защита операций | `scripts/op-guard.sh` | `node --test scripts/op-guard.test.mjs` | 0 токенов | `docs/op-guard.md` |
| Урок → правило → где проверяется | реестр опыта | `scripts/experience.mjs` | `node scripts/experience.mjs --check` | 0 токенов | `docs/experience/README.md` |
| Второе мнение Perplexity | внешнее суждение | `scripts/second-opinion.mjs` | `node --test scripts/second-opinion.test.mjs` | ИИ (внешний, по решению) | `docs/portal/second-opinion.md` |
| Экономия контекста и ИИ-галки | плагин DSH | `infra/dsh-token-tweaks` | `node --test infra/dsh-token-tweaks/test/*.test.mjs` | 0 токенов | `docs/dsh-plugins.md` |
| Окно одобрения, режим прав, аудит | плагин DSH | `infra/dsh-control` | `node --test infra/dsh-control/test/*.test.mjs` | 0 токенов | `docs/control-and-safety.md` |
| Красное окно «можно ли без ИИ» | плагин DSH | `infra/dsh-no-ai-window` | `node --test infra/dsh-no-ai-window/test/*.test.mjs` | 0 токенов | `docs/no-ai-first.md` |
| Один bridge.bat: сенсор + туннель | внешний мост | `infra/laptop-bridge/laptop/bridge.bat` | `node --test scripts/windows-plugins.test.mjs` | 0 токенов | `docs/laptop-bridge.md` |
| Реестр всех инструментов → вкладка портала | карта инструментов | `scripts/tools-map.mjs` | `node --test scripts/tools-map.test.mjs` | 0 токенов | `docs/portal/tools.md` |
| Реестр правил → вкладка «Карта правил» | карта правил | `scripts/rules-map.mjs` | `node --test scripts/rules-map.test.mjs` | 0 токенов | `docs/portal/rules.md` |
| Админ-скрипты (только чтение) | каталог админ-скриптов | `scripts/admin-scripts-catalog.mjs` | `node --test scripts/admin-scripts-catalog.test.mjs` | 0 токенов | `docs/admin-scripts.md` |
| Автообновление карт портала | синхронизация карт | `scripts/maps-sync.mjs` | `node --test scripts/maps-sync.test.mjs` | 0 токенов | `docs/admin-scripts.md` |
| Текст веб-страницы без браузера | выжимка сайта | `scripts/web-text.mjs` | `node --test scripts/web-text.test.mjs` | 0 токенов | `docs/no-ai-first.md` |
| Размер/формат/хеш картинки без vision | метаданные картинки | `scripts/image-info.mjs` | `node --test scripts/image-info.test.mjs` | 0 токенов | `docs/no-ai-first.md` |
| Проверка «сначала софт, ИИ — только для анализа» | страж правила | `scripts/software-first-check.mjs` | `node --test scripts/software-first-check.test.mjs` | 0 токенов | `docs/no-ai-first.md` |
| Каталог скриптов и выключатели | реестр скриптов | `scripts/scripts-catalog.mjs` | `node --test scripts/scripts-catalog.test.mjs` | 0 токенов | `docs/scripts/README.md` |
| Включение/выключение операционных скриптов | выключатели скриптов | `scripts/lib/script-switch.mjs` | `node --test scripts/scripts-switch.test.mjs` | 0 токенов | `docs/scripts/README.md` |
| Итог шага/сессии: ИИ и математика | отчёт без ИИ | `scripts/session-ai-review.mjs` | `node --test scripts/session-ai-review.test.mjs` | 0 токенов | `docs/no-ai-first.md` |
<!-- tools-map:end -->

<!-- admin-scripts:start -->
## Админ-скрипты (каталог только для чтения)

Детерминированные операции из `docs/admin-scripts.md`: операция, точка входа, проверка и откат. Кнопок запуска нет — страница только показывает команды; запуск — вручную по правилу «бэкап → проверка → откат». Источник — `docs/admin-scripts.md`; обновить: `node scripts/admin-scripts-catalog.mjs --write`.

| Операция | Точка входа | Проверка | Откат |
|---|---|---|---|
| Синхронизировать `/workspace` | `git -C /workspace pull --ff-only` | `git status` чист, `bash scripts/preflight.sh` | `git reset` запрещён; откат — `git revert` в PR |
| Проверки перед PR | `node scripts/pr-ready.mjs`; `node scripts/one-gate.mjs` | итог зелёный; `links-check.mjs`, `check-secrets.sh`, `portal-sync.mjs --check` | — |
| NPM upstream keepalive | на хосте stratum из `/srv/stratum/volume` (после мержа): `bash scripts/npm-upstream-keepalive.sh --status` / `--check` / `--apply [--keepalive 32]` / `--rollback [<бэкап>]` / `--smoke`; из контейнера: `ssh agent@82.23.177.216 -p 2222 'sudo -n bash -s -- --apply' < scripts/npm-upstream-keepalive.sh`; порядок — `docs/npm-upstream-keepalive.md` | `--check` (все proxy_host статические, `upstreams.conf` с `resolve`/`zone`, `http_top.conf` на месте, `resolver` не добавлен) + `docker exec npm nginx -t`; `--smoke` (HTTP/SSE_BYTES) | `--rollback` или `<бэкап>/rollback.sh` (вернёт `proxy_host`, `http_top.conf` и `upstreams.conf` из бэкапа или удалит его, сам запустит `nginx -t` + reload); бэкапы в `inbox/backups/<штамп>-npm-upstream/` |
| Сеть proxy_net (DNS/IP-защита) | на хосте stratum из `/srv/stratum/volume` (после мержа): `bash scripts/proxy-net-ensure.sh --check` / `--apply` / `--rollback` / `--status`; из контейнера: `ssh agent@82.23.177.216 -p 2222 'sudo -n bash -s -- --check' < scripts/proxy-net-ensure.sh`; порядок — `docs/network-dns.md` | `--check`: `proxy_net: ok subnet=172.20.0.0/24 gateway=172.20.0.1`; `--status`: `ipam=... managed=... containers=N`; тест `scripts/proxy-net-ensure.test.mjs` 11/11 | `--apply` создаёт отсутствующую сеть с явным IPAM и меткой `stratum.proxy-net.managed=true`, существующую чужую не меняет; `--rollback` удаляет только созданную скриптом пустую сеть с ожидаемым IPAM; ошибки Docker — fail-closed |
| DNS/IP-устойчивость: аудит (офлайн / живой) | из контейнера: `node scripts/dns-resilience-audit.mjs` / `--check` / `--offline` (офлайн, без сети и SSH — по умолчанию); живой — только `node scripts/dns-resilience-audit.mjs --live` (+ `--json`, `--alert`); порядок — `docs/dns-resilience-audit.md` | `--check --json`: `mode=offline`, `ok: true`; `node --test scripts/dns-resilience-audit.test.mjs` — 8/8; живой — `AUDIT OK (live)` | ничего не меняет (только чтение/проверки), откат не нужен; `--alert` только с `--live`, состояние `.cache/dns-resilience/alert-state.json` |
| dsh: e2e смены IP (DNS/IP-защита) | на хосте stratum из `/srv/stratum/volume` (root, нужны `docker` и `curl`) после мержа, только в тихое окно и по отдельному «да»: до запуска `bash scripts/npm-upstream-keepalive.sh --check` (23/23), `node scripts/portainer-stack.mjs export dsh <dir>` (compose-бэкап, скрипт compose не меняет), `bash scripts/dsh-ip-e2e.sh --check`; затем detached `nohup bash scripts/dsh-ip-e2e.sh --apply --sid <id> --prompt "…" --delay 180 >/dev/null 2>&1 &`; статус `--status`; порядок — `docs/network-dns.md` §«План полного e2e смены IP dsh» | `node --test scripts/dsh-ip-e2e.test.mjs` — 14 тестов (успех с возвратом IP, `--keep-new-ip`, отказ стража, занятый IP, сбой inspect/прямого 401/публичного 502/connect и откат, ручной откат, аргументы, `promptSent`, предусловия); `--check` до запуска и статус `.cache/dsh-e2e-ip-status.json` после | бэкап `inbox/backups/<штамп>-dsh-ip-e2e-XXXXXX/` (`old-ip`, `inspect.json`, `rollback.sh`, права 600/700, без env-секретов); при сбое скрипт сам возвращает прежний IP и перезапускает dsh (страж fail-closed/blind на откат); ручной откат — `bash scripts/dsh-ip-e2e.sh --rollback <бэкап>` или `<бэкап>/rollback.sh` |
| Глобальные правила (AGENTS) | на хосте stratum из `/srv/stratum/volume` (после мержа): `bash scripts/agents-global-sync.sh --check` / `--apply` / `--rollback <бэкап>`; источник — `docs/agents-global.md`, цель — `/opt/stacks/dsh/home/AGENTS.md`; из контейнера: `ssh agent@82.23.177.216 -p 2222 'cd /srv/stratum/volume && sudo -n bash -s -- --apply' < scripts/agents-global-sync.sh`; порядок — `docs/expert-gate.md` | `--check`: `синхронизировано`; после `--apply` — `применено` и `cmp` цели с источником; тест `scripts/agents-global-sync.test.mjs` 7/7 | источник проверяется на непустоту и обязательные блоки; бэкап уникальный (`inbox/backups/agents-global/<штамп>-XXXXXX/AGENTS.md`), права цели сохраняются (600); `--apply` отказывает без цели/маркеров/бэкапа, проверяет `cmp` и при сбое восстанавливает; `--rollback <бэкап>` возвращает и проверяет |
| Compose drift (repo ↔ live) | `node scripts/compose-drift.mjs --check [--json] [--strict] [--stack <имя>] [--out var/compose-drift.json]` (токен Portainer из `/run/secrets/portainer-token`, содержимое compose не печатается); порядок — `docs/compose-drift.md` | exit 0 — drift нет; exit 1 — есть drift; `--strict` — плюс no-repo/no-live; тест `scripts/compose-drift.test.mjs` 4/4 | конфиги не меняет; отчёт — `--out`; исправление расхождения — отдельным PR (repo compose ↔ Portainer) с бэкапом |
| Compose secrets (literal) | `node scripts/compose-secrets-scan.mjs --check [--json] [--repo-only] [--stack <имя>] [--out var/compose-secrets.json]` (печатает только имя ключа/стек/строку, значения не выводятся); план — `docs/compose-secrets.md` | exit 0 — литералов нет; exit 1 — найдены; тест `scripts/compose-secrets-scan.test.mjs` 3/3 | конфиги не меняет; перенос в secrets/Portainer env — отдельный PR + «да» владельца (ротация, бэкап стека) |
| Compose secrets → Portainer Env | `node scripts/compose-secrets-migrate.mjs --plan [--stack <имя>]` / `--apply [--stack <имя>]` / `--rollback <бэкап>` (токен Portainer; значения не печатаются; бэкап 600 в `inbox/backups/<штамп>-secrets-migrate/`) | `--plan` — только ключи/строки; после `--apply` — `compose-secrets-scan --check` hits=0; тест `scripts/compose-secrets-migrate.test.mjs` 3/3 | `--rollback <бэкап>` возвращает прежние compose/env в Portainer; при ошибке — авто-откат; env-конфликт — отказ до изменений |
| Plane secrets rotation (postgres/rabbitmq) | `node scripts/plane-secrets-rotate.mjs --plan` / `--apply [--keys postgres,rabbitmq]` / `--rollback <бэкап-каталог>` (Portainer token; значения не печатаются; бэкап 600 в `inbox/backups/<штамп>-plane-rotate/plane.json`) | `--plan` — только имена ключей; после `--apply` — ждать свежие `plane-plane-db-1/mq-1/api-1/worker-1` и `GET https://plane.offlinenet.io/api/instances/` (не `502/503`), затем проверка `psql -h "$PGHOST"`/`rabbitmqctl authenticate_user`; Portainer PUT с 5 попытками; тест `scripts/plane-secrets-rotate.test.mjs` 7/7 и `compose-secrets-scan.test.mjs` 4/4 | при ошибке — авто-откат паролей/Env/compose; `--rollback <бэкап>`; MinIO/AWS и beszel сюда не входят |
| Plane restart policy (unless-stopped) | `node scripts/plane-restart-policy.mjs --plan` / `--apply` / `--rollback <бэкап-каталог>` (Portainer token; бэкап 600 `inbox/backups/<штамп>-plane-restart/plane.json`) | `--plan` — сервисы repo/live без политики (только имена); `--apply` — добавить/заменить `restart: unless-stopped` в live compose, Portainer PUT с повторами, ждать свежие контейнеры проекта `plane` и `/api/instances/`, проверить политику у всех контейнеров; тест `scripts/plane-restart-policy.test.mjs` 3/3 | при ошибке — авто-откат compose/env; `--rollback <бэкап>`; repo `infra/plane/docker-compose.yml` уже с политикой |
| Host patches timer (monthly) | `node scripts/deploy-host-patches.mjs --status` / `--apply` / `--rollback` (бэкап в `/root/stratum-opt-backup/host-patches-<штамп>`; state `.tmp/optimization/host-patches-state.json`) | `--apply` ставит `/usr/local/bin/stratum-host-patch-upgrade.sh`, юниты `stratum-host-patches.{service,timer}`, таймер enabled/active; `--status` показывает политику и `--status` apt; полный upgrade — первое воскресенье 04:30 local, без авто-перезагрузки | `--rollback` снимает таймер и возвращает прежние файлы; при ошибке apt — бэкап/лог из `host-patch-upgrade.sh --rollback <бэкап>` |
| Аудит доступа и патчей (read-only) | на хосте stratum: `bash scripts/access-audit.sh`; из контейнера: `ssh agent@82.23.177.216 -p 2222 'sudo -n bash -s' < scripts/access-audit.sh`; срез — `docs/reports/2026-12-17-access-audit.md` | печатает факты: ufw, службы, sshd -T, счётчики ключей, auditd rules, патчи, сертификаты (min_days/expiring_lt14) | ничего не меняет; исправления (auditd, патчи, ключи) — отдельным PR/окном с «да» |
| auditd (установка/включение/правила) | на хосте: `bash scripts/auditd-install.sh --apply`; из контейнера: `ssh agent@82.23.177.216 -p 2222 'sudo -n bash -s -- --apply' < scripts/auditd-install.sh`; откат — `--rollback <бэкап>`; статус — `--status`; история — `docs/history/2026-12-17-auditd.md` | `--status`: active=enabled, rules=6 (6 правил: passwd/shadow/group/sudoers/sshd); `apt-get install auditd` из бэкапа `inbox/backups/20261217T085413Z-auditd` | `--rollback <бэкап>` возвращает/удаляет `/etc/audit/rules.d/99-stratum.rules`, останавливает/снимает auditd, если его не было до нас |
| Обновление пакетов хоста | на хосте: `bash scripts/host-patch-upgrade.sh --apply`; из контейнера: `ssh agent@82.23.177.216 -p 2222 'sudo -n bash -s -- --apply' < scripts/host-patch-upgrade.sh`; статус — `--status`; откат — `--rollback <бэкап>` | `--status`: upgradable/security/reboot_required; бэкап `inbox/backups/<штамп>-host-patches/` (dpkg-снимок, /etc/apt, список обновлений); лог apt-upgrade.log | `--rollback <бэкап>` — best-effort downgrade из dpkg-снимка (если версии есть в apt), иначе restic-снимок/бэкап; перезагрузка — отдельно по окну |
| Restore-drill (ежемесячно, 15-е 04:30; + Plane/BTC scratch restore и MinIO) | из чекаута: `sudo bash scripts/install-restore-drill.sh --apply --enable` (или `--apply` без включения); статус — `--status`; откат — `--rollback <бэкап>`; ручной прогон — `/usr/local/bin/restore-drill.sh` | `--status`: timer enabled/active + last (result/files/seconds/db_integrity); живые проверки: restored files, sha256, `PRAGMA integrity_check`; отчёт `/var/lib/stratum/restore-drill-report.md` / `restore-drill.json` | `--rollback <бэкап>` возвращает/удаляет `/usr/local/bin/restore-drill.sh` и юниты, выключает таймер, если он не был включён; drill — только чтение, /tmp чистится |
| Trivy (установка/скан) | из файла-чекаута: `sudo bash scripts/trivy-install-scan.sh --apply [--enable] [--version vX]`; скан — `--scan [--image img]... [--report file]`; статус — `--status`; откат — `--rollback <бэкап>` | `--status`: версия, timer enabled/active, last (images/errors/critical/high/fixable); релиз пинится версией, sha256 сверяется с `checksums.txt`; отчёт `/var/lib/stratum/trivy-report.md` | `--rollback <бэкап>` возвращает/удаляет `/usr/local/bin/trivy`, обёртку и юниты `trivy-scan.{service,timer}`, выключает таймер |
| Защищённая операция | `bash scripts/op-guard.sh --name <имя> --backup '…' --run '…' --verify '…' --rollback '…'`; журнал `var/ops-journal.log` | код 0 и строка `ok`; `node --test scripts/op-guard.test.mjs` | автоматический `--rollback` при ошибке run/verify (коды 3–6) |
| Реестр опыта | `node scripts/experience.mjs --check` / `--query "…"` / `--list`; `docs/experience/registry.json` | `--check`: уникальные id, пути `check`/`source` существуют; тест `scripts/experience.test.mjs` | `git checkout -- docs/experience/registry.json` |
| Ритуалы сессии | `node scripts/session-ritual.mjs --start` (чек-лист) / `--check` (карточка ветки, индекс, журнал) | код 0 и «ритуал в порядке»; тест `scripts/session-ritual.test.mjs` | исправить карточку/индекс; `git checkout --` изменённых артефактов |
| Страж AGENTS | `node scripts/agents-rule-guard.mjs --base origin/main` (в one-gate) | код 0: новые строки AGENTS имеют ссылку или скрипт/команду; тест `scripts/agents-rule-guard.test.mjs` | `git checkout -- AGENTS.md` или добавить ссылку/команду |
| Шаблон внешнего моста | `docs/templates/external-bridge.md` + `infra/laptop-bridge` | чек-лист из 7 пунктов; `probe` до «готово» | остановить процессы, снять задачу, вернуть бэкап |
| Проверка AGENTS | кнопка «Проверить AGENTS» в панели «Гейт» DSH (`infra/dsh-one-gate/client.js`) или `node scripts/agents-rule-guard.mjs --base origin/main` + `node scripts/agents-diet.mjs --dry --json` | оба кода 0; тесты `scripts/agents-rule-guard.test.mjs`, `infra/dsh-agent-diet/test/*.test.mjs` | `git checkout --` AGENTS/скриптов; откат плагина из бэкапа `profile-backups` |
| Карта инструментов | `node scripts/tools-map.mjs --check` / `--write` / `--query "…"`; вкладка «Инструменты» портала (`docs/portal/tools.md`) | карта актуальна; тест `scripts/tools-map.test.mjs` | `git checkout -- docs/tools/registry.json docs/portal/tools.md` |
| Каталог админ-скриптов (только чтение) | `node scripts/admin-scripts-catalog.mjs --check` / `--write`; раздел во вкладке «Инструменты» портала (`docs/portal/tools.md`) | `admin-scripts-catalog: N операций, каталог актуален`; тест `scripts/admin-scripts-catalog.test.mjs` | `git checkout -- docs/admin-scripts.md docs/portal/tools.md` |
| Карты портала (авто) | `node scripts/maps-sync.mjs --write` / `--check`; выполняют выкладка портала и таймер analytics-refresh | `maps-sync: 4/4 ok` после `--write`; тест `scripts/maps-sync.test.mjs` | откат автомата — `git revert` PR; живой портал — выкладка предыдущего коммита (бэкап `html.bak-<штамп>`) |
| Каталог всех скриптов и выключатели | `node scripts/scripts-catalog.mjs --check` / `--write`; вкладка «Скрипты» портала (`docs/portal/scripts.html`); API `/scripts/state`, `/scripts/toggle` | `scripts-catalog: N скриптов, M выключателей, реестр актуален`; тест `scripts/scripts-catalog.test.mjs` | `git checkout -- docs/scripts/registry.json docs/portal/scripts.html`; состояние — удалить `var/script-switches.json` (все включены) |
| Выжимка веб-страницы | `node scripts/web-text.mjs <url> [--out файл] [--stats] [--query "слово"] [--links] [--stdout]` | код 0, файл/статистика; тест `scripts/web-text.test.mjs` | `--out` пишет только указанный файл (бэкап/удаление вручную); сеть в прод не пишет |
| Метаданные картинки | `node scripts/image-info.mjs <файл> [--json] [--ocr]` | формат/размер/sha256; тест `scripts/image-info.test.mjs` | только чтение |
| OCR в контейнере (tesseract) | `bash scripts/install-ocr.sh --check` / `--apply` / `--rollback` | `ocr: tesseract rus+eng на месте`; проверка в скрипте | `bash scripts/install-ocr.sh --rollback` (бэкап dpkg — `inbox/ocr-dpkg.before`) |
| Проверка правила «сначала софт» | `node scripts/software-first-check.mjs` | `software-first: правило R-26 на месте`; тест `scripts/software-first-check.test.mjs` | `git checkout -- AGENTS.md docs/no-ai-first.md docs/rules/registry.json` |
| Деплой бота/моста | `bash scripts/deploy-tgbridge.sh` | `curl` `/health`; журнал деплоя | `app.bak-<штамп>` |
| Выкладка портала | `bash scripts/deploy-tgbridge.sh --portal-only` | тег `portal-v<версия>`, `portal-live-check.mjs`, `curl` страницы | откат из `html.bak-<штамп>` / `git revert` + повторная выкладка |
| Журнал | `scripts/journal-deploy.sh`, `scripts/journal-publish.sh` | строки в `docs/journal-deploy-log.md`, RU/EN 200 | выкладка предыдущего коммита |
| Live-плагины DSH | свои `link:`-плагины (исключение из `plugin_manager` — `docs/dsh-plugins.md` § Live-обновление): на хосте из `/srv/stratum/volume` `sudo bash scripts/dsh-install-plugins.sh <stamp> <dsh-…>`; откат — `--rollback <stamp> <dsh-…>` (из контейнера — `ssh agent@82.23.177.216 -p 2222 'cd /srv/stratum/volume && sudo -n bash scripts/dsh-install-plugins.sh …'`); бэкап в `/opt/stacks/dsh/home/profile-backups/<stamp>`, строгий `diff -rq` | версии в `/opt/stacks/dsh/home/plugins-live/*/package.json` | `--rollback <stamp> <dsh-…>` |
| Рестарт DSH | на хосте из `/srv/stratum/volume`: `sudo bash scripts/dsh-restart-dsh.sh <stamp> <session-id> "node /root/.dsh/plugins-live/verify-main.mjs" "<промт ok>" "<промт отката>" -- <dsh-…>` — sleep 15 → `docker restart dsh` → verify → `prompt-session.mjs` (динамический IP контейнера, уважает галку `autoContinue`; копируется из `scripts/prompt-session.mjs` в `/tmp/stratum-prompt-session.mjs`); при сбое плагины из `<stamp>` и повторный рестарт. Проверка без рестарта — `node scripts/dsh-restart-guard.mjs` | `/api/stratum-token-tweaks/state` (версия), вкладка, `token-report --schema` | плагины из `<stamp>` + рестарт (сам скрипт при сбое verify) |
| Образ dsh (pwm3): подъём/откат (долг 3, 19.12) | Подъём: `node scripts/portainer-stack.mjs export dsh <dir>` (бэкап текущего compose; файл `<dir>/compose.yml`) → правка тега на `stratum/dsh:0.2.2-rc.5-pwm3` в `<dir>/compose.yml` → `node scripts/portainer-stack.mjs deploy dsh <dir>/compose.yml`; пересоздание стека меняет IP, `dsh-restart-guard.mjs --apply` — только `docker restart` (IP не меняет). Откат на pwm2: `node scripts/portainer-stack.mjs deploy dsh /workspace/inbox/backups/20261218T154253Z-dsh-pwm3/compose.yml` (в нём тег pwm2; экспорт живого pwm3 сам по себе бэкапом pwm2 не является) + `node scripts/dsh-restart-guard.mjs --own-session --apply`. Отдельный отложенный скрипт в `.cache` не нужен: этих двух достаточно. | `docker inspect dsh` (образ, running), прямой 401 по IP, `tesseract --version` 5.3.0, плагины active; запись в `docs/history/` и ledger | deploy `/workspace/inbox/backups/20261218T154253Z-dsh-pwm3/compose.yml` (pwm2) + рестарт по guard |
| Spiral UI (живое дерево DSH) | `bash scripts/dsh-spiral-home-deploy.sh --check` / `--apply <stamp> <src-dir>` / `--rollback <stamp>`; живое дерево `/workspace/infra/spiral-home` (не origin/main — доп. вкладки), источник — объединённое дерево; бэкап `/workspace/.cache/backups/<stamp>/spiral-home` | `--check`: `ok: … · версия 0.9.1`; `diff -rq` и `node --check`; тесты `node --test infra/spiral-home/test/*.test.mjs` — 63/63; выкладка 18.12 — `docs/history/2026-12-18-spiral-dispatcher-stage1.md` | `--rollback <stamp>` восстанавливает бэкап и сверяет; рестарт DSH — отдельно (`scripts/dsh-restart-guard.mjs --own-session` или host-скрипт) |
| Spiral UI: рестарт DSH с проверкой и авто-откатом | на хосте stratum (root, нужны `docker` и `curl`): `bash scripts/dsh-spiral-restart.sh --version 0.9.3 --stamp <штамп> --verify-cmd "<команда проверки в контейнере, напр. node /workspace/.cache/verify-spiral-093.mjs>" [--sid <id>] [--prompt "…"] [--delay 180]`; сверка live/бэкапа → страж `dsh-restart-guard.mjs` (fail-closed) → `docker restart dsh` → 401/verify → при сбое безопасное восстановление `spiral-home` (tmp + mv) из `<бэкап>/spiral-home` и повторный рестарт (страж `--allow-blind`); лог и статус — `/srv/stratum/volume/.cache/dsh-restart-<VER>.log` и `dsh-restart-<VER>-status.json`, где VER — версия без точек (0.9.3 → 093) | `node --test scripts/dsh-spiral-restart.test.mjs` — 10 тестов (успех, откат 0.9.2 + повторный рестарт, abort версии/стража/бэкапа, контейнер лежит, отказ blind-стража, сбой восстановления, /srv в контейнере, неполный аргумент); симуляция на хосте с реальным бэкапом `20261218-spiral-home-093` во временной копии — 0.9.3→0.9.2, `diff_vs_backup=identical`, restarts=2 | сам скрипт при сбое verify: `cp -a` в tmp + `diff -rq` + `mv` + `docker restart dsh`; ручной — `bash scripts/dsh-spiral-home-deploy.sh --rollback <штамп>` + рестарт |
| Снимки | `node scripts/releases.mjs --write`, `node scripts/inventory.mjs --write`, `node scripts/sessions-index.mjs` | `git diff` как ожидается | `git checkout --` файла снимка |
| Карта знаний | `node scripts/knowledge-map.mjs --write` / `--accept` | `--query` | `git checkout -- docs/knowledge-map.md` |
| Очередь долгов | бэкап `cp inbox/duty/ledger.md inbox/duty/ledger.bak-$(date +%Y%m%d-%H%M).md`, затем append строки (не заменять по grep) | `tail inbox/duty/ledger.md` | из бэкапа |
| Отчёты | почта SMTP / Telegram-скрипты (`github-mail.mjs`, `journal-digest.sh`, …) | лог отправки | — |
| Тестовый стенд tgbridge-test | `bash scripts/tgbridge-test-sync.sh --check` / `--apply` (внутри — `scripts/deploy-tgbridge-test.sh --apply`) | `/health` version совпадает с `origin/main`; бэкапы `app.bak-<штамп>` / `bridge.env.bak-<штамп>` | `app.bak-*` / `bridge.env.bak-*`; повторный запуск синхронизации |
| Полигон ноутбука | `infra/laptop-bridge/laptop/install-test-tools.ps1 -Apply` | node v26.15.0, npm 11.21.3, python 3.15.3, tesseract 5.4.0, playwright-core 1.66.0; журнал `install-test-tools.log` | штатное удаление приложений Windows и каталога `%USERPROFILE%\dsh\polygon\node_modules\playwright-core` |
| Мост ноутбука | `infra/laptop-bridge/laptop/bridge.bat` (один самодостаточный файл, админ сам поднимается; `-All`/`-Status`/`-Sensor`/`-Tunnel`/`-Stop`/`-InstallTask`/`-RemoveTask`; локальные `-D 1080` и `-L 13389` для SOCKS/XRDP) | с сервера `node infra/laptop-bridge/probe.mjs --host laptop-proxy --port 8412 --timeout 60000 --call sensor_usage` | на ноутбуке: `Stop-Process pwm`; закрыть окно туннеля (или `Stop-Process ssh`); `Unregister-ScheduledTask -TaskName dsh-laptop-bridge -Confirm:$false`; `git checkout --` правок скрипта |
| x-ui (резервный VPN) | `bash infra/x-ui/deploy.sh` (из /workspace после мержа: бэкап → compose config → Portainer → проверки → автооткат); `node scripts/portainer-stack.mjs export <name> <dir>` / `delete <name> --backup <dir>`; порядок — `infra/x-ui/README.md` | `node scripts/portainer-stack.mjs status x-ui`; `ss -ltnp` (443 NPM, 2053 loopback, 8443 опубликован Docker); `curl -I` nginx/core | `<бэкап>/rollback.sh` (вернёт прежний compose или удалит новый стек с бэкапом); данные — `/workspace/inbox/backups/<штамп>-x-ui/` |
| Xray inbound в 3x-ui | `ssh ... 'sudo -n bash -s' < infra/x-ui/setup-inbound.sh` (бэкап базы x-ui, root-only пароль панели, inbound 8443/REALITY + 4 UUID; идемпотентно) | панель 200; inbound на 8443 в списке; Xray-процесс жив; 3389/2053 снаружи закрыты | `/srv/stratum/volume/inbox/backups/<штамп>-x-ui-inbound/rollback.sh` (база и учётка из бэкапа) |
| XRDP + XFCE | `ssh ... 'sudo -n bash -s' < infra/xrdp/install-xrdp.sh`; порядок — `infra/xrdp/README.md` | `systemctl is-active xrdp`; `ss -ltnH` — только `127.0.0.1:3389`; `ufw status` — 3389 не открыт | `/srv/stratum/volume/inbox/backups/<штамп>-xrdp/rollback.sh` |
| Plane MinIO/AWS-ключи | `node scripts/plane-minio-rotate.mjs --plan\|--apply\|--rollback <бэкап>` (Portainer env/compose, `MINIO_ROOT_USER` через ${MINIO_ROOT_USER}) | `--plan` literal=false, ключи согласованы; S3 `mc ls`+API 200; старые ключи отклоняются | `/workspace/inbox/backups/<штамп>-plane-minio-rotate/plane.json` (600) + `--rollback <каталог>` |
| Beszel KEY/TOKEN | `node scripts/beszel-key-rotate.mjs --plan\|--apply\|--rollback <бэкап>` (новый SSH-ключ hub, token в fingerprints, Portainer env) | `--plan`: rows=1, token_matches=true, key_matches=true; WebSocket connected + HTTP 200 | `/workspace/inbox/backups/<штамп>-beszel-key-rotate/beszel.json` (600) + хост-копии ключа/БД; `--rollback <каталог>` |
| Trivy triage | `node scripts/trivy-triage.mjs [--top N] [--json]` (только чтение отчёта) | `Trivy triage: ... fixable=...`; топ и группы custom/base/upstream/pinned-stable | — (ничего не меняет; обновления образов отдельным PR с бэкапом) |
| journal-slot-check.timer | `bash scripts/install-journal-slot-timer.sh --apply` (бэкап → юниты и live-скрипт → enable → smoke; `--rollback <stamp>`) | `systemctl is-enabled/is-active journal-slot-check.timer`; smoke Result=success; editorial-log читается из origin/main | `/srv/stratum/volume/inbox/backups/<stamp>-journal-slot-check/` (юниты и скрипт) |
| counters-guard.timer | `bash scripts/install-counters-guard-timer.sh --apply` (бэкап → юниты → enable → smoke; `--rollback <бэкап>`, `--status`) | `systemctl is-enabled/is-active counters-guard.timer`; smoke Result=success, ExecMainStatus=0; `node scripts/counters-guard.mjs --check --require-ledger` — ok | `/srv/stratum/volume/inbox/backups/<штамп>-counters-guard/` (юниты; авто-откат при провале smoke) |
| Плоские дампы Plane + MinIO mirror (C3 R-28) | на хосте stratum из `/srv/stratum/volume` (после мержа): `sudo bash scripts/install-plane-data-backup.sh --apply`; статус — `--status`; откат — `--rollback <бэкап>`; из контейнера: `ssh ... 'sudo -n bash -s -- --apply' < scripts/install-plane-data-backup.sh` | таймеры `plane-db-dump.timer` (03:00) и `plane-minio-mirror.timer` (03:05) active/enabled; свежий `plane-*.dump` + `pg_restore -l`; `*/latest` зеркала и sha256; ручной прогон — `systemctl start plane-db-dump.service plane-minio-mirror.service`, `restore-drill.sh` — PASS (Plane/BTC scratch-база + MinIO) | `--rollback <бэкап>` (вернуть/удалить скрипты и юниты, выключить таймеры; бэкап `inbox/backups/<штамп>-plane-data-backup/`); `install-restore-drill.sh --rollback <бэкап>` для drill |
| Закрыть публичные админки Portainer/code (C2 R-28) | на хосте stratum из `/srv/stratum/volume`: `sudo bash scripts/npm-admin-exposure.sh --apply`; статус — `--status`; откат — `--rollback <бэкап>` (API NPM внутри контейнера, без правки SQLite/nginx-файлов) | `infra.offlinenet.io`/`code.offlinenet.io` снаружи 000/404 (не отдают приложение), `core.offlinenet.io` — 200/401/302; `docker port portainer`/`code` пусты; доступ — SSH-туннель/VPN к контейнеру; применено 18.12, откачено 21.12 по решению владельца (доступ как было; `docs/history/2026-12-18-r28-close.md`) | `--rollback <бэкап>` (API `enable` по `inbox/backups/<штамп>-npm-admin-exposure/proxy_hosts.json`); при сбое проверки `--apply` откатывает сам |
<!-- admin-scripts:end -->
