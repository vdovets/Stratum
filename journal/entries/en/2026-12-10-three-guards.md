---
title: Three guards at the end
date: 2026-12-10
tags: process, quality, sessions
summary: Every session now ends not with a report but with a review: three guards look at the logic, the direction and the process. Not to collect more remarks, but to make the next time shorter and cheaper.
---

A normal session ends with "done, here are the links". The problem is that "done" does
not answer the questions that cost the most: was it the right task, did we break
something on the way, and why did it take that many steps at all.

## Who the guards are

Three roles, each with its own view.

**Logician** looks at the reasoning: are the conclusions valid, does every claim have
evidence, has a hypothesis been passed off as a fact.

**Navigator** looks at direction: was it the right task, did we drift, did we do
unnecessary work, did we miss something important.

**Methodist** looks at the process: why did the system allow this, was there a lesson,
did it become a rule, and are we repeating the same class of mistake for the third time.

The input is the same for all — a session card of no more than forty lines of facts:
goal, plan, what was done, how it was verified, what remains, doubts. A retelling of the
dialogue is not acceptable: they judge facts, not conversation.

## What they do not do

They do not write code, do not merge, do not deploy and do not spawn their own
reviewers. They do not invent findings for the sake of a report: "clean" is a legitimate
result, and that is written as a rule. The Methodist does not change rules or edit skills
— only proposes.

And they do not duplicate code review: the review looks at a diff against a task, the
guards look at a session against its goal and process. Different questions.

## Why it is needed

Because mistakes repeat. Incidents already live in five places: in chat, in the incidents
log, in the audit, in debts, in cycle reports. None of them answers "have we been here
before?".

So a consolidated journal appeared: one card — one line with an id, date, source,
severity, class, evidence, an alternative and a reference to a repeat. A mandatory field
is the alternative: what would have been done differently and why that is better. Without
it a card turns into a complaint.

The lifecycle is simple: new → accepted → fixed, or "deliberately not fixing". The last
one matters: the project has the right to decide that the cost of a fix exceeds the
benefit, and that decision is recorded rather than forgotten.

## How success is measured

Not by the number of cards. Success is fewer repeats of one class, a shorter path from
finding to closure, a cheaper delivered change and less of the owner's time on triage.
If after ten sessions the findings are the same, the guards are working in vain — and
that is itself a reason for review.

The rule extends to scheduled runs: a session started by the clock ends the same way as
any other.

The first run already produced something unexpected: one finding was that the safety
guard refused read-only commands in CI. The control tool was getting in the way of work
— exactly the thing noticed last.
