---
topic: Liveshare relay — шеринг сессий DSH по ссылке
branch: fix/liveshare-panel-opaque
worktree: .worktrees/liveshare-panel-fix
session: session-a48c4326-8c4a-46fd-90dc-04e728b0bb75
prs: [1364, 1365, 1366, 1367, 1368, 1369]
pr: —
status: в работе
state: active
last-touched: 2027-01-02
date: 2027-01-02
guards: pending
---
## Цель и контракт
Цель: поднять self-hosted DSH Liveshare (relay + owner-слой) для шеринга сессий по ссылке.
Контракт: готово, когда relay жив, owner-слой включён, NPM+LE выдан и e2e (owner создаёт share, viewer читает) проверен.
## План
1. Стек `liveshare-relay` и профиль web (бандл LiveShare) — done
2. Рестарт DSH с verify и авто-откатом — done
3. DNS `liveshare.offlinenet.io` + NPM-хост + Let's Encrypt — pending (ждёт A-запись владельца)
4. E2E: Share-диалог (owner), шара `view`, вход viewer по ссылке — pending
5. Портал: продуктовых правок нет — pending
## Сделано
- `infra/liveshare-relay/docker-compose.yml` — стек relay (Portainer id 25), health ok; скрипты `liveshare-enable.mjs`, `liveshare-restart.sh`, `liveshare-npm-host.sh`, `verify-liveshare.mjs`.
- Профиль web: бандл `@deepseek-ai/dsh-experimental-liveshare` + конфиг `liveshare-share-host` (бэкап `profile-backups/20270102-liveshare-relay`); доки: `docs/decisions/2027-01-02-liveshare-relay.md`, `docs/history/2027-01-02-liveshare-relay.md`, `docs/dsh-plugins.md`; recon ST-26; каталоги.
## Проверки
- `verify-liveshare.mjs` — verify OK; `liveshare-enable.mjs --status` — bundle/row/mark = да.
- `links-check`, `admin-scripts-catalog --check`, `scripts-catalog --check`, `check-secrets.sh` — чисто.
## Открыто
- Ждём DNS A-запись `liveshare.offlinenet.io → 82.23.177.216` от владельца; затем NPM+LE и e2e.
- долгов заведено: 0 / в очередь: 1
## Сомнения
- Протокол стороннего relay частично unverified; e2e ещё не прогнан.
- приёмка: 3 вопроса, написанных до кода
## Публикация
нет
## Дифф — infra/liveshare-relay/docker-compose.yml, scripts/liveshare-*.mjs/.sh, scripts/verify-liveshare.mjs, docs/…
## Долги
- нет / проверено: владелец, 2027-01-02, ревью PR
Простыми словами: подняли Liveshare-relay и включили шеринг сессий DSH в профиле web; осталось дождаться DNS-записи и проверить ссылку в браузере.
