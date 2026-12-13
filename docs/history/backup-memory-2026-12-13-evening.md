# Бэкап и память: вечер наблюдаемости 13.12

Дата: 2026-12-13 (вечер) — 2026-12-14 00:00. Что влито, что стало видно,
где грабли и как проверить. Утро того же дня — [backup-memory-2026-12-13.md](backup-memory-2026-12-13.md).

## Что влито

| PR | Что | Где видно |
|---|---|---|
| #643 | индекс: чекпоинт в `*.partial`, живой файл подменяется `rename`, продолжение поверх живого; таймаут 6 ч | `install-memory-search-timer.sh --apply` → `TimeoutStartUSec=6h` |
| #625 | монитор 14 «Бэкап restic»: интервал 108000 с (30 ч), Resend 1, `edit --interval` | `status 14` |
| #650 | push бэкапа с именем комплекта; сторож установленного (`check-installed.sh`, таймер 05:20 CET); напоминание о `--verify` (120 дней); монитор 30 | `sudo /usr/local/bin/check-installed.sh` |
| #658 | замок сборки индекса внутри `--build` (pid + TTL 8 ч); «уже идёт сборка» = код 3 → `up lock-busy` | `status 29` после ночи |
| #656 | «приёмка после кода» — ошибка; обход `--allow-late-acceptance="причина"` в теле PR | `node --test scripts/acceptance.test.mjs` |

## Что стало видно

- **Kuma**: 14 «Бэкап restic» (push, 30 ч, resend 1), 29 «Индекс памяти»
  (push, 50 ч, тема Алерты), 30 «Скрипты бэкапа» (push, 25 ч). Раньше ночная
  сборка индекса была видна только в логе — «тихая зелёная ночь» не отличалась
  от поломки.
- **Восстановление проверено по-настоящему**: `--verify` скачал комплект
  `restic-20261213-0330`, sha256 сошёлся, tar открылся, restic увидел 14 снимков;
  отметка `/var/lib/stratum/offsite-verify-at` теперь от прогона, а не от теста.
- **Скрипты на хосте = репозиторий**: 13.12 ночной бэкап шёл старым
  `stratum-offsite.py` без `check_space()` — сторож дрейфа это ловит ежедневно.

## Грабли и их цена

- **`status` в Kuma не отдаёт полный список пушей**: события
  `monitorHeartbeatList*` отвечают таймаутом 20 с; попытка показать последний
  heartbeat сделала команду 40-секундной. Откатили, строка честно называется
  «последняя проверка (важная)», задача — в ledger.
- **Замок без TTL и без проверки владельца** пропускал бы залипший pid после
  рестарта контейнера и красил бы монитор в зелёный при стареющем индексе.
  В финале: pid + время, TTL 8 ч, release только своим pid.
- **Гейт приёмки ловил слово «после» по всему тексту** и блокировал честные
  «до/после»; при этом карточки без носителя проходили мимо. Теперь проверяется
  строка «приёмка:» и явная формулировка «после кода/правки».
- **#650 пришлось перебазировать 5 раз**: main двигался каждые несколько минут
  (соседние сессии), auto-merge ждал «up to date». Цена — цикл rebase→CI.

## Как проверить

```bash
sudo /usr/local/bin/check-installed.sh                 # installed-ok · verify-Nd
node scripts/kuma-monitor.mjs status 14 29 30          # UP и последние сообщения
systemctl show memory-search.service -p TimeoutStartUSec  # 6h
node scripts/memory-search.mjs --check                 # индекс против docs/
python3 infra/backup/test_offsite.py                   # 23 проверки (на хосте)
sh infra/backup/test_check_installed.sh                # 6 проверок
node --test scripts/memory-search.test.mjs             # 13
node --test scripts/acceptance.test.mjs scripts/gh-pr.test.mjs  # 9 + 21
```

## Откат

- Мониторы 29/30 — удалить кнопкой в Kuma; секреты `/etc/stratum/kuma-memory.push`
  и `kuma-backup-scripts.push` — `rm`.
- Сторож дрейфа — `scripts/install-backup-drift.sh` в шапке: `disable --now`, снять
  юниты, `daemon-reload`.
- Замок индекса — revert #658; после `kill -9` удалить `.cache/memory-index.json.lock`.
- Гейт — revert #656; карточки со «после кода» снова проходят с предупреждением.

## Что открыто (в `inbox/duty/ledger.md`, вне git)

Полный heartbeat в `status`; проверка монитора 14 после пуша 14.12; `stamp`
в отметке `--verify`; счётчики мониторов в `docs/inventory.md`.
