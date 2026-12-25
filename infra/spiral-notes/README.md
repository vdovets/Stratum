# `@stratum/spiral-notes`

E6.6, first small piece: a header action **Заметки** in a DSH conversation.
Select text, open the action, add a comment/tag, save. Notes are stored in
`localStorage` per session (`stratum-notes:v1:<sessionId>`), redacted locally,
and never sent to a server. Fields: quote, comment, tag, message/session anchor,
created time. The list is read-only history (delete is possible); E6.7/E6.8
bookmarks, timeline and resume context live separately in `@stratum/spiral-bookmarks`.

E6.9: a note can be turned into a memory candidate by an explicit button; the
candidate starts in quarantine (`stratum-notes-candidates:v1`), only a manual
owner action promotes it, and export produces Markdown with redaction and
HTML/Markdown escaping. Nothing becomes a rule automatically.

0.3.0: confirmation boundary (23.12.2026): `promoted` in localStorage is a UI intent only, not a trust boundary; the host half is empty and no server/rule consumes candidates. If a note candidate ever becomes a rule/memory input, a server-side owner handshake (authenticated one-shot, confirmation stored outside the browser) is mandatory and existing localStorage `promoted` values are treated as unconfirmed until re-confirmed. See `docs/notes-confirm-boundary.md`.

0.4.0 (E6.10): voice → note draft. An explicit **Голос** button records audio in the browser (`MediaRecorder`) and POSTs it only to the local host route `/api/stratum-notes/transcribe`; the host half forwards audio solely to the local STT service (`STT_URL`, default `http://stt:9000/asr?language=ru&output=json`) and returns recognized text. The text goes into the comment field as a draft and is saved only by an explicit owner click; notes and quotes never leave the browser, audio never goes to an external network. Host half still does not read notes or candidates.

0.3.0: concurrent tabs are serialized with `navigator.locks` (tag `stratum-notes:<key>`) around read-modify-write for notes and candidates; fallback is an in-tab promise queue. No network access added.
