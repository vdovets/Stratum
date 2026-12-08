---
topic: Perplexity MCP 4 — хвосты моста
branch: fix/mcp4-render-1, feat/mcp4-kuma-2, docs/mcp4-commits-3
worktree: .agents/worktrees/mcp4-render-1, .agents/worktrees/mcp4-kuma-2, .agents/worktrees/mcp4-commits-3
pr: '#—'
status: в работе
date: 2026-12-08
---

# «Perplexity MCP 4 — хвосты моста»

Темы «Perplexity MCP 3» закрыта: четыре PR влиты (#249–#252), портал 1.5.0 со страницей
`/mcp.html` выложен, мост в проде 0.2.0, таймер ротации включён. Эта сессия — три P3-хвоста
отдельным PR с ревью плюс проверка эксплуатации.

## Что в работе

1. **P3-1. Push-монитор Kuma на ротацию** — `rotate-tokens.sh` пингует монитор
   «Ротация токенов stratum» на любом исходе, установщик кладёт push-URL в
   `/etc/stratum/kuma-rotation-push`; документ — `docs/kuma-rotation.md` (в PR этой же сессии).
   Создание монитора и применение на хосте — после «да» владельца.
2. **P3-2. Рендер портала** — `<thead>`/`scope` у markdown-таблиц и один `class`
   у блока кода (`docs/portal/md.py`), тест расширен, версия портала 1.5.1.
3. **P3-3. Коммиты по-английски** — уточнение правила в `AGENTS.md` § «Язык».
4. **Проверка эксплуатации** — preflight, `/healthz` (0.2.0), таймеры на хосте,
   проверка бэкапа аудита.

## Проверка эксплуатации 2026-12-08

- `bash scripts/preflight.sh` — дерево `/workspace` на `main`; было отставание на 1 коммит,
  сведено `git pull --ff-only`.
- `curl -s https://mcp.offlinenet.io/healthz` → `{"ok":true,"service":"stratum-mcp","version":"0.2.0"}`.
- `systemctl list-timers stratum-token-rotation.timer` → `NEXT Wed 2026-12-09 04:21:15 CET`,
  `is-enabled` → `enabled`, последний `Result=success`.
- `sudo bash /srv/stratum/volume/infra/backup/check-stratum-data.sh` → «ИТОГ: аудит проверен
  восстановлением; research не проверялся — заметок ещё нет», код 0.
