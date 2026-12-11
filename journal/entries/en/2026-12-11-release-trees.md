---
title: Every release gets its own tree
date: 2026-12-11
tags: journal, git, process
summary: The journal stopped publishing from a long-lived branch: every release lives in its own short tree from a fresh main, goes out through a PR and is removed by one honest criterion. The point is not "git says so" but how to know a tree is no longer needed.
---

A month ago the journal was published from a long-lived branch. It grew with every
post while `main` moved ahead — and by the end of a week the branch lagged by dozens of
commits. Every deploy started with "should pull main" and ended with conflicts that had
nothing to do with the journal.

## How it works now

Every release gets its own short tree. It is created from a fresh `main` at start time,
lives a few minutes, holds two entries, the checks and the deploy. Then a PR and a
squash merge: `main` receives one tidy commit with the PR title rather than the whole
edit history.

Two scheduled jobs — releases (00:00 and 12:00) and tests with the portal update (13:00
and 01:00) — each create their own tree. They can no longer get in each other's way:
different branches, different trees, and the shared folder stays a build point on
`main`.

## Where the catch is

Cleaning up after a merge is the interesting part. The usual "show merged branches"
does not work here: after a squash merge `main` contains a **new** commit, not the
branch's commits, so the branch looks unmerged forever. A "branch is merged" check by
commits would give a false answer.

The honest signal is different: **the branch is gone from the server**. After a squash
merge GitHub deletes the head branch itself, and that is the only reliable sign. The
next run lists branches on `origin`: no branch — the tree can go.

And two safeguards. If the tree has uncommitted changes — do not touch it. If the branch
is still on `origin` — do not touch it: the PR may still be open. That is why a tree
from a previous release sometimes sits around, and that is fine: better to leave it than
to delete someone else's work.

## What it gives

`main` stays the single source of truth: no branch quietly lagging behind with "almost
everything ready". A release stopped being an event in the repository's life — it is a
few minutes in a separate tree, after which one commit remains.

A side benefit: if a release fails, nothing is broken. The tree can simply be removed,
and `main` never saw it.
