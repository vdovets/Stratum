# E2.4.2 — граница действий и восстановление

Дата: 2026-12-14. Реализация: `infra/spiral-adapter/boundary.js`; тесты
`infra/spiral-adapter/test/boundary.test.mjs` (15) + adapter/action-gate/ctx-host (13); пакет 28/28.
Живой профиль не тронут.

## Что сделано

- host-класс берётся из `@stratum/tags/actions.json`; `declaredClass` модуля
  при несовпадении отклоняется; неизвестное действие — отказ до approval;
- binding approval — канонический SHA-256 по module/version/session/action/class/
  target/material args/nonce/expiresAt; approval-запрос получает hash/nonce/TTL;
  `approvalKey` одноразовый, в том числе после перезагрузки (читается из журнала);
- WAL: `intent` → `started` → `outcome` в JSONL с fsync; ошибка журнала до
  мутации — 0 effect; ошибка/исключение effect или outcome — `UNKNOWN`, не success;
- recovery: только обрезанный хвост игнорируется; битая середина — safe-mode
  ошибка; intent без started → aborted_no_effect; started без outcome → unknown;
- idempotencyKey: повтор после success возвращает prior без второго effect;
  повтор после unknown/in-flight — отказ;
- сериализация вызовов boundary; два параллельных вызова с одним approvalKey
  дают один effect;
- events disposer/resubscribe: один handler после переподписки (23-й тест).

## Честная граница

Exactly-once не обещается: гарантия — at-most-once + `unknown`; `idempotencyKey`
привязан к действию/классу/цели/аргументам и только отдаёт записанный успех.
Одна граница: `runAction` теперь делегирует в `boundary` (WAL), старого пути без
binding нет. DSH approval не возвращает bindingHash/nonce — binding проверяет
host, а approval-запрос несёт его в reason/полях; это host-bound, не подпись
владельца. Два экземпляра boundary на одном журнале не имеют файловой блокировки:
single-use гарантирован в процессе/последовательном reload; конкурентные
процессы — отдельная работа. Реальный DSH reload/kill и защита JSONL от root
не проверялись; это отдельные проверки.

## Реальная проверка после унификации

`node scripts/e2-slice-probe.mjs allow` → A/B/C/D разрешены, журнал 12 строк (4 действия × intent/started/outcome), effect создан.
`reject` → C/D запрещены, журнал 6 строк (только A/B), effect не создан.
Это реальный изолированный DSH 0.2.2-rc.5, не fake-host; `MISSING_CREDENTIAL` — ожидаемый выход headless без ключа.

## Вывод

E2.4.2 готов к PR, но не закрыт до мержа. Контрактная граница и восстановление на уровне тестов:
C/D без owner approval не доходят до effect; A/B пишут журнал; сбой между
started и outcome не превращается в успех/повтор. Второе мнение учтено:
WAL, binding, single-use, unknown, truncation recovery, concurrency.
