# Spiral UI: DeepSeek-бренд, только Spiral в меню, правила/скилы (21.12.2026)

Основание: просьба владельца; PR
[#1130](https://github.com/vdovets/Stratum/pull/1130) (merge `3886048e`).

## Что сделано

- `@stratum/pwa-brand` 0.4.1: `infra/dsh-pwa/client.js` больше не перехватывает
  `sidebar.brand.mark`/`sidebar.brand.name` — в сайдбаре штатные DeepSeek-лого и
  надпись; PWA-ассеты (`index.js`) не тронуты.
- `@stratum/spiral-home` 0.9.6:
  - `GET /api/stratum-spiral-home/state` отдаёт `rules` (30), `skills` (14),
    `tasks` (34) из `docs/rules/registry.json`, `.agents/skills/*/SKILL.md`,
    `docs/tasks/registry.json`;
  - внутри Spiral UI вкладки **«Правила»**, **«Скилы»**, **«Задачи»**;
  - CSS скрывает все кнопки меню панелей кроме **Spiral UI** (и «Ещё»);
    скрытые ранее «Проверка/Гейт», «Переход», «Экономия», «Плагины» доступны
    вкладками внутри Spiral UI.
- Обновлены `docs/portal/plugins.md`, `docs/dsh-plugins.md`, CHANGELOG;
  тесты Spiral 75/75, pwa 13/13.

## Выкладка

- Spiral UI 0.9.6 выложена в live-дерево `/workspace/infra/spiral-home`
  (`scripts/dsh-spiral-home-deploy.sh --apply 20261221-spiral-home-096`),
  бэкап `/workspace/.cache/backups/20261221-spiral-home-096/spiral-home`.
- `infra/dsh-pwa` 0.4.1 выложена в `/workspace/infra/dsh-pwa` с бэкапом
  `/workspace/.cache/backups/20261221-pwa-brand-041/dsh-pwa`; diff и
  `node --check` прошли.
- Проверка модуля до рестарта: `node /workspace/.cache/verify-spiral-096.mjs`
  → `verify ok { spiral: '0.9.6', pwa: '0.4.1', rules: 30, skills: 14, tasks: 34 }`.
- Для применения в работающем DSH нужен рестарт контейнера (штатный
  `bash scripts/dsh-spiral-restart.sh --version 0.9.6 --stamp 20261221-spiral-home-096
  --verify-cmd "node /workspace/.cache/verify-spiral-096.mjs" --delay 60`).
  На момент подготовки страж видел активные чужие сессии — рестарт не форсирую;
  запустить в тихое окно/после завершения других ходов.

## Откат

- Spiral UI: `bash scripts/dsh-spiral-home-deploy.sh --rollback 20261221-spiral-home-096`
  и рестарт DSH.
- pwa-brand: вернуть `/workspace/infra/dsh-pwa` из
  `/workspace/.cache/backups/20261221-pwa-brand-041/dsh-pwa` и рестарт DSH.

## Осталось

8443 — ручное решение владельца; Trivy-обновления образов — отдельным шагом
(разбор и отчёт уже есть: `docs/reports/2026-12-17-trivy-triage.md`).
