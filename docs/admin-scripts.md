# Админ-операции — скриптами, без ИИ (16.12.2026)

Правило владельца: всё, что делается детерминированно, — только скриптом/командой,
модель токены не тратит. ИИ выбирает операцию и читает итог; если скрипта нет —
сначала пишем скрипт (PR), потом запускаем. Новый скрипт — строка в этой таблице в
том же PR.

| Операция | Точка входа | Проверка | Откат |
|---|---|---|---|
| Синхронизировать `/workspace` | `git -C /workspace pull --ff-only` | `git status` чист, `bash scripts/preflight.sh` | `git reset` запрещён; откат — `git revert` в PR |
| Проверки перед PR | `node scripts/pr-ready.mjs`; `node scripts/one-gate.mjs` | итог зелёный; `links-check.mjs`, `check-secrets.sh`, `portal-sync.mjs --check` | — |
| NPM upstream keepalive | на хосте stratum из `/srv/stratum/volume` (после мержа): `bash scripts/npm-upstream-keepalive.sh --status` / `--check` / `--apply [--keepalive 32]` / `--rollback [<бэкап>]` / `--smoke`; из контейнера: `ssh agent@82.23.177.216 -p 2222 'sudo -n bash -s -- --apply' < scripts/npm-upstream-keepalive.sh`; порядок — `docs/npm-upstream-keepalive.md` | `--check` (все proxy_host статические, `upstreams.conf` и `http_top.conf` на месте) + `docker exec npm nginx -t`; `--smoke` (HTTP/SSE_BYTES) | `--rollback` или `<бэкап>/rollback.sh` (вернёт `proxy_host`, `http_top.conf`, удалит `upstreams.conf`, `nginx -t` + reload); бэкапы в `inbox/backups/<штамп>-npm-upstream/` |
| Защищённая операция | `bash scripts/op-guard.sh --name <имя> --backup '…' --run '…' --verify '…' --rollback '…'`; журнал `var/ops-journal.log` | код 0 и строка `ok`; `node --test scripts/op-guard.test.mjs` | автоматический `--rollback` при ошибке run/verify (коды 3–6) |
| Реестр опыта | `node scripts/experience.mjs --check` / `--query "…"` / `--list`; `docs/experience/registry.json` | `--check`: уникальные id, пути `check`/`source` существуют; тест `scripts/experience.test.mjs` | `git checkout -- docs/experience/registry.json` |
| Ритуалы сессии | `node scripts/session-ritual.mjs --start` (чек-лист) / `--check` (карточка ветки, индекс, журнал) | код 0 и «ритуал в порядке»; тест `scripts/session-ritual.test.mjs` | исправить карточку/индекс; `git checkout --` изменённых артефактов |
| Страж AGENTS | `node scripts/agents-rule-guard.mjs --base origin/main` (в one-gate) | код 0: новые строки AGENTS имеют ссылку или скрипт/команду; тест `scripts/agents-rule-guard.test.mjs` | `git checkout -- AGENTS.md` или добавить ссылку/команду |
| Шаблон внешнего моста | `docs/templates/external-bridge.md` + `infra/laptop-bridge` | чек-лист из 7 пунктов; `probe` до «готово» | остановить процессы, снять задачу, вернуть бэкап |
| Проверка AGENTS | кнопка «Проверить AGENTS» в панели «Гейт» DSH (`infra/dsh-one-gate/client.js`) или `node scripts/agents-rule-guard.mjs --base origin/main` + `node scripts/agents-diet.mjs --dry --json` | оба кода 0; тесты `scripts/agents-rule-guard.test.mjs`, `infra/dsh-agent-diet/test/*.test.mjs` | `git checkout --` AGENTS/скриптов; откат плагина из бэкапа `profile-backups` |
| Карта инструментов | `node scripts/tools-map.mjs --check` / `--write` / `--query "…"`; вкладка «Инструменты» портала (`docs/portal/tools.md`) | карта актуальна; тест `scripts/tools-map.test.mjs` | `git checkout -- docs/tools/registry.json docs/portal/tools.md` |
| Каталог админ-скриптов (только чтение) | `node scripts/admin-scripts-catalog.mjs --check` / `--write`; раздел во вкладке «Инструменты» портала (`docs/portal/tools.md`) | `admin-scripts-catalog: N операций, каталог актуален`; тест `scripts/admin-scripts-catalog.test.mjs` | `git checkout -- docs/admin-scripts.md docs/portal/tools.md` |
| Карты портала (авто) | `node scripts/maps-sync.mjs --write` / `--check`; выполняют выкладка портала и таймер analytics-refresh | `maps-sync: 4/4 ok` после `--write`; тест `scripts/maps-sync.test.mjs` | откат автомата — `git revert` PR; живой портал — выкладка предыдущего коммита (бэкап `html.bak-<штамп>`) |
| Каталог всех скриптов и выключатели | `node scripts/scripts-catalog.mjs --check` / `--write`; вкладка «Скрипты» портала (`docs/portal/scripts.html`); API `/scripts/state`, `/scripts/toggle` | `scripts-catalog: N скриптов, M выключателей, реестр актуален`; тест `scripts/scripts-catalog.test.mjs` | `git checkout -- docs/scripts/registry.json docs/portal/scripts.html`; состояние — удалить `var/script-switches.json` (все включены) |
| Выжимка веб-страницы | `node scripts/web-text.mjs <url> [--out файл] [--stats] [--query "слово"] [--links] [--stdout]` | код 0, файл/статистика; тест `scripts/web-text.test.mjs` | `--out` пишет только указанный файл (бэкап/удаление вручную); сеть в прод не пишет |
| Метаданные картинки | `node scripts/image-info.mjs <файл> [--json] [--ocr]` | формат/размер/sha256; тест `scripts/image-info.test.mjs` | только чтение |
| OCR в контейнере (tesseract) | `bash scripts/install-ocr.sh --check` / `--apply` / `--rollback` | `ocr: tesseract rus+eng на месте`; проверка в скрипте | `bash scripts/install-ocr.sh --rollback` (бэкап dpkg — `inbox/ocr-dpkg.before`) |
| Проверка правила «сначала софт» | `node scripts/software-first-check.mjs` | `software-first: правило R-26 на месте`; тест `scripts/software-first-check.test.mjs` | `git checkout -- AGENTS.md docs/no-ai-first.md docs/rules/registry.json` |
| Деплой бота/моста | `bash scripts/deploy-tgbridge.sh` | `curl` `/health`; журнал деплоя | `app.bak-<штамп>` |
| Выкладка портала | `bash scripts/deploy-tgbridge.sh --portal-only` | тег `portal-v<версия>`, `portal-live-check.mjs`, `curl` страницы | откат из `html.bak-<штамп>` / `git revert` + повторная выкладка |
| Журнал | `scripts/journal-deploy.sh`, `scripts/journal-publish.sh` | строки в `docs/journal-deploy-log.md`, RU/EN 200 | выкладка предыдущего коммита |
| Live-плагины DSH | свои `link:`-плагины (исключение из `plugin_manager` — `docs/dsh-plugins.md` § Live-обновление): на хосте из `/srv/stratum/volume` `sudo bash scripts/dsh-install-plugins.sh <stamp> <dsh-…>`; откат — `--rollback <stamp> <dsh-…>` (из контейнера — `ssh agent@82.23.177.216 -p 2222 'cd /srv/stratum/volume && sudo -n bash scripts/dsh-install-plugins.sh …'`); бэкап в `/opt/stacks/dsh/home/profile-backups/<stamp>`, строгий `diff -rq` | версии в `/opt/stacks/dsh/home/plugins-live/*/package.json` | `--rollback <stamp> <dsh-…>` |
| Рестарт DSH | на хосте из `/srv/stratum/volume`: `sudo bash scripts/dsh-restart-dsh.sh <stamp> <session-id> "node /root/.dsh/plugins-live/verify-main.mjs" "<промт ok>" "<промт отката>" -- <dsh-…>` — sleep 15 → `docker restart dsh` → verify → `prompt-session.mjs`; при сбое плагины из `<stamp>` и повторный рестарт. Проверка без рестарта — `node scripts/dsh-restart-guard.mjs` | `/api/stratum-token-tweaks/state` (версия), вкладка, `token-report --schema` | плагины из `<stamp>` + рестарт (сам скрипт при сбое verify) |
| Снимки | `node scripts/releases.mjs --write`, `node scripts/inventory.mjs --write`, `node scripts/sessions-index.mjs` | `git diff` как ожидается | `git checkout --` файла снимка |
| Карта знаний | `node scripts/knowledge-map.mjs --write` / `--accept` | `--query` | `git checkout -- docs/knowledge-map.md` |
| Очередь долгов | бэкап `cp inbox/duty/ledger.md inbox/duty/ledger.bak-$(date +%Y%m%d-%H%M).md`, затем append строки (не заменять по grep) | `tail inbox/duty/ledger.md` | из бэкапа |
| Отчёты | почта SMTP / Telegram-скрипты (`github-mail.mjs`, `journal-digest.sh`, …) | лог отправки | — |
| Мост ноутбука | `infra/laptop-bridge/laptop/bridge.bat` (один самодостаточный файл, админ сам поднимается; `-All`/`-Status`/`-Sensor`/`-Tunnel`/`-Stop`/`-InstallTask`/`-RemoveTask`; локальные `-D 1080` и `-L 13389` для SOCKS/XRDP) | с сервера `node infra/laptop-bridge/probe.mjs --host laptop-proxy --port 8412 --timeout 60000 --call sensor_usage` | на ноутбуке: `Stop-Process pwm`; закрыть окно туннеля (или `Stop-Process ssh`); `Unregister-ScheduledTask -TaskName dsh-laptop-bridge -Confirm:$false`; `git checkout --` правок скрипта |
| x-ui (резервный VPN) | `bash infra/x-ui/deploy.sh` (из /workspace после мержа: бэкап → compose config → Portainer → проверки → автооткат); `node scripts/portainer-stack.mjs export <name> <dir>` / `delete <name> --backup <dir>`; порядок — `infra/x-ui/README.md` | `node scripts/portainer-stack.mjs status x-ui`; `ss -ltnp` (443 NPM, 2053 loopback, 8443 опубликован Docker); `curl -I` nginx/core | `<бэкап>/rollback.sh` (вернёт прежний compose или удалит новый стек с бэкапом); данные — `/workspace/inbox/backups/<штамп>-x-ui/` |
| XRDP + XFCE | `ssh ... 'sudo -n bash -s' < infra/xrdp/install-xrdp.sh`; порядок — `infra/xrdp/README.md` | `systemctl is-active xrdp`; `ss -ltnH` — только `127.0.0.1:3389`; `ufw status` — 3389 не открыт | `/srv/stratum/volume/inbox/backups/<штамп>-xrdp/rollback.sh` |
## Где записано правило
- Глобально у владельца: `/root/.dsh/AGENTS.md` (`owner-token-rule`);
- проект: `AGENTS.md` § «Админ-операции — скриптами»;
- [docs/no-ai-first.md](no-ai-first.md).

## Как утвердить новую админ-операцию
Владелец говорит «да» один раз на правило/скрипт; после этого агент запускает скрипт
без обсуждения, а новая операция попадает сюда и в `AGENTS.md` тем же PR.
