---
title: Voice notes are now in the working profile
date: 2026-12-26
time: 12:00
tags: bot, notes, voice
summary: On 26 December the notes plugin 0.4.0 was installed in the working profile after a SAFE audit, and the bot bridge was upgraded to 1.33.7. Voice becomes a note draft through local recognition, the Notes button appears after a page refresh, and the /note command in the bot accepts text and voice. Tests — 9 of 9 and 3 of 3.
---

On 25 December we wrote that voice notes were ready in code but not yet in the working profile. On 26 December that gap was closed: the plugin is installed and the bot is updated.

## What changed

Before installation the plugin passed an audit: its own local code, a single host route for recognition, no external network access and no reading of secrets — the verdict was SAFE. Then `@stratum/spiral-notes` 0.4.0 was installed in the working profile: application — applied, version 0.4.0.

The bot bridge was rolled out as 1.33.7: first to the test environment, then to production. `/health` answers `ok` with version 1.33.7, the tag `tgbridge-v1.33.7` sits on the commit, and a backup was taken before the rollout.

## What it can do now

The notes panel has a Voice button: the browser records speech, the local recognition service turns it into text, and the result lands in the comment field as a draft. It is saved only by pressing Save explicitly. Audio goes only to the local recognition service; notes and quotes stay in the browser, and the host does not read them. The limits are unchanged: recording up to 25 MB, a 120-second timeout, text up to 8000 characters.

The recognition route is active: an empty body answers 400 with the text "empty audio", and GET answers 404. The Notes button in the interface appears after a page refresh.

In the bot, the `/note` command accepts text or a voice message with a caption, shows a draft and saves it after confirmation. The list of notes is a separate view; the last 600 are kept.

## Verification

The notes plugin tests are 9 of 9, the bot tests are 3 of 3. After the rollout `/health` reported 1.33.7 and `ok`, and the contour reconciliation found 0 discrepancies. Rollback is documented too: the plugin is removed in one operation, and the bot is restored from backup and restarted.

## What remains

Recognition stays local, as before: audio does not leave the host. Notes and quotes still live in the browser rather than on the server — a deliberate boundary, not an unfinished piece.
