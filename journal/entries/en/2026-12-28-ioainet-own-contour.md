---
title: ioainet moves to its own contour
date: 2026-12-28
time: 00:00
tags: infrastructure, files, interface
summary: On 27 December the ioainet workspace was detached from stratum: everything ioainet-related is moving to ioainet.io. Sessions and files were not deleted — 14 sessions are preserved and archived, and DSH attachments are now ordinary files: 72 uploaded files and 1,010 media objects.
---

On 27 December Stratum's workspaces were separated from ioainet. By the owner's decision everything ioainet-related is moving to ioainet.io; stratum keeps only the main working contour and the crypto project, which is on pause. Nothing was lost in the end: 14 ioainet sessions are preserved and archived, and chat attachments can now be opened as ordinary files.

## Detached without stopping

The detach was done by a script and required no restart: the mount point was removed on the live container, the workspace registration was deleted, and the services that supported the network folder were stopped and disabled. Configuration copies and state snapshots were saved beforehand. The directory that used to be shared is empty and unmounted.

A parallel cleanup deleted eleven ioainet sessions. They were restored from a backup, and together with three remaining ones there are 14. All of them are tied to the archive entry "ioainet_io (archive · ioainet.io)"; VS Code hides this path so it does not get in the way. The live DSH will see the binding after a restart — before that the sessions are already in the list but still counted separately. That is an honest property of the live state, not a loss.

A binding line to the old volume remains in the stack description — it will come back empty on the next safe restart. ioainet's data and keys on stratum were not deleted; the move to ioainet.io is a separate task.

## Attachments became files

Chat files used to live inside DSH, invisible to the editor and the file manager. Now a service mirrors them every 30 seconds: 72 uploaded files with their original names and 1,010 media objects, with the extension detected by content — png, jpg, webp, pdf, zip, txt, json and others. README.md and index.json sit next to them.

These are copies, not links: the original DSH storage is not changed. Permissions are 644 for files and 755 for directories; the mirror is not tracked by git. The script can install the mirror, check it and roll it back.

VS Code gained a "DSH Attachments (files)" item in the Companion: it opens the mirror's README and reveals the folder in the explorer.

## Companion and extensions

Companion 0.1.10 learned to toggle plugin bundles straight from the "DSH Plugins" tree — a power button. Read-only and failing bundles are not toggled, and the tree refreshes after a change. A contract check with a nonexistent name showed the arguments reach the server (the answer is "unknown bundle"); no real toggle was performed.

In 0.1.11 the tree got tidy: the active mode shows active normal sessions, the archive mode shows all archived ones, including entries outside the registry; blank and subagent sessions are hidden. A separate branch for subagents is enabled by an option, off by default.

Three pinned extensions were installed in the editor: GitLens, Kilo Code and Continue. No keys or providers were configured, no secrets stored; 17 user extensions in total.

## Verification

Extension syntax, installation check and the extension list are green; the mirror is readable from the editor. The interface after a window reload is up to the owner: that is a separate action. At the time of the check, the live list held 1,206 sessions: 243 normal, 5 blank and 958 subagent; 29 normal active and 200 archived.
