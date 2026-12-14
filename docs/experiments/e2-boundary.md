# E2.4.2 — граница действий и восстановление

Дата: 2026-12-14. Реализация: `infra/spiral-adapter/boundary.js`; тесты
`infra/spiral-adapter/test/boundary.test.mjs` + adapter disposer test; всего 23/23.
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

Exactly-once не обещается: без идемпотентного ключа/проверяемого состояния
цели гарантия — at-most-once + `unknown`. Реальный DSH reload и физический
kill процесса этим unit-набором не проверялись; это отдельная проверка на
следующем уровне. Журнал — локальный JSONL, не защищён от root/процесса с
правом записи; отдельный writer/HMAC — в следующих работах.

## Вывод

E2.4.2 закрывает контрактную границу и восстановление на уровне тестов:
C/D без owner approval не доходят до effect; A/B пишут журнал; сбой между
started и outcome не превращается в успех/повтор. Второе мнение учтено:
WAL, binding, single-use, unknown, truncation recovery, concurrency.
