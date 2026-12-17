# tool-restrict (для пресетов Spiral UI)

Маленький Cordis-плагин для `plugins` пресета: слушает `agent/created` и в `agent.ctx`
вызывает `agentCtx.tools.restrict({allow, deny})` через `agentCtx.effect` (события
`dispose` в Cordis нет). Конфиг: `{ "allow": [...], "deny": [...] }`; конфиг без
полей — no-op. В preset-scope restrict не работает: ограничение из preset-слоя
маскирует собственные инструменты пресета при взгляде из дочернего agent-scope
(живой замер 17.12 с `allow: []` оставил только edit/read), а явные имена там не
проходят проверку `restrictableNames` (нужны agent-scope/глобальные). В agent.ctx
`restrictableNames` — глобальные и пресетные инструменты, поэтому allow перечисляет
свои 16/19/19/27 плюс `tool_search` (17/20/20/28 имён allow); собственные регистрации agent-scope остаются. Глобально в профиль
не ставится — `tools.restrict()` в глобальном контексте бросает ошибку. Смена
набора инструментов ломает provider prefix-кэш — применяется только к новой сессии.


`tool_search` в allow нужен только при глобальном `@stratum/deferred-tools`; если его в профиле
нет, плагин сам убирает это имя из allow (иначе DSH отверг бы неизвестный глобальный инструмент).