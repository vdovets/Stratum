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

**Spiral Home** — дом проекта в DSH: кнопка `Spiral` первой в меню, полноэкранная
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
<!-- tools-map:end -->
