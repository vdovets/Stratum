# Аудит DNS/IP-устойчивости: офлайн и живой режимы (2026-12-21)

Хвост P2 475, безопасная часть: проверка дрейфа NPM keepalive, сети `proxy_net`,
gateway/ufw/DOCKER-USER и синтетические HTTP-пробы публичных хостов (502/504 — FAIL).
Живые изменения (Caddy Plane, tgbridge retry, systemd-таймер) сюда НЕ входят — они
отдельным PR после staging и «да» владельца (черновик `fix/dns-resilience-tails-1`,
коммит `e4767336`).

## Команды

- `node scripts/dns-resilience-audit.mjs` — по умолчанию офлайн (то же, что `--check` и
  `--offline`): только чтение локальных файлов, без сети и SSH. Проверяет наличие
  `scripts/npm-upstream-keepalive.sh`, `scripts/proxy-net-ensure.sh` и корректность
  описания синтетических проб; `--json` → `{ "mode": "offline", "ok": ..., "results": [...] }`.
- `node scripts/dns-resilience-audit.mjs --live [--json] [--alert]` — живой аудит: SSH на
  stratum (NPM keepalive `--check`, `proxy-net-ensure.sh --check`, `ufw status`,
  `DOCKER-USER`, слушатели `172.20.0.1`), HTTP-пробы `agents/core/infra/plane`.
  `--alert` отправляет Telegram (антидребезг 30 мин) и работает только с `--live`.
- `--scripts-dir <dir>` — каталог host-скриптов (по умолчанию `scripts`).

Почему так: в черновике 18.12 аудит по умолчанию ходил по SSH/HTTP на прод; теперь
сеть включается только явным `--live`, а `--alert` без него отказывает (код 2) до
любых действий — «безопасная проверка» не может случайно задеть хост.

## Проверки

- `node --test scripts/dns-resilience-audit.test.mjs` — 8 тестов: парсеры ufw и проб,
  аргументы, офлайн-проверка, CLI `--check` без `ssh` в PATH, отказ `--alert` без `--live`.
- `node scripts/dns-resilience-audit.mjs --check --json` — офлайн, код 0.

## Границы

- Сеть и gateway не меняются; жёсткий `172.20.0.1` остаётся (риск отрезать laptop-мост
  и ollama — `docs/network-dns.md`).
- Живой аудит `--live` и алерты запускаются только после отдельного «да» владельца.
