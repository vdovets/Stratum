# DSH-адаптер: контракт v1

Зачем: Spiral-модули не должны импортировать DSH напрямую. Один адаптер
скрывает версию, плагины, события, approvals, секреты, hot reload и headless;
при смене DSH меняется адаптер, а не E1/E2.

Версия контракта: **1**. Владелец: Spiral. Реализация — E2, но E1 уже обязан
говорить только через этот интерфейс.

## Интерфейс

```ts
type DshVersion = { cli: string; profile: string; channel: 'web' | 'headless' | 'desktop'; desktop: 'verified' | 'unverified' | 'absent' }

interface SpiralDshAdapter {
  version(): Promise<DshVersion>
  plugins: {
    install(spec: { path: string; version?: string }): Promise<InstallResult>
    enable(entryId: string): Promise<StateResult>
    disable(entryId: string): Promise<StateResult>
    remove(entryId: string): Promise<RemoveResult>
    snapshot(): Promise<ProfileSnapshot>
    rollback(snapshot: ProfileSnapshot): Promise<StateResult>
    list(): Promise<PluginEntry[]>
  }
  events: {
    subscribe(name: string, handler: (event: unknown) => void): () => void
  }
  approvals: {
    ask(request: ApprovalRequest): Promise<ApprovalOutcome>
  }
  credentials: {
    // value never leaves the adapter; modules only describe/reference it
    describe(ref: CredentialRef): Promise<{ configured: boolean; source?: string; writable: boolean; masked?: string }>
  }
  hotReload: { enabled: boolean }
  headless: {
    run(task: string, options?: { timeoutMs?: number }): Promise<HeadlessResult>
  }
}
```
type ApprovalRequest = { title: string; body?: string; tool?: string; sessionId?: string }
type CredentialRef = string  // DSH credential reference name, never its value
type ApprovalOutcome = 'allowed-once' | 'rejected' | 'cancelled' | 'unavailable'
type ProfileSnapshot = { id: string; entries: unknown[] }
type InstallResult = { entryId: string; version: string; applied: boolean; error?: string }
type StateResult = { entryId: string; enabled: boolean; fiberPhase: string | null }
type RemoveResult = { entryId: string; applied: boolean }
type PluginEntry = { entryId: string; enabled: boolean; fiberPhase: string | null }
type HeadlessResult = { ok: boolean; exitCode: number; output?: string; error?: 'credential' | 'profile' | 'timeout' | 'unsupported' }

## Инварианты

1. **DSH не форкаем.** Адаптер — единственная точка импорта DSH; модули видят
   только этот контракт.
2. **Версия видна.** `version()` возвращает CLI/профиль/канал; неподдерживаемая
   версия — `unsupported`, а не тихая деградация.
3. **Плагин — транзакция.** `install` → `enable`/`disable` → `remove`; после ошибки состояние перечитывается; откат — `snapshot` → `rollback`, затем сверка `list`.
4. **Approvals fail-closed.** Нет ответа/ошибка — `unavailable` или `rejected`; `ask` не логирует секреты и не подменяет ответ.
5. **Секреты не выходят.** Значение не покидает адаптер; модулям доступны только `describe` (`configured`/`source`/`masked`), в логи и события — ничего.
6. **События — факты.** `subscribe` возвращает disposer; ошибка одного слушателя не ломает остальные; водопады DSH адаптер не выдаёт за broadcast. Обработчик `session/event` не вызывает append/approval синхронно: DSH запрещает повторный append, адаптер ставит задачу в очередь.
7. **Hot reload — флаг, не обещание.** `enabled` отражает профиль; модуль не
   рассчитывает на reload, если флаг false.
8. **Headless — отдельный канал.** `run` возвращает `ok/exitCode/output`,
   ошибки credential/профиля — явные; не смешивается с web-сессией.
9. **Десктоп — отдельный канал.** Пока не проверен, `desktop` возвращает
   `unverified`, а E1 не обещает десктоп.

## Что уже подтверждено (E0.5)

- поддерживаемая версия: `0.2.2-rc.5`; ручная канарейка — `node scripts/dsh-spike-canary.mjs`; ночное расписание `dsh-canary` настроено (pinned и upstream `@latest`);

- сервер `0.2.2-rc.5`, профиль `web`;
- `install → enable → disable → remove` бандла на сервере: `application: applied`,
  `fiberPhase` переходит `active → null → active`, запись после remove исчезает;
- headless CLI существует, но end-to-end не подтверждён (`MISSING_CREDENTIAL`,
  `EACCES` профиля);
- desktop `0.3.0-rc.1` — `unverified`;
- события подтверждены в изолированном headless (`session/created`, `session/event`); approvals — `ask` без ответчика → `unavailable`, `never` → `rejected` (см. [спайк](experiments/dsh-spike.md)); hot reload — config-only в изолированном web (правка `cordis.patch.yml` → `SPIKE_LOADED`), code-HMR не проверяли; headless HMR отключён.
- снимок/rollback проверен в изолированном профиле: add → загрузка, remove → пакета нет, package/cordis совпали с хешами до пробы (см. спайк).

## Деградация

| Ситуация | Поведение |
|---|---|
| `version()` 0.2.2-rc.5 | supported (проверено) |
| `version()` 0.2.x иначе | policy, отдельно не проверено |
| `version()` 0.3.x | `unverified`; модуль стартует только с явным флагом |
| `version()` иначе | `unsupported`; модуль не стартует, панель показывает причину |
| плагин не ставится | `InstallResult.error`; профиль остаётся как был |
| approvals недоступны | `unavailable`; действие не выполняется |
| headless без credential | `HeadlessResult.error='credential'`; не ретраить молча |
| desktop не проверен | `desktop: 'unverified'`; фича помечена server-only |
| HMR выключен | модуль работает без перезагрузки; изменение — рестартом по «да» |

## Ворота E1

E1 не начинается, пока E0.5 не закрыт целиком (официальные источники, событие, отказ в доступе, снимок/rollback, канарейка). После этого E1 разрешён **server-first**, если:

1. адаптер v1 реализован или есть тонкая заглушка, не импортирующая DSH в модуль;
2. пилот (`dsh-tags`/`dsh-push`) ставится/снимается на сервере, профиль
   возвращается в исходное состояние;
3. E1 не требует desktop/headless;
4. откат должен быть описан и проверен снимком: `snapshot` → `rollback`, затем `list_plugins`.

Если E1 требует desktop или headless — сначала отдельная проба этих каналов,
не «заодно» с модулем.

## Реализация E2.2

`infra/spiral-adapter` (0.1.0): `createAdapter(host)` реализует интерфейс контракта v1 (нормализация `unsupported` и очередь событий ещё нет);
`createCtxHost(ctx, { agent })` зовёт существующий `ctx.approval.request`;
`runAction` подключает `actions.js` к `approvals.ask` (C/D) и journal-callback
(A/B), fail-closed при отказе/ошибке. Тесты — 8 на fake host; живое
подключение к `ctx.approval` и писателю журнала — отдельный шаг.

## E2.4.2 boundary

`infra/spiral-adapter/boundary.js` — WAL `intent → started → outcome`, binding approval, single-use approvalKey, recovery, at-most-once + `unknown`. `runAction` делегирует в boundary; journalFile обязателен.
