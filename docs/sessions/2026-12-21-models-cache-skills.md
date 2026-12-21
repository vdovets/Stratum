---
topic: E6.20 Модели по задачам, кэш-здоровье, каталог скиллов
branch: docs/e620-live-21
worktree: .worktrees/e620-live
pr: #1161
status: выложено
state: archived
last-touched: 2026-12-21
date: 2026-12-21
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — E6.20: таблица задача→модель (Gemini нет, free OR только A/лимиты, C нельзя), % кэша/формулы/предупреждения/один эксперимент, каталог скиллов с токенами и ленивостью, тесты
долгов заведено: 0 / в очереди: 0
---
# E6.20: Модели, кэш-здоровье и каталог скиллов — 2026-12-21
## Цель и контракт
Закрыть E6.20: таблица «задача → модель» (бесплатные OpenRouter только публичное/административное без секретов; Gemini не использовать; DSH-расписание без поля model); prompt-cache health (% попаданий, предупреждение перед сменой префикса, один эксперимент за раз); каталог скиллов (размер/токены каждого, ленивость/трим, ~1k — не главный рычаг); без ложных чисел; тесты.
## Сделано
1. `docs/models-by-task.json`: строки «задача → модель» — механика (0 токенов), клерк (B, 2–5k, sanitize), внутренние сессии (B, DeepSeek Flash/OR DeepSeek), публичное/админ (A, free OR с лимитами 20 RPM/50–1000, без секретов), секреты C (никакой модели), Gemini (не использовать); правила (кэш = префикс провайдера, один эксперимент, новый тиммейт — полный вход, локальные эмбеддинги — не скидка); `scheduleFieldModel:false` + пояснение про DSH-расписание (форк/плагин/движок скриптов — варианты, не обещано).
2. `scripts/cache-health.mjs`: читает `token-report.mjs --days 7 --json`, считает `cacheReadSharePct = cacheRead/(input+cacheRead+cacheWrite)` и `hitPct = cacheRead/(cacheRead+input)` (оценка по usage, не API hit-rate), формулы/предупреждения о смене префикса (инструменты/пресет/MCP, системный промпт/AGENTS/скиллы, GenUI-тир/сжатие) и правило «один эксперимент за раз»; `--write` пишет `var/cache-health.json` (source/checkedAt/windowDays); без данных — честно пусто. Живой замер: 24 755 запросов, 142 сессии, prompt 6 778 642 812, cacheRead 6 691 771 643 (98.7%), input 86 871 169 (1.3%), output 22 810 033, hitPct 98.7% (usage).
3. `infra/spiral-home/e620.mjs`: `readModels` (docs/models-by-task.json — строки/правила/Gemini/free OR/расписание), `readSkills` (каждый `.agents/skills/*/SKILL.md`: catalogChars/catalogTokens ≈ name+desc /3.8, fullChars/fullTokens, lazy:true, trim при desc >100, каталог >800 — ошибка, заметка ~209 токенов — не главный рычаг), `readCacheHealth` (var/cache-health.json или честно «нет снимка»/неверный формат), `loadModelsHealth` (schema models-health/1; без ложных чисел).
4. Spiral UI 0.10.9: «Твики» → `ModelsHealthSection` — «Модели по задачам», «Кэш-здоровье» (доли/формулы/checkedAt/предупреждения/правила), «Каталог скиллов» (итог и по каждому: каталог/полный токены, лениво, трим); API `GET /api/stratum-spiral-home/models-health` (version 0.10.9, models/cache/skills; честные пустые).
5. Тесты: e620.test 4/4 (модели/Gemini/расписание, скиллы размеры/ленивость/лимит desc, кэш нет/есть снимок, loadModelsHealth), cache-health.test 2/2 (доли/формулы/нет данных), Spiral UI 104/104, всего 106/106; cache-health.test в CI; state routes 23 (+GET /models-health); fetch-счётчики тестов 11/12.
6.1. Выложено 21.12: PR https://github.com/vdovets/Stratum/pull/1161 (squash 5bc54261); рестарт DSH verify ok ts 16:44:26Z (0.10.9, pub 401); бэкап 0.10.8 `.cache/backups/20261221-spiral-home-0109/spiral-home`; cache-health --write: 24 734 запроса/142 сессии/доля 98.7%/hit 98.7%; GET /models-health 200: version 0.10.9, schema models-health/1, models 6 строк (Gemini не используется, free OR только A/лимиты, C нельзя, scheduleFieldModel false), cache.present true (24 734/142/98.7/98.7, warnings 4), skills 14, каталог 791 симв./208 ток., полные ≈9598 ток. лениво, rows 14, errors 0; reglament/economy 200.
6. Документы: docs/models-by-task.json, docs/spiral-ui-plan.md J/K/L (E6.20 в PR), docs/portal/plugins.md (секция E6.20, 0.10.9 в PR), docs/dsh-plugins.md (0.10.9 в PR), docs/program/plan.json (E6.20 doing; current E6.20, next E6.21), карточка; каталоги/индекс/инвентарь перед PR.
7. Следующий шаг — E6.21 (финансы: автоцены/бюджет/ROI/алерты/аномалии/экспорт, МСК; gate в plan.json).
8. Итог сессии: ИИ/математика — формулы/доли/таблица и честные пустые; без ИИ — `cache-health.mjs` (token-report), `e620.mjs` (models/skills/cache), UI-секция, тесты.
9. Портал: docs/portal/plugins.md — секция «Модели, кэш-здоровье и каталог скиллов» (E6.20, 21.12.2026).
## Проверки
`node --test infra/spiral-home/test/e620.test.mjs scripts/cache-health.test.mjs infra/spiral-home/test/*.test.mjs` 106/106; `node scripts/cache-health.mjs --json` живой (hasData true, 98.7%); `cache-health.test` в CI; links/структура/каталоги/стражи/секреты — перед PR; live после рестарта 0.10.9 (verify, GET /models-health, кэш-снимок).
## Сомнения
hitPct — оценка по usage (не API hit-rate); cacheWrite=0 в живых данных — честно; ленивость скиллов — по контракту DSH (каталог всегда, тело при вызове), отдельным тестом DSH не проверялась; лимиты free OpenRouter (20 RPM/50–1000) — из плана/политики, не перепроверялись в интернете; DSH-расписание модель не выбирает (только таблица/запись, вариант форка/плагина не реализован).
## Публикация
5bc54261
## Дифф
docs/models-by-task.json, scripts/cache-health.mjs, scripts/cache-health.test.mjs, infra/spiral-home/{e620.mjs,index.js,client.js,package.json,CHANGELOG.md,test/e620.test.mjs,test/spiral-home.test.mjs,test/state.test.mjs,test/finance.test.mjs,test/memory.test.mjs,test/noai.test.mjs}, .github/workflows/plugins-ci.yml, docs/history/2026-12-21-models-cache-skills.md, docs/spiral-ui-plan.md, docs/portal/plugins.md, docs/dsh-plugins.md, docs/program/plan.json, docs/sessions/2026-12-21-models-cache-skills.md, docs/scripts/registry.json, docs/sessions/active.md, docs/recon/inventory.json.
## Долги
- нет; проверено: агент 2026-12-21, E6.20 без новых долгов (оценка hitPct/лимиты OR/ленивость — в сомнениях).
Простыми словами: показали таблицу «задача → модель» (Gemini выключен, бесплатные OpenRouter только для публичного/админского без секретов, секреты — никуда, в DSH-расписании модель не выбирается), добавили честный % кэш-чтения с формулами/предупреждениями/правилом «один эксперимент за раз» и каталог скиллов с токенами/ленивостью; всё в Spiral UI → «Твики».
Без ИИ: token-report, расчёт долей/формул, чтение SKILL.md и модельной таблицы, снимок var/cache-health.json и UI-секция — скриптами (0 токенов модели).
