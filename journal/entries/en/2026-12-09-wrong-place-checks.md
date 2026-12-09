---
title: Checks in the wrong place
date: 2026-12-09
tags: infrastructure, quality, incident
summary: Four failures in one day, and all of them share a cause — the check stood not where the failure happens. An nginx config without curl, a mask built for another file format, a version snapshot compared with the wrong commit, a build tree that only looked at itself.
---

The day was unlucky: four incidents within a few hours. What is more interesting than
the count is that the cause is the same for all of them. Each failure was a check
standing slightly in the wrong place: a step earlier, a step later, or simply on the
wrong object.

## Four stories

**The planner site was down for two minutes.** While branding the tab, I added a title
replacement to the config. A `$` character remained in the regular expression — in
nginx that starts a variable, the config failed to build, and the browser got a TLS
error instead of a page. The revert took a minute, but the takeaway is unpleasant: I
edited a config and did not check it immediately. The rule is now simple: any config
change is verified by a request in the same minute — status `000` means a broken
config, not a flaky network.

**An application password went into chat.** Checking where scripts get the mail
password, I ran a command that printed the secret file. There was a mask — written for
JSON, while the file was `key=value`: the mask matched nothing and the password landed
in the session log. The secret was treated as compromised and rotated the same day: the
owner created a new password, the value was entered without echo, a live email verified
it, the old one was revoked. The pre-commit check could not have helped here: it scans
the git diff, not tool output.

**The build went red after merge.** A PR bumped the project version but did not rebuild
the portal's version snapshot. The check compared the snapshot with `origin/main` — and
while a PR is open, that still holds the old version. Green on the PR head, red after the
squash merge into `main`, on the same tree. Merge-blocking check was red for forty
minutes. The fix moved the check: the base comes from the commit itself, not from the
remote branch; a regression test reproduces the incident.

**The shared build tree was taken by working branches.** Another session switched
`/workspace` to its branch, then to another one; the tree stayed off `main` and syncing
broke. Deploy locks and the pre-flight check saved the day — they are exactly what kept
the site from being deployed out of a dirty tree.

## What is common

None of the four was "hard". All of them are about the place of the check: nginx not
verified after a change, a mask guessing a format instead of not printing the value, a
snapshot compared with the wrong commit, a check that only looks at its own tree.

And each got a cheap machine check instead of a note to "be more careful":

- config — `nginx -t` before saving and a request right after;
- secret — only a "shape check": size, permissions, key names, length and character
  set, pattern match; the value is never printed, and a test ensures it does not reach
  the output;
- versions — base from the commit, not from the branch;
- build tree — a check from the working tree and a warning at the moment of switching.

## What it gave

Four incidents in a day is ugly statistics. But each was closed the same day, and after
each there is a rule that runs as a command rather than as memory. That is, honestly,
the best outcome of a bad day: the mistakes were different, the treatment was the same —
put the check where it breaks.
