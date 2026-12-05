# «Развитие DSH 3» — старт

Тема: **страж секретов и ротация токенов**. Продолжение «Развитие DSH 2»
(панель «Диспетчерская» — сделана, проверена, задеплоена).

## Что уже сделано (не переделывать)

- Панель «Диспетчерская» 0.3.0: кнопка «в фоне: N», живые субагенты и задания,
  провал в строку, «стоп» с подтверждением. Владелец посмотрел глазами — работает.
  `docs/control-and-safety.md` §23, тесты `infra/dsh-control/test/panel-dispatcher.test.mjs`.
- Host-половина 0.3.0 работает после перезапуска 05.12 17:15 UTC (`plugin-ready`).
- Портал `/control.html` обновлён и задеплоен.
- Правило секретов и первая половина стража: `docs/control-and-safety.md` §24,
  `AGENTS.md` (разделы «Секреты» и «Терминал»), `scripts/check-secrets.sh`
  (+ `scripts/git-hooks/pre-commit`, включён через `core.hooksPath`),
  `scripts/ask-secret.sh` для ввода одного секрета без эха.
- Инцидент 05.12 записан: `docs/incidents.md` — пять MCP-токенов Яндекса попали
  в журнал сессии.

## Задача сессии

1. **Страж секретов в выводе инструментов** — `@stratum/control` 0.4.0:
   подписка на `tools/post-execute`, маска токенов в содержимом результата
   (`{ kind: 'accept', content: [...] }`), строка «в выводе был секрет, значение
   скрыто», событие `secret-redacted` в аудит. Тесты на каждый шаблон + на то, что
   обычный вывод не портится. Конструкция и риски — §24.
2. **Ротация пяти MCP-токенов Яндекса** — по порядку из §24, «Ротация MCP-токенов
   Яндекса»: сначала отзыв доступа на `id.yandex.ru/personal/data-access`, потом
   новые токены по ссылкам, `scripts/ask-secret.sh`, замена в профиле с бэкапом,
   перезапуск, проверка веб/бота/`/health`, запись в `docs/incidents.md`.
3. **`plugin_vet`** — отчёт автору (`github.com/truelove-dreamer/dsh-plugin-vetting/issues`):
   схема вывода объявляет `additionalProperties: false`, а пакет кладёт `noteZh`.
   Версия 0.5.6 — последняя в npm. Альтернативы (`@perrylink/dsh-plugin-doctor`,
   `@jieai/dsh-plugin-vet`, `dsh-skill-pack-security`) — только после аудита
   по `docs/dsh-plugins.md`. Подробности — `docs/backlog.md`.

## Порядок

1. `bash scripts/preflight.sh`; worktree `.worktrees/secret-guard` → ветка `feat/secret-guard`.
2. Прочитать: `AGENTS.md` (Секреты, Терминал), `docs/control-and-safety.md` §24,
   `docs/incidents.md` (запись 2026-12-05), `docs/backlog.md` (две последние строки).
3. Страж — host-часть `@stratum/control`: код, тесты, `npm test` зелёный, CHANGELOG 0.4.0.
4. Ротация токенов — отдельным шагом, после «да» владельца на отзыв доступа
   и на перезапуск DSH.
5. Документировать: §24 (как проверить стража вручную), `docs/audit/README.md`
   (событие `secret-redacted`), строка в `docs/dsh-plugins.md` о версии 0.4.0.

## Что не трогать

Панель «Диспетчерская» (готова), портал (задеплоен), бота, DNS, сервер.
Порог передачи сессии — **65 %** (решение владельца 05.12), не менять.
Правило терминала: длинное — скриптом, секреты — `scripts/ask-secret.sh`.
