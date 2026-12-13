# Issue (ready to send): expose session history resync on ISession

Status: **ready, not sent** — owner decision 2026-12-13: post it in GitHub
Discussions of `deepseek-ai/deepseek-harness` only when the trigger fires (a DSH
upgrade or the first broken `resync`); their Issues are disabled. Prepared
2026-12-10 against `@deepseek-ai/dsh` 0.2.2-rc.5, package
`@deepseek-ai/dsh-api-session-controller`. Patch:
[`0001-expose-session-resync.patch`](0001-expose-session-resync.patch).

---

## Title

`feat(session-controller): expose history resync() on ISession`

## Body

### Problem

A session's history stream can fail terminally while the connection and the
control stream stay healthy. After two consecutive carrier breaks the client
stops retrying the history stream (`waitForRemoteStreamRetry` in
`remote-stream.ts`) and records the failure in the snapshot as
`openState: 'error'` (`failEventStream` in `sessions/session.ts`).

Forcing a new connection generation (`connection.reconnect()`) does **not**
heal such a stream: `handleConnected` restarts the session list, the
projections and the control stream, and a new generation re-subscribes only
live streams — the dead history stream stays dead until the page reloads.
That is a poor user-visible outcome: the transcript is frozen in an otherwise
working session, and the only offered recovery is a full reload.

### What already exists

`Session.resync()` (implemented in `src/client/sessions/session.ts`) is exactly
the missing recovery: it drops the current event stream and any in-flight page,
bumps the open generation, resets to `cold` and reopens the window from a fresh
baseline. It is documented as "rebuild an opened history source after address
replacement".

### Request

Add `resync(): Promise<void>` to `ISession` in
`src/client/contract/session.ts` (the concrete class already implements it, so
the change is type-level plus a doc comment and an `@inheritdoc`), so a
feature/bundle plugin can recover without reaching into the concrete class:

```ts
resync(): Promise<void>
```

Behaviour, exactly as the class has it today:

- no-op for a session that was never opened (`openState === 'cold'`);
- the open generation advances, so a stale page cannot publish into the new one;
- projections and the control stream are untouched — they reconnect on their own;
- the call settles when the reopened window has loaded.

Why the contract and not a `connection/reset` event: recovery is per session,
not per connection. One session's stream can be dead while its neighbour's is
fine, and a connection-wide reset would throw away healthy windows.

### Cost we already accept

Widening `ISession` is, by the contract's own comment, "the explicit act of
widening what features may do to a session (and what every test fixture must
stub)". The patch does not touch behaviour; every fixture that stubs
`ISession` grows one no-op method. We are fine with carrying that.

### Workaround in the wild

A client plugin calls `session.resync()` by duck typing ("call it if present"),
bounded to two attempts per break, and stays silent with a console note if a
future DSH renames or removes the method. This works today but it is an
undocumented dependency on an internal method — hence this issue.

### Patch

Attached: `0001-expose-session-resync.patch`. Verified with
`git apply --check` against the 0.2.2-rc.5 sources of
`@deepseek-ai/dsh-api-session-controller`. Two files, +16/−1 lines, no runtime
change.
