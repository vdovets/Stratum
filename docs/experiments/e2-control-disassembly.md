# E2.4.4 — разбор диспетчерской без потери контроля

Дата: 2026-12-14. Проверка перед удалением панели «в фоне» из `@stratum/control`
(ветка `infra/dsh-control`, версия 0.7.2). Живой профиль не трогаем.

## Что такое «диспетчерская»

Клиентская панель в `infra/dsh-control/client.js`: слот
`conversation.session.header.actions`, id `control-dispatcher`, order 30; кнопка
«в фоне: N»; строки субагентов и фоновых заданий; живые `ctx.jobs`,
`ctx.sessions.list`; «стоп» задания/субагента. Это **только UI** и наблюдение
через штатные сервисы; панель не отвечает за approvals и не пишет аудит.

## Что должно остаться (host-логика, не диспетчерская)

| Механика | Где | Сохранение |
|---|---|---|
| Аудит approvals и решений | `index.js` `approval/request`, `approval/asked`, `approval/decided` | оставить; `test/host-audit.test.mjs` |
| Необратимые команды shell | `IRREVERSIBLE` + `tools/pre-execute` | оставить; `test/irreversible-git.test.mjs` |
| Граница чтения/записи секретов | `PROTECTED`, `PROTECTED_READ`, `BASH_SECRET_READS`, `REDACT` | оставить; `test/read-guard`, `secret-guard` |
| Бюджет вызовов хода | `callBudget` (150), вопрос один раз, не обрыв | оставить; `test/host-audit` |
| Пакет субагентов | `subagentFree`, `maxLiveSubagents`, `grants`, `subagent/start|end` | оставить; `test/host-audit` |
| Автовозврат полного доступа | `idleRevertMs`, `tools/pre-execute` | оставить; `test/host-audit` |
| Плашка полного доступа | `client.js` (не диспетчерская) | оставить |
| Петли и дробление | §16 `docs/control-and-safety.md`; штатный `dsh-repeat-tool-reminder`; бюджет вызовов; правила плана/todo/goal | не код диспетчерской; сохранить документы и бюджет |

## Что снять

- регистрацию слота `control-dispatcher` и `dispatcherFace` в `client.js`;
- клиентские helpers живых заданий/субагентов, если они нужны только панели;
- тесты панели `test/panel-dispatcher.test.mjs`; `test/slot-priority.test.mjs`
  проверить — если он про этот слот, заменить проверкой «слота диспетчерской нет».

## Проверка без потерь

1. `node --test infra/dsh-control/test/*.test.mjs` — до и после.
2. Отдельно подтвердить, что host-тесты (audit, irreversible, secret, read,
   guard-catalog, host-audit) остались и зелёные.
3. Плагин `@stratum/control` по-прежнему стартует; approvals/audit/бюджеты
   работают; панель в шапке исчезла.
4. Живой профиль — C-шаг, отдельное «да»; сначала изолированный профиль.
5. Ни одна строка host-логики не удаляется вместе с UI; удаление только
   диспетчерских функций и слота.

## Связь с планом

Готовые модули не переписываем: `@stratum/tags` — E1/E2.4.1; адаптер — E2.2;
канарейка — E2.3; control/guards — E2.4.3/E2.4.4. Следующий шаг — E2.4.1
(reload) и E2.4.2 (граница действий/восстановление), затем E2.4.3 (guards),
затем E2.4.4 (снять панель, сохранить контроль).
