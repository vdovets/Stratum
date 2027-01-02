# Public session link (`@stratum/public-session-link`)

Adds a **Публичная ссылка** (Public link) button to the session header, next to
**Поделиться**. It creates a static read-only snapshot of the current session for
external readers such as Perplexity, which cannot sign in to DSH or LiveShare.

## What it does

- **Create**: asks the host to run `scripts/liveshare-public-snapshot.mjs --session <id> --json`
  and returns a capability URL `https://liveshare.offlinenet.io/__liveshare/public/<token>`
  (plus a `.txt` variant). The snapshot contains only user/assistant text, masks
  known secrets, and is served by the relay without a login.
- **List**: shows existing snapshots for the current session with expiry and
  message count, and copies HTML/TXT links.
- **Revoke**: deletes the snapshot files (the link starts returning 404 right away).
- **TTL**: 1 hour, 24 hours or 7 days (default 7 days; the host clamps to 1–720 h).

## Limits and risks

- The link is a **capability URL** — anyone who has it can read the transcript.
  Do not publish it; revoke it when done; prefer a short TTL.
- The snapshot is **static**: messages sent after creation are not included.
- Only text of `user`/`assistant` messages is exported — no reasoning, tool
  output, attachments or workspace files.
- Known secrets (relay credentials, Portainer and GitHub tokens) and
  `password=`/`token=` assignments are masked; internal host names and paths may
  still appear — share only with trusted readers.
- LiveShare (signed-in, interactive shares) is unchanged and separate: this
  plugin only produces static snapshots.

## Routes (owner DSH browser session required)

- `POST /api/stratum-public-link/create` `{sessionId, ttlHours?, title?}`
- `GET  /api/stratum-public-link/list?sessionId=...`
- `POST /api/stratum-public-link/revoke` `{token}`

## CLI equivalent

`node scripts/liveshare-public-snapshot.mjs --sessions`, `--session <id|part of title>`,
`--list`, `--revoke <token|all>`, `--revoke-session <...>`, `--prune`.
