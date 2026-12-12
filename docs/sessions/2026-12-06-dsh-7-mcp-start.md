---
topic: Развитие DSH 7 — MCP-мост: стартовый промт (v2)
branch: не зафиксирована
worktree: не зафиксировано
pr: —
status: архив
date: 2026-12-06
guards: не прогонялись
legacy: true
---
# Развитие DSH 7 — MCP-мост: стартовый промт (v2)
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
# Развитие DSH 7 — MCP-мост: стартовый промт (v2)

- Дата: 2026-12-07
- Назначение: одним сообщением запустить новую сессию, **не начиная с нуля**
- План: [2026-12-06-dsh-7-mcp-plan.md](2026-12-06-dsh-7-mcp-plan.md) (в ветке `feat/stratum-mcp-7` — §12–13)
- Сводка сессии и долги: [2026-12-07-perplexity-session-recap.md](2026-12-07-perplexity-session-recap.md)
- Ветка разработки: `feat/stratum-mcp-7`, PR #130 — сервер и DSH-бандл уже в коде
- Уточнение 2026-12-07: модульная модель, «второе мнение» через Perplexity, портал, минимизация — **дополнение к PR #130**, не новый план; см. §12 recap.

## Промт

```text
Ты — агент DSH в рабочем пространстве /workspace. Новая сессия «Развитие DSH 7 — MCP-мост» (продолжение).

Сначала прочитай:
1. AGENTS.md
2. docs/sessions/2026-12-07-perplexity-session-recap.md — что уже сделано, что отброшено и долги
3. docs/sessions/2026-12-06-dsh-7-mcp-plan.md — ТЗ; в ветке feat/stratum-mcp-7 есть §12–13 с решениями
4. docs/stratum-mcp.md — устройство сервера, проверки и откат (в ветке)
5. docs/control-and-safety.md — подтверждения, аудит, страж
6. docs/dsh-web.md, docs/telegram-bridge.md, docs/pwa-ios.md, docs/push.md
7. docs/recon/registry.md и docs/recon/matrix.md

Первым делом: bash scripts/preflight.sh. Затем проверь статус PR #130 (feat/stratum-mcp-7) и не дублируй работу: сервер stratum-mcp и DSH-бандл уже написаны и покрыты тестами. Если PR ещё открыт — согласуй с владельцем, кто его ведёт; не создавай второй сервер и вторую ветку.

Текущая задача — не «написать с нуля», а принять и включить:
0. Прочитай §12 recap (уточнение 2026-12-07): модульная модель, per-client allowlist, second-opinion, портал. Применяй это **в ветке PR #130**, второй сервер не создавай.
1. Ревью PR #130 по правилам проекта; мерж (fix/feat — владелец) и деплой только после явного «да».
2. Деплой stratum-mcp: стек в Portainer, NPM-хост mcp.offlinenet.io, TLS, секрет-файл токенов (scripts/tokens.mjs), health. Проверка: /healthz 200 без данных; без токена 401; чужой 403; лимит 429; аудит.
3. Установить DSH-бандл infra/dsh-stratum-mcp через plugin_manager; проверить mcp__stratum__recent_signals и market_snapshot; откат — remove_bundle + рестарт.
4. Создать Perplexity custom connector: URL, API key (токен perplexity), Streamable HTTP; проверить запрос «покажи свежие сигналы BTC» и строку аудита client=perplexity; записать шаги в docs/stratum-mcp.md.
5. Research inbox v1: JSON v0, приём экспорта Comet (.md/.pdf) из /workspace/inbox, /inbox <url> для ссылок, поля summary_source/verified, тесты. raw_text из экспорта Perplexity не хранить.
6. После приёмки — отдельная задача 1С-ERP MCP → DSH: выяснить транспорт/авторизацию/доступность, подключить как MCP-клиент.
7. Модульная модель: ядро не знает про BTC; модуль `{id, tools, source, enabled}`; generic-инструменты; `MODULES=btc`; в токене — `allow` (Perplexity видит минимум, DSH — больше); отказ в аудит.
8. Second-opinion: шаблон/команда готовит Markdown без секретов; владелец отправляет в Perplexity и возвращает экспорт; агент помечает `source: perplexity, verified: false` и сравнивает. Автоматической отправки нет.

Границы (жёстко):
- Только чтение через MCP. Никаких write/delete/run, shell, файлов, сессий DSH, Яндекс 360.
- Perplexity не получает raw_text, внутренние docs, сессии, секреты. Только зелёные данные; research-заметки — после отдельного «да».
- Share-ссылки Perplexity с сервера не читать: Cloudflare 403, обход запрещён.
- Comet не автоматизировать (CDP/Playwright); DSH не делать MCP-сервером.
- Сторонние плагины из обзоров не ставить; MCP SDK — только после аудита.
- Деплой (стек, NPM, DNS, TLS) — только после «да»; бэкап и deploy-log.
- Секреты — только в credential/секрет-файлы, не в чат и не в git.
- **Меньше функционала — больше приватности/безопасности:** новые модули, инструменты и клиенты — только отдельным решением; per-client allowlist; write нет.

Приёмка:
- PR #130 влит; стек и NPM живы; /healthz 200; tools/list — ровно recent_signals и market_snapshot.
- Без токена 401, чужой 403, лимит 429; аудит пишет client/tool без содержимого.
- DSH видит оба инструмента и получает данные.
- Perplexity-коннектор работает; аудит client=perplexity.
- Экспорт Comet .md проходит путь файл → бот → /workspace/inbox → заметка (summary_source: perplexity, verified: false).
- docs/recon: ST- и DM- строки, матрица; deploy-log; check-secrets зелёный.
- Модульный реестр и `allow` проверены тестами; second-opinion-шаблон выдаёт Markdown без секретов.

Долги, которые надо закрыть или явно отложить (полный список — в recap):
- живой тест Perplexity → наш MCP (после деплоя);
- правило «ссылки активны, мёртвых путей нет» — в AGENTS.md;
- iPhone: расширение Telegram в Share Sheet или копирование как штатный путь;
- аудит кандидатов плагинов (dsh-find-plugin, dsh-context, dsh-fast, dsh-codex-port);
- нагрузочный тест, ротация токенов, бэкап заметок/аудита, стоимость и квоты;
- свести main-план с §12–13 после мержа PR #130.

Не делай «на всякий случай»: не сканируй чужие сети, не меняй чужие сервисы, не устанавливай софт «чтобы было». Если чего-то нет в файлах — этого не существует.
```

