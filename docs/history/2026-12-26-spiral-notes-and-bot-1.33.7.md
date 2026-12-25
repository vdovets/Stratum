# spiral-notes 0.4.0 и бот 1.33.7 — 2026-12-26

- Что: установлен `@stratum/spiral-notes` 0.4.0 (E6.6/E6.9/E6.10) и выложен мост tgbridge 1.33.7 (E6.10: голос → черновик заметки, команда `/note`).
- Аудит перед установкой: **SAFE**, свой локальный код (`docs/dsh-plugins.md`, строка аудита 26.12); `plugin_manager install_bundle` выполнен после фиксации аудита в main (PR #1314, merge `60fae954`).
- Установка плагина: `plugin_manager install_bundle /workspace/infra/spiral-notes` → `@stratum/spiral-notes 0.4.0`, `application: applied`, version `0.4.0`; host-маршрут `POST /api/stratum-notes/transcribe` активен: пустое тело → `400 {"ok":false,"error":"пустое аудио"}`, GET → `404`; аудио уходит только на локальный `STT_URL` (по умолчанию `http://stt:9000/asr`), заметки/цитаты остаются в `localStorage`; клиентская кнопка «Заметки» — после обновления страницы.
- Откат плагина: `plugin_manager remove_bundle @stratum/spiral-notes` (при необходимости перезагрузить DSH).
- Деплой бота: полигон `bash scripts/tgbridge-test-sync.sh --apply` → `tgbridge-test` 1.33.7, `/health` ok:true; прод `bash scripts/deploy-tgbridge.sh --no-portal` → `/health` `{"ok":true,"version":"1.33.7",...}`; тег `tgbridge-v1.33.7` на `60fae954`; бэкап `/opt/stacks/tgbridge/app.bak-20261225-220433`; `recon-run --report` → расхождений нет, бот 1.33.7.
- Откат бота: скопировать `/opt/stacks/tgbridge/app.bak-20261225-220433` в `/opt/stacks/tgbridge/app` и Restart контейнера `tgbridge`; журнал — `docs/tgbridge-deploy-log.md`.
- Проверки: `node --test infra/spiral-notes/test/*.test.mjs` — 9/9; `plugin_manager` — `applied`; `/health` — 1.33.7 ok; `recon-run` — 0 расхождений. Первая автозапись в `.cache/tgbridge-deploy-log.md` не сработала на пустом файле — запись добавлена в `docs/tgbridge-deploy-log.md` вручную.
