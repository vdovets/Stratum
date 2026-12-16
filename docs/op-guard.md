# op-guard — защищённая админ-операция

Обёртка для команд, у которых уже есть бэкап, выполнение, проверка и откат:

```bash
bash scripts/op-guard.sh --name deploy-x \
  --backup 'cp -a dir dir.bak' \
  --run 'bash scripts/deploy-x.sh' \
  --verify 'test -f dir/ok' \
  --rollback 'rm -rf dir && mv dir.bak dir'
```

- Бэкап обязателен: его ошибка = операция не начинается (код 2).
- Ошибка `--run` или `--verify` вызывает `--rollback`; коды 3/5 — откат удался, 4/6 — откат не удался.
- Журнал — `var/ops-journal.log` (TSV: время, статус, имя), можно указать `--journal`.
- Сами команды остаются идемпотентными скриптами; `op-guard` не заменяет `--rollback` и тесты конкретной операции.
- Текущие специализированные обёртки (`dsh-install-plugins.sh`, `dsh-restart-dsh.sh`) уже делают это сами; `op-guard` — общий каркас для новых операций.