## Приложение: полезное по DSH (проверить в новой сессии)

- Версия `0.2.2-rc.5`; все 45 релизов prerelease, стабильных 0; обновление — отдельным решением.
- Песочница ограничивает только файловые эффекты; сеть и процессы — нет; у нас `workspace-write`.
- Выгрузка журнала сессий отключена; `/feedback` отправляет историю — не использовать без нужды.
- Сессии локальны, синхронизации между установками нет; экспорт ZIP/Markdown есть, импорта нет.
- DSH — MCP-клиент: stdio/streamable-http, `mcp__<server>__<tool>`, таймаут 60 с, инструкции ≤32 КБ.
- Perplexity: custom connectors работают (1С подтверждает); API key снимает OAuth-проблемы; deferred discovery — в Agent API нужен `max_steps`.
- Share-ссылки Perplexity: 403 Cloudflare; Comet-экспорт работает.
- iPhone: Telegram-расширения в Share Sheet нет; PWA share_target нет; `/link` — только Safari.
- PWA/push: `@stratum/push` 0.1.0; deeplink `?session=`; push только с домашнего экрана.

### Плагины: кандидаты и отказы

- Кандидаты на аудит (не ставить сейчас): `dsh-find-plugin` 0.4.0, `dsh-context` 0.91.0, `dsh-fast` 0.2.33, `dsh-codex-port` 0.4.25.
- `dsh-plugin-safe-install` — в npm нет; `dsh-billing`/`dsh-im`/`dsh-save-money` — август, не развиваются.
- Не брать: `dsh-pocket`, `dsh-im`, `dsh-remote`, `dsh-our-free-model`, `dsh-Go`, `dsh-desktop`, `sandbase-skills`, `dsh-reverse-skill`.

### Что проверить

- [ ] PR #130 и ветка: не дублировать; статус, тесты, решения §12–13.
- [ ] Деплой stratum-mcp и NPM, токены, health.
- [ ] Установка DSH-бандла и оба инструмента.
- [ ] Perplexity-коннектор и аудит.
- [ ] API дашборда: поля, частота, свежесть.
- [x] ~~1С-MCP: транспорт/авторизация/доступность~~ — снято владельцем 2026-12-07, в работу не берём.
- [ ] Share Sheet iPhone и правило ссылок.

## Ссылки

- [План](2026-12-06-dsh-7-mcp-plan.md), [сводка и долги](2026-12-07-perplexity-session-recap.md)
- [stratum-mcp.md (ветка)](https://github.com/vdovets/Stratum/blob/feat/stratum-mcp-7/docs/stratum-mcp.md), [infra/stratum-mcp/README.md (ветка)](https://github.com/vdovets/Stratum/blob/feat/stratum-mcp-7/infra/stratum-mcp/README.md)
- [Research inbox](../../projects/crypto/docs/research-inbox.md)
- [Плагины DSH](../dsh-plugins.md), [Push](../push.md), [PWA iOS](../pwa-ios.md), [Telegram-мост](../telegram-bridge.md)
- [Control and safety](../control-and-safety.md)
