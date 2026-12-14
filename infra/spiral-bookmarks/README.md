# `@stratum/spiral-bookmarks`

E6.7/E6.8: a header action **Закладки** and a left timeline. A bookmark stores the
message anchor, a scroll offset fallback, a label, a type, a time, and a resume
context: goal, plan, files and a quote. Anchors are DSH's real DOM markers
`data-chat-flow-key` + `data-chat-flow-kind` (`user`/`steering`/`assistant-step`,
reasoning seats excluded); `data-chat-node-key` and `data-message-id` stay only as a compatibility fallback. Everything lives in
`localStorage` per session (`stratum-bookmarks:v1:<sessionId>`); the last visit
is `stratum-bookmarks-last:v1:<sessionId>`, the opt-in auto-bookmark flag is
`stratum-bookmarks-auto:v1:<sessionId>`. No network.

Goal and plan come from the real session projections (`goal`, `todos`). Files
are entered explicitly when the bookmark is placed; the quote comes from the
selected text. Auto-bookmark is off by default: when enabled, a finished
assistant answer (`running` true→false) adds one bookmark on the last
`assistant-step` with a cleaned quote. Known secret shapes are redacted before
saving. «Продолжить отсюда» jumps to the last bookmark and shows the saved
goal, plan, files and quote. This is not the event-beacon journal
(`docs/spiral/beacons.md`): same old word, different layer; the UI layer is
called bookmarks.
