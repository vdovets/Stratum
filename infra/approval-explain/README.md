# @stratum/approval-explain

Разбор окна подтверждения DSH человеческим языком: что произойдёт, где, чем
рискованно, как откатить. Часть системы контроля — см. `docs/control-and-safety.md`.

- Окно подтверждения: блок «Риск / Что будет / Где / Почему / Детали» над кнопками.
- Ответ на подтверждение плагин не принимает — только объясняет.
- Откат: `plugin_manager remove_bundle @stratum/approval-explain`.

Установка:

```
plugin_manager install_bundle /workspace/infra/approval-explain
```
