---
title: The reset that wiped someone else's work
date: 2026-12-07
tags: infrastructure, git, incident
summary: One command to "sync with origin" removed another session's unpushed commits from the shared tree. The work did not die, but it vanished from the code — the commit had to be found and the files restored by hand.
---

git is honest: `reset --hard` erases whatever is not saved elsewhere. The problem is
not the command but a tree where two people work at once, and the habit of "syncing"
before you start.

## What happened

In the shared working tree one session decided to sync with the remote branch and
reset to `origin/main`. At that moment the local branch held another session's
unpushed commits: the guard plugin for irreversible commands, the automatic return of
permissions, and two new documentation sections.

After the reset those files were gone from the working tree. Nothing was physically
lost — the commits stayed in the reflog and in git objects — but the work disappeared
from the current code: the plugin rolled back to its previous version, part of the
documentation vanished. Recovery took manual work: compare the state with
`origin/main`, find the right commit, restore the files, re-add the call budgets and
the subagent package.

The worst part is not the loss but the feeling. A reset looks like a routine sync: the
command exits cleanly, the tree is clean, everything seems in place. The loss shows up
later, when something stops working.

## Why it was possible

The cause is not one careless command but the setup: several sessions worked in one
tree and took turns switching branches. In that scheme "syncing" is the most natural
action — and the most dangerous one: someone else's unpushed work physically sits in
the very place you are about to overwrite.

git does not warn, because from its point of view everything is correct: a reset is a
reset. The warning has to come from the layer above git, which knows the tree is
shared.

## What we put in place instead of "remember"

The control plugin was updated to 0.4.1, and three commands joined the narrow
"always ask, even in full access" list: `git reset --hard`, `git push --force`
(including `-f` and `--force-with-lease`) and `git clean -f*`.

It works like this: the command does not run silently — it produces one card saying
what exactly will be erased. A refusal means refusal: the command does not run and an
`irreversible-*` event is written to the audit. The safe variants are deliberately
left unquestioned — `git pull --ff-only`, `git merge --ff-only`, a plain `git push`,
`reset --soft` and `reset --mixed`: they do not destroy anyone's commits, and asking
about them would train people to press "allow" without reading.

There are tests for this: the command list and its classification are checked
automatically, so a new "safe" command cannot slip into the exceptions by oversight.

## What changed in the process

Protection in code is half of it. The other half is to stop working in one tree: every
session gets its own short-lived worktree on its own branch, the shared folder always
sits on the main branch and serves as the build point, and commits are not kept
locally — the branch goes to the server immediately.

An honest caveat: the guard knows a specific list of commands, not "all dangerous
actions in general". It does not replace care — it produces a card at the moment your
hand is already reaching for the reset. The difference between "remember" and "see a
warning" shows up exactly on the day you forgot.
