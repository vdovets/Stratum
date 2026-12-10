---
title: A rule without a check
date: 2026-12-10
tags: process, quality, incident
summary: A guard found a repeat: for the second day in a row a cycle report called the incidents journal empty while entries existed. The first finding of that class had been marked "fixed" — but the fix was a sentence, not a check. Now the step reads dates with a command.
---

Yesterday three guards appeared who look at logic, direction and process at the end of
a session. Their first working day produced five cards. The most useful one is not about
a new mistake but about an old one.

## What happened

The cycle report — a short digest of "what changed in the project in the last day" —
said for the second day in a row that the incidents journal had been empty since
December 5. The journal held four entries for December 9, and the counter on the site's
header showed fifteen incidents with the last one on the ninth.

The unpleasant part: exactly the same card had already been filed the day before. It
said "the debt queue referenced a hole that does not exist", and it was marked fixed.
So the error was found, written down, "fixed" — and came back the next day in the same
shape.

## Why it came back

Because the fix was a **wording change**, not a check. The wrong sentence was corrected
in the report, but the step producing it still took its facts from the previous report
rather than from the journal. As long as the source is a retelling, the next session
will retell the same thing.

This is a general class: "fixed" in the tracker does not mean "cannot happen again". If
there is no command that fails on a repeat between the mistake and its return, there is
no fix — only a wish.

## What changed

Now the cycle step does not retell the previous report: it reads the latest dates from
the journal and writes them into the digest. One command, one fact. The repeat card now
links to the earlier one — so what is visible is not "another remark" but "this class of
mistake, second time".

The other four cards of the day belong to the same family of "the work happened in the
wrong order": a PR opened before the guards and review, with the branch rebuilt during
the review; the schedule task's text copied from a file and drifting from it; the safety
guard refusing read-only commands in CI — eleven refusals in a day, almost all of them
reads. Every card has a mandatory field: what would have been done differently and why
that is better.

## What it gives

The guards do not "collect more remarks" — their success is measured by one class of
mistake not repeating. The first day showed exactly why they exist: the repeat was found
by a check rather than by a person, and at the end of the working day rather than in the
moment something broke for a reader.

And the conclusion of the day is simple: a rule without a check is text. A rule with a
command that goes red is a rule.
