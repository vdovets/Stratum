---
topic: Видео про плагины DSH — сверка отчёта Perplexity
branch: docs/plugins-video-13
worktree: .worktrees/plugins-video-13
pr: —
status: разбор записан, ничего не установлено
date: 2026-12-12
---
# Сессия 2026-12-12 — отчёт по видео о плагинах: сверка имён

Владелец прислал PDF (9 страниц) с отчётом Perplexity по YouTube-роликам о плагинах
DSH. Задача — проверить имена и решить, что из этого нужно нам.
Цель достигнута: имена сверены с реестром и каталогом, решение записано в docs.

## Сделано

- 16 имён сверены: 11 совпали, 5 названы коротко и ведут на заглушку или другой
  пакет (`dsh-dcp`, `dsh-russian-lang`, `dsh-agent-teams`, `archify-dsh`, `dsh-market`).
- Подтверждено предупреждение отчёта: `dsh-dcp` 0.0.1 «name reserved» (29/нед),
  настоящий — `@aiwayds/dsh-dcp` 0.15.0 (1 588/нед).
- Проверено «журнал сессий уходит в DeepSeek»: `@deepseek-ai/dsh-session-log-deepseek`
  кладёт поле `dsh_session_log` в запросы официального API; в профиле он **включён**,
  в доке записано «выключен» — расхождение.

## Результат

- Нам: `@goodandready/dsh-russian-lang` (если в UI остались английские строки),
  `dsh-genui` (графики), `dsh-context` (решение висит с 07.12).
- Остальное: установлено (`dsh-trust-check`, `dsh-diff-approval`, office-kit),
  дубли (`cc-safety-net`, `dsh-im`, `dsh-notify-me`), не наша платформа
  (`dsh-windows-mcp`).
- Новое для владельца: «док ↔ профиль» по журналу сессий.

## Проверки

- links-check — чисто; check-secrets — чисто; sessions-index — пересобран.

## Открыто

- `session-log-deepseek`: выключить или записать, почему включён.
- Установка кандидатов — по «да», по одному, с `plugin-audit.mjs`.

## Дифф

- `docs/dsh-plugins.md` (раздел «обзор видео»), карточка S-2026-12-0049,
  карточка сессии, `docs/sessions/active.md`.
