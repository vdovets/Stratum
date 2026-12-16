# Пресеты инструментов Spiral Home

- `minimum.patch.yml` — пресет `minimum` («Минимум», order 10) на основе канонического
  `@deepseek-ai/dsh-web-app/presets/ptc.patch.yml`: полная композиция плагинов агента;
  сейчас отличается от `ptc` только id/name/description/order — это **базис для пилота**.
- Далее: урезать `plugins` (оставить persona, agent-instructions, time-context, tool-bash,
  tool-fs (read/edit), tool-fs-search, tool-jobs, skill-filesystem/tool-skill; без MCP-
  клиентов, офиса, тяжёлых групп; MCP — в `plugins` пресетов «Админ»/«Планер»),
  опционально `tool-restrict` (allow/deny) как страховка; включить патч в профиль и
  замерить `node scripts/token-report.mjs --schema` в новой сессии (`agentPreset: minimum`).
- Смена пресета/набора инструментов ломает provider prefix-кэш — только новая сессия.
- Откат: не выбирать `minimum` / убрать патч — вернётся `standard`.

Обновление 16.12: `minimum.patch.yml` урезан — удалены skill-filesystem/tool-skill, tool-schedule, planning (plan-mode), delegation (subagent/fork/workflow), tool-web, tool-executor-ptc, present, tool-office, plugin-manager/market. Остались: persona, agent-instructions, time-context, tool-bash/pwsh, tool-fs (read/edit), tool-fs-search, tool-jobs, command-goal, tool-goal, compaction, tool-ask-user, tool-todo. MCP-клиенты в минимум не входят — только в пресетах «Админ»/«Планер».
