---
topic: Perplexity MCP 2 — мост Stratum
branch: feat/inbox-slice-2-1 + docs/mcp-2-1
worktree: не зафиксировано
pr: '#168, #170'
status: ждёт ревью
date: 2026-12-07
guards: не прогонялись
legacy: true
---
# Perplexity MCP 2 — мост Stratum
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
# Perplexity MCP 2 — мост Stratum: состояние сессии

- Дата: 2026-12-07
- Ветки: `feat/inbox-slice-2-1` (слайс 2 research inbox), `docs/mcp-2-1` (документы, аудиты, Share Sheet)
- Деревья: `.worktrees/inbox-2`, `.worktrees/mcp-2-docs`
- PR: #168 — слайс 2 (`/inbox`), мерж за владельцем; #169 — 1С и состояние сессии (влит 07.12);
  #170 — аудит четырёх плагинов и Share Sheet (авто-мерж)
- Предыдущая сессия: «Perplexity MCP — мост Stratum» (`feat/stratum-mcp-7`, PR #130, #153, #158, #161)

## 1. Проверка старта (факты, не память)

Первым шагом — `bash scripts/preflight.sh`, затем факты по мосту:

| Что | Проверка | Результат |
|---|---|---|
| стек | `node scripts/portainer-stack.mjs list` | `15 stratum-mcp endpoint 3 status 1` ✅ |
| NPM host | `grep server_name /data/nginx/proxy_host/15.conf` (контейнер `npm`) | `mcp.offlinenet.io` ✅ |
| сертификат | `ssl_certificate … /etc/letsencrypt/live/npm-17/` | id 17 ✅ |
| health | `curl -s -o /dev/null -w %{http_code} https://mcp.offlinenet.io/healthz` | `200`, тело `{"ok":true,"service":"stratum-mcp","version":"0.1.0"}` ✅ |
| без токена | `POST /mcp` без заголовка | `401` ✅ |
| бандл DSH | `plugin_manager list_plugins` → `include:stratum-mcp` | `enabled: true`, `fiberPhase: active` ✅ |
| инструменты | вызов `mcp__stratum__market_snapshot` | вернул цену/фандинг/OI/доминацию, `updated_at` свежий ✅ |
| коннектор Perplexity | `audit.jsonl` в контейнере `stratum-mcp` | `perplexity market_snapshot ok` (2026-12-07 00:21 UTC) ✅ |
| Kuma | `status.offlinenet.io/api/status-page/heartbeat/stratum` | монитор `21 stratum-mcp`, последний beat `status 1`, 30 мс ✅ |

Аудит читается только через `docker exec` (Portainer API) и только на чтение:
`/opt/stacks/stratum-mcp/data/audit.jsonl` в контейнере `dsh` не смонтирован.

## 2. Слайс 2 research inbox — сделан в PR #168

`/inbox <url>` в боте: публичный текст статьи или субтитры YouTube → экстрактивная
выжимка 3–6 пунктов с таймкодами → JSON-заметка в `projects/crypto/data/research/`
(gitignored). Поля — по §3.1 плана [research inbox](../../projects/crypto/docs/research-inbox.md#7-план-v1-2026-12-07-после-mcp-моста):
`summary_source: stratum`, `verified: false`, `raw_text` + срок 12 месяцев.

- Честный отказ: нет субтитров, paywall/JS, не-текст, тело > 512 КБ, сеть, HTTP-ошибка.
- Границы: http(s) без логина; приватные адреса (SSRF) и share-ссылки Perplexity не читаются.
- Тесты: `test/inbox.test.js` (9), полигон; весь набор 419/419.
- Документация: [telegram-bridge.md](../telegram-bridge.md), [research-inbox.md](../../projects/crypto/docs/research-inbox.md).
- Деплой бота — после «да»; в проде 1.13.0, ветки 1.14.0 и 1.15.0 ждут деплоя.

## 3. Решения сессии

- **1С-ERP MCP → DSH — снято владельцем 2026-12-07.** Сервер принадлежит владельцу и
  подключён к его Perplexity Pro; в DSH не подключаем. Запись — [backlog](../backlog.md)
  «Паритет агентов», [план](../sessions/2026-12-06-dsh-7-mcp-plan.md) §10,
  [итоги прошлой сессии](../sessions/2026-12-07-perplexity-session-recap.md).
- **projects/tgbridge правит эта сессия** по «да» владельца; сессия бота тему не трогает
  (согласовано в чате 2026-12-07).

## 4. Сделано и что осталось

Сделано в этой сессии:

1. **Слайс 2 research inbox** — `/inbox <url>`, PR #168 (13 файлов, 9 новых тестов, мост 419/419).
2. **Аудит четырёх плагинов-кандидатов** — раздел «Аудит 2026-12-07» в [dsh-plugins.md](../dsh-plugins.md),
   PR #170: `dsh-find-plugin` 0.4.0 — LOW, `dsh-context` 0.91.0 — REVIEW, `dsh-fast` 0.2.33 — LOW,
   `dsh-codex-port` 0.4.25 — REVIEW (апдейтер и `~/.codex`). Ничего не устанавливалось.
3. **Share Sheet iPhone** — [share-sheet-ios.md](../share-sheet-ios.md) (DC-24), PR #170:
   расширения Telegram нет, Web Share Target на iOS не работает; штатный путь — «копировать ссылку» → `/inbox`.
4. **P0 моста закрыт фактами** — Kuma 21 и коннектор Perplexity отмечены сделанными в
   [backlog](../backlog.md) с проверками.

Осталось (записано строками в [backlog](../backlog.md), без выполнения):

- P2: страница портала про мост (`PR-` в реестре), нагрузочный тест, ротация токенов по расписанию,
  бэкап аудита и research-заметок. Три последних — `infra/`, ждут «да»; портал — отдельный PR с `ui-review`.
- Деплой бота 1.15.0 — после «да» (сейчас в проде 1.14.0, 59 команд).
- Уборка деревьев `.worktrees/inbox-2` и `.worktrees/mcp-2-docs` после мержа PR.

## 5. Как повторить проверку

```bash
bash scripts/preflight.sh
curl -s https://mcp.offlinenet.io/healthz
node scripts/portainer-stack.mjs list | grep stratum-mcp
cd projects/tgbridge && npm test
node scripts/links-check.mjs
```

## Обновление 2026-12-08 (переход)

- **PR #168 влит**, бот в проде **1.16.1**; `/inbox` есть в контейнере
  (`grep -c "cmd === '/inbox'"` = 1), `/health` — `ok`. Блокер версии снят: PR #174 влит
  (его версия ушла выше, наш 1.15.0 сохранился).
- **Установлен `dsh-fast` 0.2.33** (штатный установщик, `applied`, инструмент `fast_report`).
  **`dsh-find-plugin` 0.4.0 отклонён DSH**: несовместим с рантаймом 0.2.2-rc.5
  (peer `dsh-tools` 0.1.x), exemption не выдавали. **`dsh-context` и `dsh-codex-port`
  не ставим** — решение владельца «пока нет», безопасность приоритетнее.
- **«да» владельца 2026-12-08** записаны в [backlog](../backlog.md): нагрузочный тест,
  ротация токенов, бэкап аудита и research-заметок — исполнять в следующей сессии;
  страница портала — тоже (PR- в реестре, ui-review).
- Долгов после этой сессии не осталось: всё либо сделано, либо строки с «да» в backlog.
