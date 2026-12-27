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
приёмка: 0 вопросов — docs приведены к фактам 27.12; правки UI/плана/долгов внесены; перезагрузка ноутбука за владельцем
долгов заведено: 3 / в очередь: 0
---
# Комбайн тоннелей и автозапуск ноутбука — 2026-12-27
## Цель и контракт
Привести docs к фактическому автозапуску ноутбука (единый `tunnels-all.bat`, VBS — WSL keep-alive, дубль-задача отключена), прогнать аудит Spiral UI/Диспетчерской и глобального плана 4 китами, взять 2-е мнение, вывести долги и выполнить одобренные правки; контракт: факты — командами, без обещаний непроверенного.
## План
1. Обновить `tunnels-all.bat` (ioainet Perplexity) и отключить дубль-задачу `ioainet-pplx-bridge` с бэкапом XML.
2. Записать факты в docs (infra/dsh-laptop, portal/mcp, portal/plugins, laptop-bridge) и историю; аудит — `docs/reports/2026-12-27-4-kita-audit.md`.
3. 4 кита + 2-е мнение; долги; правки UI (вкладки Spiral UI/Диспетчерской), плана (E4.1/E4.2/E5), кода (guard-facts, program-check, context-audit) и проверки; PR.
Итог сессии: ИИ/математика — факты и проверки скриптами; ИИ — только выводы.
Портал: страницы mcp/plugins/индекс обновлены; `portal-sync --check` зелёный; выкладка UI — после мержа и рестарта DSH.
## Сделано
- 27.12: релиз `spiral-map` v0.1.0 + ссылка с портала; E4.1 done, E4.2/E5 waived с критериями; закрыты L445 (пароль agent) и L663 (E4.1); guard-facts пропускает файлы без шапки, program-check ловит этап todo/doing при всех пунктах done/waived (тесты 13/13); context-audit добавлен в `portal-pulse.service` (юнит на хосте, бэкап `.bak-20261227-2245`).
- Spiral UI 0.23.0: сняты вкладки «Портал» и «Журнал изменений», «Твики»→«Пресеты» (20 вкладок, nav ru/en 20, тесты 132/132); Диспетчерская 0.2.8: «Очередь и сессии» одной вкладкой с переключателем (4 вкладки, тесты 15/15); отчёт поправлен: в 0.2.7 было 5 вкладок включая «Долги»; «Пансионат» — внутри «Очистки», не отдельная вкладка.
- Комбайн: `Ensure-IoainetPplx` (ssh `-R 172.21.0.1:8410` или цикл `pplx-bridge.ps1 -All`); bat/ps1 на ноутбуке (sha256 `e2f380c4…`/`8e595fff…`); задача `ioainet-pplx-bridge` отключена (бэкап XML); VBS — только WSL keep-alive; до перезагрузки порты 8000/1080/1081/13389/13390 слушают, `172.20.0.1:8410` отвечает, SOCKS 1081 → Frankfurt DE.
## Проверки
- `program-check` — чисто; `guard-facts` в ветке — ок (в `/workspace` live старый) — PR #1345; тесты Spiral 132/132, Диспетчерская 15/15, скриптовые 13/13; `inventory --check`/`knowledge-map --check`/`links-check`/`check-session-card`/`portal-sync` — после пересборки.
- Перезагрузка ноутбука не выполнялась на 22:54 MSK (uptime с 24.12); ручные петли до 27.12 уходят при выходе/перезагрузке — проверка после входа за владельцем.
## Сомнения
- Вкладки Диспетчерской в первом аудите описаны неверно (был пропущен «Долги», «Пансионат» — не вкладка); отчёт поправлен. Исходник `src/client/panel.tsx` отстал от собранного `lib/client.js` — правка UI шла в `lib/client.js`. Индекс: в ветке 2 активных (plan-subagent закрыт как влито #1342, state archived), в `/workspace` до мержа 3 (две чужие карточки). После перезагрузки проверить ioainet Perplexity со стороны ioainet (`172.21.0.1:8410`) — пока не проверялся. Выкладка UI/плагинов и рестарт DSH — после мержа PR #1345.
## Публикация
нет
## Дифф
- infra/dsh-laptop/README.md; docs/portal/mcp.md; docs/portal/plugins.md; docs/portal/index_body.html; docs/laptop-bridge.md; docs/e4-map.md; docs/history/2026-12-27-tunnels-all-combiner.md; docs/reports/2026-12-27-4-kita-audit.md; docs/program/plan.json; docs/program/log.jsonl; docs/tasks/registry.json; docs/sessions/2026-12-27-tunnels-combiner.md; docs/sessions/active.md; infra/reglament/{README.md,portal-pulse.service}; scripts/{guard-facts,program-check,verify-stratum-live}*.mjs; infra/spiral-home/* (0.23.0); infra/dsh-spiral-dispatcher/* (0.2.8).
## Долги
- 3 новых долга (778–780) исправлены и закрыты: guard-facts/context-audit/сверка этапа — решён: исправлено в PR #1345 и юните регламента — docs/reports/2026-12-27-4-kita-audit.md.
проверено: 2026-12-27, program-check, тесты, guard-facts в ветке; остаётся 12 открытых долгов, детали — docs/reports/2026-12-27-4-kita-audit.md.
Простыми словами: комбайн держит оба сервера и stratum, автозапуск сведён к одной задаче; лишние вкладки убраны/слиты, план заморозил ненужное до реальной нужды, долги пересмотрены; документация говорит ровно то, что есть, перезагрузка и выкладка UI — за владельцем.
Без ИИ: правка bat/ps1, релиз, синтаксис/тесты, порты/probe/SOCKS, задачи, бэкапы, ledger, план, вкладки и сборка — командами/скриптами; ИИ — только текст и суждения.
