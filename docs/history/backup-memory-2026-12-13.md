# Бэкап на Диск, память по смыслу и свежесть — 2026-12-13

## Что влито

- PR [#552](https://github.com/vdovets/Stratum/pull/552), squash-коммит `af2f741`.
- Ветка `fix/backup-memory-1`, дерево `.worktrees/backup-memory-1`, карточка —
  [076-я сессия](../sessions/2026-12-13-backup-memory.md).

## Что стало видно

- **Offsite снова уезжает.** Комплект `restic-20261212-2304` на `disk:/stratum-backups`:
  манифест + 5 частей по 250 МБ (1131 МБ), `--verify` скачал части, sha256 сошлись,
  `restic` по копии увидел 13 снимков.
- **Kuma зелёная и не забывает.** «Бэкап restic» — up (`backup-ok`, Resend=1),
  «Свежесть бэкапа» — up (`age-1h`, лимит 36 ч).
- **Память ищется по смыслу.** `node scripts/memory-search.mjs --query "…"` отдаёт
  пять фрагментов с `path:line`; `--bench` — 5/5 попаданий, корпус ≈ 1,05 млн токенов
  против ≈ 2,2 тыс. в ответе (~477×). Индекс — `.cache/memory-index.json`, не в git.
- **Портал не врёт.** Страница «Бэкапы» (`docs/backup-checks.md`) больше не пишет
  «внешняя копия не уезжает»; статус сервера (`docs/portal/server-status.json`) знает
  про части и манифест. Гейт `scripts/portal-sync.mjs` получил область «бэкап».

## Грабли и их цена

- Токен Диска отозвали 08.12 — четыре суток без внешней копии; Kuma краснела, но
  починили только когда владелец положил новый. Класс: «секрет живёт, пока живой».
- Один `PUT` на 1,1 ГБ не проходит: части + манифест, манифест пишется последним.
- «Голова документа» в индексе отвечала «где», но не «в какой строке»; фрагментный
  индекс стоит **3 ч 12 мин** CPU (замер 22:05→01:16 UTC) — дорого, зато `path:line`.
- Установщик свежести сначала трогал расписание (`enable --now`) — поймал страж;
  теперь таймер не перезаписывается и не включается.
- `write` сбрасывает `birth` файла приёмки: «до кода» доказывается журналом, не `stat`.

## Как проверить

```bash
sudo python3 /usr/local/bin/stratum-offsite.py --list   # комплекты + место
sudo python3 /usr/local/bin/stratum-offsite.py --verify  # суммы, tar, снимки
node scripts/memory-search.mjs --check && node scripts/memory-search.mjs --bench
node scripts/kuma-monitor.mjs status 14 && node scripts/kuma-monitor.mjs status 28
python3 infra/backup/test_offsite.py && python3 infra/backup/test_freshness.py
```

## Откат

- Offsite: вернуть прежний однофайловый скрипт — `/usr/local/bin/stratum-offsite.py.bak-20261213`.
- Свежесть: `infra/backup/backup-freshness.sh` из предыдущего коммита + повторная установка.
- Память: удалить `.cache/memory-index.json`, `scripts/memory-search.mjs` и его тест;
  документы не менялись.
- Портал: `docs/backup-checks.md` и `docs/portal/server-status.json` — revert squash-коммита.
