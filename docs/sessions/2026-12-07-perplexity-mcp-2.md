# Perplexity MCP 2 — мост Stratum: состояние сессии

- Дата: 2026-12-07
- Ветки: `feat/inbox-slice-2-1` (слайс 2 research inbox), `docs/mcp-2-1` (документы, аудиты, Share Sheet)
- Деревья: `.worktrees/inbox-2`, `.worktrees/mcp-2-docs`
- PR: #168 — слайс 2 (`/inbox`); документный PR — ссылка в `docs/sessions/active.md`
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

## 4. Что осталось (по порядку)

1. Аудит четырёх плагинов-кандидатов (`dsh-find-plugin`, `dsh-context`, `dsh-fast`,
   `dsh-codex-port`) — вердикт и строка в [docs/dsh-plugins.md](../dsh-plugins.md);
   без установки без «да».
2. Share Sheet на iPhone: «копирование ссылки» как штатный путь — документация и проверка.
3. P2: страница портала про сам MCP-мост (`PR-` в реестре), нагрузочный тест,
   ротация токенов по расписанию, бэкап аудита и заметок.
4. После мержа — уборка деревьев и веток (шаг 13 «Параллельных сессий»).

## 5. Как повторить проверку

```bash
bash scripts/preflight.sh
curl -s https://mcp.offlinenet.io/healthz
node scripts/portainer-stack.mjs list | grep stratum-mcp
cd projects/tgbridge && npm test
node scripts/links-check.mjs
```
