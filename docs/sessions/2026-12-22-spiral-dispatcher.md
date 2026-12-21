---
topic: Диспетчерская: скелет менеджера сессий, вкладка вместо кнопки, чистка и бренд
branch: fix/spiral-dispatcher-api-24
worktree: .worktrees/spiral-dispatcher-api
pr: нет
status: в работе
state: active
last-touched: 2026-12-22
date: 2026-12-22
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — панель «Диспетчерская» с очередью и консолью сессий; кнопка из шапки убрана; старый менеджер удалён после live; чистка дублей; планета и слоган; автопилот отключён; тесты и live
долгов заведено: 0 / в очереди: 0
---
# Диспетчерская — 2026-12-22
## Цель и контракт
«Диспетчерская» — отдельная вкладка DSH на скелете менеджера сессий: очередь работ
(квоты, PR, заявки, вопросы, страж) + консоль активных/архивных сессий; старый
`dsh-manage-session` удаляется после live. Никакого автопилота: только чтение и
явные ручные действия; запуск сессий/PR/мержей — вручную. Spiral UI чистится от
дублирующих кнопок/вкладок и получает планетный бренд «Математика внутри».
## Сделано
- `infra/dsh-spiral-dispatcher` 0.1.0 — форк `dsh-manage-session` 2.1.4 (MIT, LICENSE/NOTICE сохранены): весь хост/клиент скелета (архив, избранное, очистка, осмотр, перенос/переименование, настройки), личность `spiral-dispatcher`, панель «Диспетчерская», вкладка «Очередь» (read-only `/api/stratum-spiral-home/dispatcher`, кнопки «Обновить», фильтры, «Открыть сессию»), русские подписи; из хоста убрана внешняя зависимость `@deepseek-ai/schemastery` (Config не требуется cordis).
- Spiral UI 0.12.0: кнопка «Диспетчерская» убрана из шапки; планетный знак и слоган «Математика внутри» (шапка, шапка сайдбара, иконка); убраны пиктограммы-спирали, сервисные кнопки и быстрое меню; убраны дублирующие вкладки `map` и `noai` и каталог скиллов из «Твиков»; вкладок 22.
- `scripts/session-dispatcher.mjs`: автопилот `--run` отключён (код 2, сообщение), код headless/запуска удалён; очередь/советы/долги/вопросы/триггеры сохранены; тест обновлён.
- Тесты: новый плагин 6/6, Spiral UI 110/110, session-dispatcher 12/12; всего 129/129. Проверки: client apply (sidebar.panellist id `spiral-dispatcher` + label «Диспетчерская» + main key), host handleMethod (catalog/favorites/archive/unarchive/unknown), бренд/чистка/отсутствие автопилота.
## Проверки
`node --test infra/dsh-spiral-dispatcher/test/*.test.mjs infra/spiral-home/test/*.test.mjs scripts/session-dispatcher.test.mjs` — 129/129; затем связи/структура/софт-первый/скелет/агенты/версии/карты/программа/счётчики/секреты; live: рестарт-verify, GET `/state` 0.12.0, GET `/dispatcher`, POST `/spiral-dispatcher/api/session-catalog`/`session-history-favorites-list`, отсутствие старой панели и кнопки в шапке.
## Сомнения
Скелет сохранён как есть (включая операции очистки/удаления через корзину и tombstone); удаление по-прежнему двухшаговое и через архив. Старые пути данных и namespace `manage-session` сохранены для совместимости. Автопилот удалён из CLI и не вызывается из панели; запуск/PR/мержи — только вручную. Q: старые кнопки «Проверка/Гейт/Переход/Экономия» из соседних плагинов остаются скрытыми CSS; их регистрации — отдельный слой, не дубли Spiral-вкладок.
## Публикация
нет
## Дифф
infra/dsh-spiral-dispatcher/{lib/*,src/*,locale/{ru,en}.json,scripts/session-purge.mjs,test/*,package.json,dsh.plugin.json,cordis.patch.yml,README.md,CHANGELOG.md,NOTICE.md,LICENSE}; infra/spiral-home/{client.js,index.js,package.json,CHANGELOG.md,locale/{ru,en}.json,test/*}; scripts/session-dispatcher.mjs(+test); docs/{history/2026-12-22-spiral-dispatcher.md,sessions/2026-12-22-spiral-dispatcher.md,portal/plugins.md,dsh-plugins.md,spiral-ui-plan.md,program/plan.json,recon/registry.md,recon/matrix.md,scripts/*,sessions/active.md,recon/inventory*}; inbox/duty/ledger.md.
## Долги
- нет; проверено: агент 2026-12-22, тесты 129/129 + live-проверка после рестарта; новые долги — только после live (если что-то не поднимется — инцидент).
Простыми словами: старый менеджер сессий превращается в отдельную вкладку «Диспетчерская» с очередью работ и консолью сессий; в Spiral UI больше нет кнопки в шапке, лишних кнопок и дублирующих вкладок, зато есть планета и «Математика внутри»; автопилот отключён, всё опасное — вручную.
Без ИИ: копирование скелета, патчи, тесты и проверки — скриптами (0 токенов модели); ИИ — на анализ и решения о чистке/бренде.
