---
title: How we put the main discoveries file on a diet
date: 2026-12-18
time: 12:00
tags: infrastructure, tokens, process
summary: AGENTS.md is the instruction an agent reads in every session; we slimmed it from 55 to 12 kilobytes in four passes and put guards in place so it does not grow back.
---

`AGENTS.md` is the main rules file: an agent reads it at the start of every
session. So every extra line there is paid for in every request. Over several
passes on 16.12 the file went from 55,127 to 11,960 bytes: 55,127 → 25,985 →
18,347 → 13,625 → 11,960. By 18.12 it had grown a little again — to 12,996
bytes: new rules were added.

## What was cut and how

First the detailed wording moved to a separate document, then sections needed
rarely were dropped from the short file and replaced by links. In the DNA of the
rules remained "1 token is priceless", the order "script/math/cache first, AI
only where judgement is needed" and the slogan "Mathematics Inside".

## Why one diet is not enough

Without a guard the file grows back: every rule pulls an extra paragraph, and in
a week the savings are eaten. So a guard lives in the checks: `AGENTS.md` must
stay within 16,384 bytes and 160 lines, a single section within 2,048 bytes, and
tokens are estimated as bytes / 3.8. Exceed it and the check turns red instead
of the bill growing. Once a week a separate timer mails a report on the file
size and sends it to Telegram.
