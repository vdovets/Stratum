# `@stratum/spiral-bookmarks`

E6.7/E6.8: a header action **Закладки** and a left timeline. A bookmark stores a
message id (`data-message-id`), a scroll offset fallback, a label, a type, a
time, and a resume context: goal, plan, files and a quote. Everything lives in
`localStorage` per session (`stratum-bookmarks:v1:<sessionId>`); the last visit
is `stratum-bookmarks-last:v1:<sessionId>`. No network.

Goal and plan come from the real session projections (`goal`, `todos`). Files
are entered explicitly when the bookmark is placed; the quote comes from the
selected text. Known secret shapes are redacted before saving. «Продолжить
отсюда» jumps to the last bookmark and shows the saved goal, plan, files and
quote. This is not the event-beacon journal (`docs/spiral/beacons.md`): same
old word, different layer; the UI layer is called bookmarks.
