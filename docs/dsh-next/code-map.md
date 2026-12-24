# Карта кода DSH 0.3.0-rc.4 (фаза 0)

Снимок и отпечатки — `docs/dsh-next/snapshot.md`. Карта — по распакованному tarball, без запуска.

## Состав пакета
- `lib/` — собранный код и типы (`lib/types/*.d.ts`), точки входа `bin.js`, `profile-boot.js`, `plugin.js`, схемы конфигурации.
- `src/` — TypeScript-исходники (профили, плагины, утилиты).
- `docs/` — `cordis-api/*` (context/events/fiber/registry/service), `cordis-tutorial/01..07`, `cordis-primer.md`, `tool-catalog.md`, `tool-execution-pipeline.md`, `persistence-schema.json`.
- Зависимостей 98. Ключевые новые пакеты 0.3.x: `dsh-session-persistence-sqlite`, `dsh-timeline`, `dsh-session-auto-resume`, `dsh-client-ui-connectors`, `dsh-client-ui-exec-host`, `dsh-cua-mcp`, `dsh-read-aloud-bundle`, `dsh-office-frame-forwarding-bundle`, `dsh-sdk-preset`, `dsh-latest-reminder`. Убраны: `dsh-personalized-recommendations`, `dsh-deepseek-chat-import`.

## Что важно для переезда с 0.2.2-rc.5
1. **Peer-проверка во время работы**: бандл из реестра с `engines.dsh <0.3.0` не загрузится. Наши `link:`-плагины без заявленного `engines.dsh` не отсекаются; у `@stratum/spiral-dispatcher` заявлено `>=0.1.0-rc.2 <0.3.0-0` — при переезде снять/расширить.
2. **Хранение сессий**: sqlite-персистентность (`docs/persistence-schema.json` в пакете) — проверить чтение существующего профиля/сессий и плагины, читающие логи (`spiral-dispatcher`, `session-folders`, `session-handoff`, `registry`).
3. **Контракт плагинов**: Cordis API (context/events/fiber/registry/service) сверять с `docs/cordis-api`; наши плагины работают через `ctx.connection.fetch.register`, `ctx.slots`, `uiWorkspace`, `session/event` — проверить наличие в собранном `lib`.
4. **Node**: `^24.22.3 || >=26.13.1`; образ — `node:24-slim` (на сервере v24.22.3).
5. **Миграция профиля**: новый стек — отдельный том профиля (`/opt/stacks/dsh-next/home`), прод-профиль не трогаем; перенос настроек — фазой 1 после замера паритета.

## Шаги фазы 1 (после отдельного «да»)
- Собрать образ `stratum/dsh-next:0.3.0-rc.4` из `infra/dsh-next/Dockerfile`, развернуть черновик `infra/dsh-next/docker-compose.yml` (тома/сеть отдельные, поддомен `spiral.offlinenet.io` — отдельным решением).
- Проверить загрузку всех `link:`-плагинов, адаптировать `engines.dsh`, паритет по функциям прода по логам; тесты на каждую адаптацию.
- Критерии cutover и откат: старый стек не трогать; новые данные пишутся только в новый; срок обратимости — решение владельца.
