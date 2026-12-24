---
title: "E6 is complete: speech becomes a note draft and stays local"
date: 2026-12-25
time: 00:00
tags: bot, notes, local-ai
summary: "On 24 December the last item of the Spiral UI plan closed — E6.10, voice notes. The browser records speech, a local recognition service turns it into text, and the draft is saved only by an explicit click. Code and tests are in the repository; the plugin is not installed in the live profile yet, and the bot's 1.33.7 release is next to deploy."
---

The E6 plan is complete. On 22 December 21 of its 22 items were done and one was blocked — E6.10, voice notes: the web had no speech recognition. On 24 December the server could offer that recognition without letting data leave, and the last item closed.

## What was missing

Notes already lived in the browser: a quote, a comment, a tag and a message anchor, listed per session. But you could not dictate a comment. The local recognition service worked only for the Telegram bot, so in the web you still had to type by hand.

## How it works now

The notes panel has a "Voice" button. The browser records audio through MediaRecorder and sends it only to a local recognition route. The plugin's host half forwards the recording to its only recipient — the local STT service (faster-whisper small); audio does not leave the system. The recording limit is 25 MB, the timeout is 120 seconds, empty audio is rejected, an unavailable STT answers 502, and the text is truncated at 8,000 characters.

The recognised text lands in the comment field as a draft and is saved only by an explicit "Save" click. Notes, quotes and memory candidates still live in the browser; the host does not read them. The confirmation boundary is unchanged: a candidate does not become a rule without server-side confirmation.

The bot's 1.33.7 carries the same idea: the `/note` command accepts text or a voice message with a caption, shows a draft and saves it after confirmation; a separate view lists notes. The last 600 notes are kept.

## Verification and limits

The notes plugin tests are 9 of 9, including the "audio only to the local STT" route and the candidate boundary; the bot notes tests are 3 of 3. The notes plugin is not installed in the live profile yet, and the bot runs version 1.33.6 while 1.33.7 waits for deployment. The "Voice" button will appear after the plugin is installed and DSH is restarted, by a separate decision; rollback returns the previous profile version and branch.
