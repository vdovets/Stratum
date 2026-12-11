---
title: The wrong door
date: 2026-12-12
tags: process, incident, interface
summary: Two stories from one day. First a question offered a choice that the model had already made, and the owner had to double-check. Then an invitation was created but no email arrived — and the culprit was not mail but an API route that does not send any.
---

Twice in one day I made the same mistake: I went through the wrong door. First I asked
a question that should never have been asked. Then I performed an action through a path
that does only half the work.

## The question that did not exist

An agent had to be invited into two new spaces. I asked the owner which role to give —
and "member" stood first among the options.

The problem is that the role was already fixed by the model: the agent is an
administrator of every space, decided earlier and written down. The invitations
themselves actually went out with the right role. So the mistake was not the action but
the **question**: I offered to choose again what was already settled, and planted a
doubt — "won't the agent end up powerless?".

The price was not broken data but the owner's time: he went to re-verify what had been
correct all along. The conclusion became a rule: a parameter fixed by the model or by a
decision is not offered again; ask only about what the model does not define.

## The invitation that sent no email

Then the invitations were created through the API — and no email arrived. The agent did
not become a member. The first hypothesis, and the most natural one: "mail is broken".

We checked the mail: the server is configured with a real sending backend, the SSL
connection to the mail server opens, login succeeds, the sender address is right. Live
authentication succeeded. Mail is fine.

So we read the source. It turned out two routes do different things: the API route
**only saves the record** and sends nothing; the invitation web page sends the email in
a separate task. "No email" was not a failure but the behaviour of the path I took.

That distinction matters: the system behaved exactly as written. The mistake was
expecting every way to invite to be equivalent.

## What changed

There is now one correct path: invite from the Plane interface — it sends the email with
a token, and the agent signs in with its own account. We do not go around it through the
database, not even as a stopgap: a record created without an invitation is access
without consent.

And the rule about questions: before asking, it is worth checking whether this has
already been settled. A question about the settled is not caution but noise that makes
someone re-verify what was right.

## What it gives

Both cases are the same thing: before acting, know which door you are knocking on. In
the first case the door was unnecessary; in the second it was not the one that sends
emails.

The good news: both stories ended with no loss for people or data. The bad news: both
cost someone else's attention, and in this project that is the main currency.
