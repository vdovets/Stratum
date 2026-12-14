---
topic: Реестр тем: витрина в вебе и PWA
branch: feat/registry-pwa-1
worktree: .worktrees/registry-pwa-1
date: 2026-12-14
guards: логик 5, навигатор 8, методист 5
---
# Сессия 2026-12-14 — PWA-витрина реестра
## Цель
Тот же реестр виден в вебе/PWA без Telegram: мост отдаёт `GET /registry.json`, окно «📋 Реестр» в шапке сессии читает его через серверный прокси.
**Контракт:** снимок один (`inbox/registry/registry.json`); мост только читает и не требует токена; браузер не ходит к мосту напрямую; панель честна без снимка и предупреждает о `stale`.
## Приёмка
приёмка: 5 вопросов, **после кода** — носитель `inbox/acceptance/2026-12-14-registry-pwa-1.md`; причина: блок начат со сборки эндпоинта, правило «сначала носитель» нарушено повторно (S-2026-12-0058).
## План
- [x] мост: `/registry.json` (строки, флаги, счётчики, `stale`), тест 4/4, версия 1.32.0
- [x] плагин `@stratum/registry`: хост-прокси + окно в шапке (`order: 50` — 40 занят сторожем связи), тесты 7/7
- [x] документы: `telegram-bridge.md`, `topics-registry.md`, `dsh-plugins.md`, страница бота, README/CHANGELOG плагина
- [ ] стражи, PR, мерж; выкладка моста — после «да»
- [ ] установка плагина в профиль (`plugin_manager install_bundle`) — после мержа и «да» (профиль меняется у всех сессий)
## Сделано
- `projects/tgbridge/src/features/registry-json.js`: `payload()` поверх `registry-index.readSnapshot`, 503 без снимка, `stale` > 15 мин, `cache-control: no-store`; маршрут в `approvals.js`.
- `infra/dsh-registry`: `index.js` (точный маршрут `/api/stratum-registry/state` → мост `/registry.json`), `client.js` (слот шапки `stratum-registry`, `order: 50`, панель с папками, флагами, счётчиками, ссылками `t.me/c`, обновление раз в минуту), `cordis.patch.yml`, README/DETAIL/CHANGELOG.
## Проверки
Мост: `node --test test/*.test.js` — **674 pass**, 0 fail; `tools/check.js` — 65 файлов ok. Плагин: `node --test test/*.test.mjs` — **7 pass** (слот: id/order/одна регистрация; прокси: путь, ответ, 502, нет `ctx.connection.fetch`; `plugins-ci` теперь гоняет эти тесты). Живые счётчики снимка 14.12: `total 124, withTopic 105, actionable 6, incomplete 112` (формула «неполные» — как у бота и портала: любой не-действенный флаг). `check-branch` — 0 ош., 1 предупреждение (тег 1.32.0 ставит выкладка).
## Сомнения
Плагин не установлен и не перезагружен: в живом вебе кнопки ещё нет до `plugin_manager install_bundle` + перезагрузки страницы. **Порядок строгий:** сначала выкладка моста (1.32.0), потом установка окна — иначе панель честно покажет «мост не отдал снимок». Конфликт `docs/dsh-plugins.md` с `feat/laptop-bridge-1` вероятен (та же таблица) — решать при мерже по свежей main. Приёмка написана после кода — третий повтор класса; гейт примет с причиной, урок — в журнал.
- долгов заведено: 1 / в очередь: 0 (установка плагина — шаг, а не долг; но если её не сделать в сессии — станет долгом); закрытий в витке — 1 (PWA-витрина).
## Публикация
нет
## Дифф
`projects/tgbridge/src/features/{registry-json.js,approvals.js}`, `test/registry-json.test.js`, `package.json` 1.32.0, CHANGELOG; `infra/dsh-registry/*` (новый бандл); `docs/{telegram-bridge,topics-registry,dsh-plugins,portal/bot-features}.md`; `docs/sessions/*`.
Простыми словами: реестр тем теперь можно открыть и в вебе на телефоне — кнопка «Реестр» в шапке показывает те же темы, задачи и расхождения, что и бот.
