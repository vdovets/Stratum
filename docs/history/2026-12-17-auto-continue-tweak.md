# Твик `autoContinue` — тихие рестарты и разрывы (17.12.2026)

Основание: просьба владельца (17.12) + правило «твик с галкой»; PR #969
(https://github.com/vdovets/Stratum/pull/969, merge `6fe35163`).

## Что сделано

- `@stratum/token-tweaks` 0.2.3: ключ `autoContinue` (по умолчанию `true`) и галка
  **«Тихие рестарты и разрывы»** в панели «Экономия» (`var/token-tweaks.json`).
- `scripts/prompt-session.mjs`: динамический IP контейнера (`containerBaseUrl`),
  при `autoContinue=false` досылка пропускается; `scripts/dsh-restart-dsh.sh`
  копирует скрипт из чекаута в `/tmp/stratum-prompt-session.mjs` и использует его.
- `@stratum/reconnect` 0.1.2: при включённой галке чип связи скрыт (тихий режим),
  при выключенной — показывается; авто-реконнект и починка журнала работают всегда.
- Правило проекта: `AGENTS.md` § «Твик с галкой», `docs/agents-details.md`.

## Выкладка и проверка

- Установлено: `token-tweaks 0.2.3` + `session-handoff 0.2.3` в `plugins-live`
  (`dsh-install-plugins.sh 20261217-tweaks-handoff-023`, бэкап
  `/opt/stacks/dsh/home/profile-backups/20261217-tweaks-handoff-023`); `reconnect 0.1.2`
  — в live-цель `/workspace/infra/dsh-reconnect` (бэкап `.../20261217-reconnect-012/dsh-reconnect`);
  `pwa-brand 0.4.0` — в `/workspace/infra/dsh-pwa` (бэкап `.../20261217-pwa-brand-040/dsh-pwa`).
- Рестарт DSH: verify OK (`grep 0.2.3/0.1.2/0.4.0` + curl по динамическому IP),
  `prompt-session` один раз получил 401 на старом launch-токене, затем
  `prompted session-44fa6bd3-2af`; `var/deferred-live.json` → `status=ok`.
- Проверено после рестарта: `/api/stratum-token-tweaks/state` → version 0.2.3,
  `settings.autoContinue=true`, `catalogKey=true`; бандл `@stratum/reconnect`
  содержит `autoContinue` и `quietFromState` (HTTP 200).

## Откат

```bash
bash scripts/dsh-install-plugins.sh --rollback 20261217-tweaks-handoff-023 dsh-token-tweaks dsh-session-handoff
cp -a /opt/stacks/dsh/home/profile-backups/20261217-reconnect-012/dsh-reconnect/. /srv/stratum/volume/infra/dsh-reconnect/
# затем рестарт DSH и перезагрузка страницы
```
