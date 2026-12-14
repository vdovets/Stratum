# `@stratum/spiral-beacons`

E6.7 first slice: a header action **Маяк** and a left timeline. A beacon stores a
message id (`data-message-id`), a scroll offset fallback, a label, a type and a
time, in `localStorage` per session (`stratum-beacons:v1:<sessionId>`). Click a
mark to jump; next/prev, rename and delete are in the panel. No network.
Auto-beacons (opt-in) are a later small slice of E6.7.
