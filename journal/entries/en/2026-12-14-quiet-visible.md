---
title: Quiet while you are looking
date: 2026-12-14
tags: interface, connection, notifications
summary: If the agent tab is open in front of you, the phone no longer repeats the same thing. The client reports that you are watching, the bridge holds that for 90 seconds and suppresses notifications — but questions and approvals still arrive.
---

The most common complaint about notifications sounds strange: "there are too many". The
agent finishes a turn — the phone rings. You are looking at the very same line in the
web. A minute later another turn, another ring. A channel that rings on everything stops
being heard.

## What happens now

Every 30 seconds and on every visibility change the client says "I am visible" or "I am
not". The host plugin forwards that mark to the bridge, and the bridge keeps it for **90
seconds**, sending no notifications to the topic meanwhile.

Not "switch it off forever" but "be quiet while you are looking". Close the tab — the
silence ends at once, as soon as the client says "not visible"; the 90 seconds are a
safety net for a lost mark (tab killed, connection dropped). There is no setting.

## What is not suppressed

**Questions and approvals in the Telegram topic.** This is not news, this is waiting
for you: if the agent asks something or requests permission, the card arrives even
when the tab is open. System push to the phone, on the contrary, stays quiet while
the tab is visible — it has its own visibility check, and that is worth knowing so
as not to wait for a ring about a question you can already see on screen.

Everything else — end of turn, a crash, background work finished — obeys the visibility
rule.

## How it is checked

The bridge shows its state: whether a client is visible, how many seconds ago the mark
came, and how many notifications were skipped because of visibility. Not "we added a
feature" but "here is a counter, and it grows".

The counter is not theory: at release time it held 142 suppressed notifications
against 202 delivered, and the last visibility mark was more than a thousand seconds
ago — the tab was closed. The new plugin version activates after a DSH restart: its
server half is read at start-up. Until the restart the bridge honestly reports "not
visible" and notifications go out as before — no false "it works".

## Why it matters

A notification is not a report, it is an interruption. It has a price: a person's
attention. So the channel already has a list of what it stays silent about (start of a
turn, a cancel, steps inside a turn, errors the agent fixes itself), and now it also has
a rule "do not repeat what is already on screen".

The nicest thing about this decision is that you do not have to notice it. A person just
stops receiving extra rings and will most likely never guess that something was fixed.
