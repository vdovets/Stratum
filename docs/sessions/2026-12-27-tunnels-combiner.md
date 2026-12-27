---
topic: Комбайн тоннелей и автозапуск ноутбука
branch: docs/tunnels-combiner-27
worktree: .worktrees/tunnels-combiner-27
pr: '#1345'
status: в работе
state: active
last-touched: 2026-12-27
date: 2026-12-27
guards: логик 5, навигатор 5, методист 3
приёмка: 0 вопросов — docs приведены к фактам 27.12; перезагрузка ноутбука за владельцем
долгов заведено: 3 / в очередь: 0
---
# Комбайн тоннелей и автозапуск ноутбука — 2026-12-27
## Цель и контракт
Привести docs к фактическому автозапуску ноутбука (единый `tunnels-all.bat`, VBS — WSL keep-alive, дубль-задача отключена), прогнать аудит Spiral UI/Диспетчерской и глобального плана 4 китами, взять 2-е мнение и вывести долги; контракт: факты — командами, без обещаний непроверенного.
## План
1. Обновить `tunnels-all.bat` (ioainet Perplexity) и отключить дубль-задачу `ioainet-pplx-bridge` с бэкапом XML.
2. Записать факты в docs (infra/dsh-laptop, portal/mcp, portal/plugins, laptop-bridge) и историю; аудит — `docs/reports/2026-12-27-4-kita-audit.md`.
3. 4 кита + 2-е мнение Perplexity; долги ledger/карточек/сессий; проверки: синтаксис/хэши, порты/мост/SOCKS, program-check, knowledge-map, ссылки, карточка, PR.
Итог сессии: ИИ/математика — факты и проверки скриптами; ИИ — только выводы.
Портал: страницы mcp/plugins обновлены; `portal-sync --check` зелёный.
## Сделано
- Комбайн: добавлен `Ensure-IoainetPplx` (ssh `-R 172.21.0.1:8410` или цикл `pplx-bridge.ps1 -All`); bat пересобран из `tunnels-all.ps1`; рабочие копии — `inbox/tunnels-all/`; аудит Spiral UI/Диспетчерской/плана — `docs/reports/2026-12-27-4-kita-audit.md` (live 18/19 API ok; audit snapshot собран; guards/facts красный — предложен фикс; E3 переведён в done; 2-е мнение — `inbox/second-opinion-2026-12-27-plan-finish.md`, verified:false).
- Ноутбук 27.12: bat/ps1 установлены (sha256 bat `e2f380c4…`, ps1 `8e595fff…`), синтаксис ok; задача `ioainet-pplx-bridge` отключена (Enabled=false), бэкап XML; VBS оставлен только с WSL keep-alive (бэкап `.bak-20261227`).
- До перезагрузки проверено: порты 8000/1080/1081/13389/13390 слушают, `172.20.0.1:8410` отвечает (`perplexity-web-mcp 2.14.7`), SOCKS 1081 → Frankfurt DE; дубли `Desktop\ioainet_io\bridge.bat` и `tunnel-offlinenet.bat` отсутствуют.
## Проверки
- `program-check` — чисто; `knowledge-map --check` — после `--write --accept`; `portal-sync --check --base origin/main` — зелёный; `check-session-card` — ок; `links-check` — ок; guard-facts в ветке ок, в `/workspace` live красный из-за handoff-записки без шапки — долг P2 (ledger 778).
- Перезагрузка ноутбука ещё не выполнялась; ручные петли до 27.12 уходят при выходе/перезагрузке — проверка после входа за владельцем.
## Сомнения
- Дубль-задача отключена, но её запущенный экземпляр живёт до выхода/перезагрузки; старые ручные петли — тоже. Индекс сессий: активных 3 при лимите 2 — две чужие карточки. Для финиша предложены 3 дела (E3 sync, E6.24 долг L774, E4.1 минимальный коммит) и заморозка E4.2/E5. После перезагрузки проверить ioainet Perplexity (`172.21.0.1:8410` со стороны ioainet) — пока не проверялся.
## Публикация
нет
## Дифф
- infra/dsh-laptop/README.md; docs/portal/mcp.md; docs/portal/plugins.md; docs/laptop-bridge.md; docs/history/2026-12-27-tunnels-all-combiner.md; docs/reports/2026-12-27-4-kita-audit.md; docs/program/plan.json; docs/program/log.jsonl; docs/sessions/2026-12-27-tunnels-combiner.md; docs/sessions/active.md.
## Долги
- 3 новых долга заведены в ledger (строки 778–780: P2 guard-facts, P3 context-audit, P3 сверка статуса этапа) — решён: зарегистрированы и описаны — docs/reports/2026-12-27-4-kita-audit.md.
проверено: 2026-12-27, program-check, knowledge-map, portal-sync, check-session-card, links-check; guard-facts — в ветке ок, в /workspace красный (L778).
Простыми словами: комбайн теперь держит оба сервера и stratum, автозапуск сведён к одной задаче, документация говорит ровно то, что есть на ноутбуке; перезагрузка за владельцем.
Без ИИ: правка bat/ps1, синтаксис, хэши, порты, probe, SOCKS, задачи и бэкапы — командами; ИИ — только текст.
