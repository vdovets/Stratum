# @stratum/agent-diet 0.1.0

Недельный страж главного файла правил без ИИ: считает байты/строки/токены/разделы
`AGENTS.md`, показывает крупнейшие разделы, тренд и отдаёт отчёт.

- Хост: `GET /api/stratum-agent-diet/state` — анализ + готовый текст отчёта.
- Ядро `core.mjs` используется CLI `scripts/agents-diet.mjs` (он же шлёт отчёт
  почтой SMTP и короткую строку в Telegram и возвращает код 1 при раздутии).
- Тесты: `node --test test/*.test.mjs`.

Включение — `plugin_manager install_bundle /workspace/infra/dsh-agent-diet`;
откат — `plugin_manager remove_bundle @stratum/agent-diet`.
