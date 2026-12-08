# Perplexity MCP 3 — мост Stratum: P2 по порядку

- Дата: 2026-12-08
- Ветки: `feat/mcp3-loadtest-1` (нагрузочный тест), дальше — по одному PR на пункт
- Деревья: `.agents/worktrees/mcp3-loadtest`
- PR: #249 — нагрузочный тест (ждёт ревью и мержа владельца)
- Предыдущая сессия: [2026-12-07-perplexity-mcp-2](2026-12-07-perplexity-mcp-2.md)
- «да» владельца 2026-12-08 на четыре пункта: нагрузочный тест, ротация токенов,
  бэкап аудита и research-заметок, страница портала про мост
  ([backlog](../backlog.md), раздел «Паритет агентов»)

## 1. Что сделано в этой сессии

1. **Нагрузочный тест моста (P2-1)** — скрипт
   [`scripts/mcp-loadtest.mjs`](../../scripts/mcp-loadtest.mjs) (в `scripts/`, не в `infra/`):
   `GET /healthz` и `POST /mcp tools/list`, последовательный и параллельный режимы,
   бюджет клиента 60/мин с отказом при превышении, валидация тела ответа, токен только
   из файла/переменной и никогда в выводе. Тесты — 13, подключены к CI (job `plugins`).
   Прогон в проде 2026-12-08 22:31–22:35 МСК, клиент `dsh`; цифры и ограничения замера —
   [stratum-mcp.md](../stratum-mcp.md) §9.

## 2. Что осталось

- P2-2 ротация токенов stratum по расписанию (`infra/` + скрипты выдачи/отзыва);
- P2-3 бэкап журнала аудита и research-заметок: включить в restic и проверить
  восстановление по [backup-checks.md](../backup-checks.md);
- P2-4 страница портала про мост (`PR-` в реестре и матрице, `docs/portal/build.py`,
  выкладка `--portal-only`, ревью `ui-review`).

## 3. Как повторить проверку

```bash
git -C /workspace pull --ff-only
cd /workspace && node --test scripts/mcp-loadtest.test.mjs      # 13 тестов, сеть не нужна
node scripts/mcp-loadtest.mjs --health-only --health-requests 120   # «дверь» моста
curl -s https://mcp.offlinenet.io/healthz
```

Для замера `/mcp` нужен токен клиента: он лежит в `/opt/stacks/stratum-mcp/secrets/<клиент>.token`
на хосте; в контейнере агента — копия в `/tmp/dsh-secrets/<имя>` (600), после прогона удаляется.
