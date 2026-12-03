---
title: An object without a number does not exist
date: 2026-12-04
tags: infrastructure, quality, documentation
summary: A cross-check of the whole contour: 86 objects, 188 checks and seven sources. The first run found 22 discrepancies — from a server map that no longer matched reality to a live service that was not in the repository. Now it is 188 out of 188.
---

The contour grew fast: server, bot, site, portal, documentation, external services.
Each source appeared at its own time and by its own hand. The result is predictable:
something exists in the runtime but not in the map; something is documented but does
not work; something works but is written three different ways. That is not "badly
built" — it is the normal price of speed, and the cure is not heroics but regular
reconciliation.

## Check each against the fact, not against each other

The temptation is to compare every source with every other. With seven sources that
is twenty-one pairs, with ten it is forty-five, and every new entity adds work
quadratically. So the other way round: one registry of entities, where a thing is
entered once and gets a number — a stack, a domain, a timer, a bot command, a portal
page, a document, an external service. Then a matrix of "entity × source": not "the
bot versus the map", but "here are the objects, here are seven sources, here is where
each of them appears".

The runtime is the anchor. Three sources can agree with each other and all three be
wrong; so we compare not a document with a document but each with the fact. Every
cell has a status: present and matching, present but diverging, missing, not checked,
not applicable. There is one more status — "knowingly accepted" — which only the owner
can set, and that distinction matters: it separates a decision from an oversight. It
is also what keeps the system from showing seventy percent forever.

## What the first run found

Twenty-two discrepancies in total. Three examples say more than any methodology.

**The map described a server that no longer existed.** The document a new person
starts with knew three stacks and mentioned services that were gone — while fifteen
were alive. The inventory had already overtaken the map by twelve stacks: two
documents in the same repository contradicting each other.

**A service was running but was not in the repository.** A crypto dashboard with its
database and collector lived in production, while the main branch had no code, no
inventory line and no domain for it. The branch holding the code had drifted so far
that nobody ever merged it. Had that branch been lost, the service would have been
rebuilt from memory.

**The live bot was built from code that existed in no branch at all.** Production ran
a newer version than git did: the live bot had 53 commands, the repository had 52,
and a command people used every day did not exist in the code. The danger is not
cosmetic: a routine deploy would have silently rolled the bot back a version.

Then documents lagging behind reality: the handover for a new session knew eight
stacks out of fourteen, the portal rules covered eight pages out of twelve, the access
table was three services short. Plus an orphaned container from a one-off test run,
left running for a day.

Today twenty-five items are closed, three new ones appeared after the branches were
merged — zero open discrepancies, and the matrix stands at 188 out of 188. Checked:
86 objects, 20 containers, 54 bot commands, 12 portal pages.

## The rule and the rhythm

The main rule is short: an object without a number does not exist. A new stack,
domain, timer, command, page or document gets a registry line with a number in the
same change. This is enforced by machine: the run compares the live contour with the
registry and fails when it finds an object with no number; a separate gate in the
build catches duplicate numbers and matrix links to rows that do not exist. The system thus does not depend on memory —
you can forget, but you cannot pass the check.

Progress is computed from the matrix, never typed by hand: changing a status means
changing the matrix. Once a week, on Sundays, an automatic run: a short report to
Telegram and by email — the global percentage, what changed, new gaps, what closed.
The full table lives on the portal, not in the email. On failure, an alert carries
the check number, so there is no guessing about what broke. Once a month, a manual
pass over what a machine cannot verify.

And one ordering decision that mattered more than the tooling: picture first, fixes
second. While the survey is running, findings are only recorded. Otherwise you start
fixing symptom by symptom and end up an hour later repairing consequences instead of
the cause.

## What it gives

Not "everything seems to be in place" but "one hundred and eighty-eight checks out of
one hundred and eighty-eight, here is the evidence, here is what remains unchecked".
And an honest caveat: while production runs ahead of the repository, a green
cross-check lies. So the first thing fixed is not the percentage but the
discrepancy — and only then is the percentage worth believing.
