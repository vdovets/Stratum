# @stratum/no-ai-window 0.1.0

Мягкое красное окно решений в DSH: перед работой показывает, можно ли просьбу
выполнить без ИИ (скрипт / математика / кэш / пресет), что даст правило, затрату,
анализ и максимальный путь без модели.

- Хост: `GET /api/stratum-no-ai/state`, `POST /api/stratum-no-ai/check` (`{request}`)
  — считает детерминированно, без сети и без секретов; результат кладёт в
  `var/no-ai/last.json`.
- Клиент: пункт «Проверка» в сайдбаре, страница с полем просьбы и красной карточкой
  (приглушённые красные тона, без резких заливок).
- Ядро `core.mjs` используется и CLI `scripts/no-ai-check.mjs`.
- Тесты: `node --test test/*.test.mjs`.

## Включение

`plugin_manager install_bundle /workspace/infra/dsh-no-ai-window` + рестарт DSH
(клиентская половина вступает в силу через HMR/перезагрузку). Откат —
`plugin_manager remove_bundle @stratum/no-ai-window`.
