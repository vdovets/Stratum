# Прод-действия 18.12.2026: portal-v1.47.0, Spiral UI 0.9.2, pwm3

## Что сделано
- **Портал `portal-v1.47.0` выложен** по «да» владельца: `bash scripts/deploy-tgbridge.sh --portal-only` из дерева `prod-actions-1218` на `origin/main` `f8489ec9`; сборка 158 файлов; тег `portal-v1.47.0` отправлен; запись `/opt/stacks/journal/deploys.jsonl` (15:35:09Z); бэкап `/opt/stacks/portal/html.bak-20261218-153455`.
- **Spiral UI 0.9.2** в живом дереве `/workspace/infra/spiral-home` (выложено PR #1062, бэкап `/workspace/.cache/backups/20261218-spiral-home-092`, версия 0.9.2); после рестарта DSH 16:10:37Z активна: `state` → 0.9.2, `noAi.rule.id=R-27`.
- **Pwm3 применён** 16:10:22Z: бэкап live-compose `/workspace/inbox/backups/20261218T154253Z-dsh-pwm3/compose.yml`; заменён только тег `pwm2→pwm3` в `compose-pwm3.yml` (лимиты и `NODE_OPTIONS` сохранены); отложенный systemd-скрипт `dsh-pwm3-apply-1218` проверил образ/health/401/tesseract/плагины и при сбое вернул бы `pwm2`; лог `/workspace/.cache/dsh-pwm3-apply.log`: `verify ok=1 pub_ok=1 tess=tesseract 5.3.0 dsh=0.2.2-rc.5`.

## Проверка
- `portal-live-check` (`spiral.html`, `journal-tests.html`, `mechanics.html`, `plugins.html`) — 401 (Access List, норма); на хосте `v1.47.0`, страницы `mechanics.html` и `journal-tests.html` присутствуют.
- После рестарта 16:10:37Z: `docker inspect dsh` → `stratum/dsh:0.2.2-rc.5-pwm3` running, IP 172.20.0.5, публичный `https://agents.offlinenet.io/` → 401; `/api/stratum-spiral-home/state` → 0.9.2 + `noAi` R-27; `/dispatcher` → 200 (30 работ, order 1..N), `/editorial` → 200 (14 items); `one-gate` state → 0.1.2, ok:true; `tesseract` → 5.3.0, `dsh` → 0.2.2-rc.5.

## Откат
- Портал: вернуть `html` из `/opt/stacks/portal/html.bak-20261218-153455` по правилам `scripts/deploy-tgbridge.sh`; тег/журнал — по `docs/portal/CHANGELOG.md`.
- Spiral UI: `bash scripts/dsh-spiral-home-deploy.sh --rollback 20261218-spiral-home-092` + рестарт DSH.
- pwm3: отложенный скрипт сам возвращает `compose.yml` (pwm2) при неудаче; вручную — `node scripts/portainer-stack.mjs deploy dsh /workspace/inbox/backups/20261218T154253Z-dsh-pwm3/compose.yml` (после возврата из бэкапа).
