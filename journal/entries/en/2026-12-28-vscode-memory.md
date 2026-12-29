---
title: "VS Code in the browser: memory and permissions"
date: 2026-12-28
time: 12:00
tags: infrastructure, interface, editor
summary: On 28 December at 02:16 MSK a check of the VS Code editor in the browser found two causes of failures: the extension host crashed for lack of memory at a 768 MB limit, and the workspace root was not writable by the editor's user. The limit was raised to 2 GB and permissions granted; after a restart the editor responds and the logs show no memory errors.
---

In the early hours of 28 December the VS Code editor in the browser was checked: HTTPS, login and the workbench work, but the extension host crashed for lack of memory at a 768 MB limit. The cause was three extensions (GitLens, Kilo Code and Continue) starting at the same time: Kilo Code took about 570 MB and Continue about 242 MB. A second finding: the workspace root was not writable by the editor's user.

## Memory

The editor's memory limit was raised from 768 MB to 2 GB, and the swap limit to 2,560 MB. A configuration backup was taken before the change. After the restart the editor answers 200, the logs show no out-of-memory errors, and the extension host is waiting for a window to connect.

## Permissions

The editor's user was granted write access to the workspace root; a snapshot of permissions was saved beforehand. Verified: writing from the editor and reading from DSH both work.

## What else

At startup DSH picked up 14 archived ioainet sessions; their path is hidden in the editor. The portal was updated to 1.48.7 and the 70-page check is green. The stack description still contains the line of the old attachment to the ioainet volume — a deferred step will remove it at the next safe update. The interface check of chat, tree and attachments is yet to be done once a window connects.
