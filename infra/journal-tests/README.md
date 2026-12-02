# journal-tests — браузерный полигон журнала

Образ для `scripts/journal-check.mjs --playwright`: Chromium, Playwright и
системные библиотеки. Запускается одноразовым контейнером, ничего не держит
после прогона.

## Сборка и прогон

```bash
sudo docker build -t stratum/journal-tests:1.0 infra/journal-tests
sudo docker run --rm \
  -e JOURNAL_PLAYWRIGHT=1 \
  -v /srv/stratum/volume/.worktrees/journal:/workspace \
  -w /workspace stratum/journal-tests:1.0 \
  node scripts/journal-check.mjs
```

Скриншоты — в `journal/test-artifacts/` (в git не хранятся). Статусы —
`journal/test-status.json`, находки — `journal/test-findings.json`; портал
`core.offlinenet.io/journal-tests.html` собирается из них.

## Расписание

Тесты — 13:00 и 01:00 МСК. Запускает `scripts/journal-test.sh` (SSH → docker),
затем портал пересобирается. Правила — `docs/editorial.md`.
