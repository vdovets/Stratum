---
topic: Perplexity MCP 2 — стартовый промт
branch: не зафиксирована
worktree: не зафиксировано
pr: —
status: архив
date: 2026-12-07
guards: не прогонялись
legacy: true
---
# Perplexity MCP 2 — стартовый промт
## Цель и контракт
Карточка велась до скелета: цель и контракт отдельно не записаны, факты — в архиве ниже.
## Проверки
Отдельно не зафиксированы; что запускалось — видно в архиве.
## Сомнения
нет
## Публикация
нет
## Дифф
см. архив ниже
приёмка: не проводилась (карточка до скелета)
Простыми словами: карточка перенесена в скелет, исходный текст сохранён ниже без правок.
## Архив (до скелета)
# Perplexity MCP 2 — стартовый промт

- Дата: 2026-12-07
- Назначение: одним сообщением запустить новую сессию, **не начиная с нуля**
- Предыдущая сессия: «Perplexity MCP — мост Stratum» (ветка `feat/stratum-mcp-7`, PR #130 влит)
- Состояние и долги: [backlog](../backlog.md) «MCP-мост stratum-mcp — остатки после v0»,
  [журнал деплоя](../stratum-mcp-deploy-log.md), [research inbox §7](../../projects/crypto/docs/research-inbox.md)

## Промт

```text
Ты — агент DSH в рабочем пространстве /workspace. Новая сессия «Perplexity MCP 2» —
продолжение темы «Perplexity MCP — мост Stratum». Не начинай с нуля и не создавай
второй сервер: сервер stratum-mcp, DSH-бандл и коннектор Perplexity уже в проде.

Сначала прочитай:
1. AGENTS.md (там же раздел «Второе мнение и живые ссылки»)
2. docs/stratum-mcp.md и docs/stratum-mcp-deploy-log.md
3. docs/backlog.md — раздел «MCP-мост stratum-mcp — остатки после v0»
4. projects/crypto/docs/research-inbox.md §7 — план v1 (слайс 1 уже сделан)
5. docs/sessions/active.md и docs/recon/registry.md (ST-16, DM-15, PR-34)

Первым делом: bash scripts/preflight.sh. Затем проверь, что в main есть:
- сервер: стек stratum-mcp (Portainer id 15), NPM host 15, сертификат 17,
  health https://mcp.offlinenet.io/healthz → 200 без данных;
- бандл: плагин include:stratum-mcp, инструменты mcp__stratum__recent_signals и market_snapshot;
- коннектор Perplexity (в аудите client=perplexity), Kuma-монитор id 21.

Задача этой сессии — исследовательский поток и оставшиеся P1, по порядку:
1. Research inbox слайс 2: команда /inbox <url> в боте (projects/tgbridge) — отдельный PR
   с тестами моста. Правила: публичный текст/субтитры, честный отказ, если их нет;
   summary_source: stratum; raw_text только для наших загрузок, 12 месяцев.
   ВАЖНО: бот — чужая тема; если в docs/sessions/active.md есть активная сессия бота,
   сначала согласуй, кто правит projects/tgbridge, или отдай слайс ей ссылкой в бэклоге.
2. Аудит четырёх плагинов-кандидатов (скилл plugin-audit): dsh-find-plugin, dsh-context,
   dsh-fast, dsh-codex-port — вердикт и строка в docs/dsh-plugins.md, без установки без «да».
3. ~~1С-ERP MCP → DSH~~ — **снято владельцем 2026-12-07**, в работу не берём.
   Запись решения — [backlog](../backlog.md) § «Паритет агентов».
4. Share Sheet на iPhone: расширение Telegram или «копирование ссылки» как штатный путь —
   документация и проверка, без автоматизации браузера.
5. P2 по мере сил: страница портала про сам MCP-мост (PR- в реестре), нагрузочный тест,
   ротация токенов по расписанию, бэкап аудита и заметок.

Границы (жёстко):
- Только чтение через MCP; никаких write/delete/run, shell или файлов через сервер.
- Perplexity не получает raw_text, внутренние docs, сессии DSH, секреты.
- Share-ссылки Perplexity с сервера не читать (Cloudflare 403), Comet не автоматизировать.
- Деплой и изменения профиля — только после явного «да»; бэкап и запись в docs.
- Секреты — только в credential/секрет-файлы, не в чат и не в git.
- AGENTS.md, .github/ и infra/ — правки только с «да» владельца.

Приёмка:
- /inbox <url> работает или честно отказывает; тесты моста зелёные; docs обновлены.
- Аудиты плагинов — по строке в docs/dsh-plugins.md, без установки.
- node scripts/links-check.mjs — чисто; bash scripts/check-secrets.sh — чисто;
  новые объекты — с номерами в реестре и матрице.
```

## Приложение: факты на 2026-12-07 (не перепроверять заново)

- `stratum-mcp`: Node 24, streamable-http `POST /mcp`, `/healthz` без данных; Bearer по
  клиентам (`dsh` allow `*`, `perplexity` allow `recent_signals,market_snapshot`), лимит
  60/мин, аудит `/opt/stacks/stratum-mcp/data/audit.jsonl`, модуль `btc` (env `MODULES`).
- Токены: хеши в `/opt/stacks/stratum-mcp/secrets/tokens.json` (600); плейнтекст —
  `{dsh,perplexity}.token` там же (600), контейнеру не монтируется. Скрипт:
  `infra/stratum-mcp/scripts/tokens.mjs issue <client> --allow …`.
- Бандл `@stratum/dsh-stratum-mcp` (config-only): токен через credential
  `STRATUM_MCP_TOKEN`; версия протокола согласуется с клиентом (PR #153).
- Коннектор Perplexity: URL `https://mcp.offlinenet.io/mcp`, API key, Streamable HTTP;
  иконка — `inbox/stratum-connector-icon-512.png`.
- Kuma: монитор id 21 «stratum-mcp» на `/healthz`, на публичной странице зелёный.
- Портал: `/second-opinion.html` (PR-34) — сценарии второго мнения; собирается `build.py`,
  ставится `scripts/deploy-tgbridge.sh --portal-only`.
- Уже сделано из research inbox v1: `scripts/inbox-note.mjs` (экспорт Comet → JSON-заметка,
  без raw_text, 5 тестов) + `projects/crypto/data/research/` (gitignored).
- Второе мнение: скилл `second-opinion`, `scripts/second-opinion.mjs`,
  `scripts/links-check.mjs` + CI job `links`.
