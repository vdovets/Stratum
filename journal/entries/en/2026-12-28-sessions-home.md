---
title: Sessions return to their workspaces
date: 2026-12-28
time: 12:00
tags: infrastructure, sessions, interface
summary: On 28 December the DSH session list was put in order: 87 sessions outside workspaces were cleared (84 root lines, 37.7 MB) with a backup and a rollback. The cause is fixed too: a new session is bound to its workspace, folders and the editor take ownership from the registry, and cleanup no longer deletes directories while DSH is running. After the repair: 1,216 sessions, 0 ghosts.
---

Sessions kept piling up in the DSH list under "Ungrouped": they were not attached to any workspace. There were several causes. Creating a session with a working directory did not bind it to a workspace. Cleanup deleted directories while DSH was running, so ghosts stayed in the list until a restart, and archive marks pointed at sessions that no longer existed. The folders plugin hid native rows of archived, empty and unbound sessions even though it did not show them itself. And the editor extension grouped sessions by directory rather than by the registry.

## Cleanup with a way back

The cleanup script (`dsh-sessions-ungrouped`, with status, archive, delete and rollback modes) ran on 27 December: 84 root lines were removed — 87 identifiers and 37.7 MB of directories together with cache records. 31 sessions left the list immediately, and 56 more that were still alive in the host's memory were additionally archived and will vanish from the list after a restart. The protection leaves alone the current session, running sessions, subagent lines, sessions in folders, workspace-bound ones and those updated in the last 24 hours. A backup was taken before cleanup, and rollback is one command.

Late on 28 December, after the owner's confirmation, 4 more sessions were removed — 1.6 MB. All four were still active in memory, so they went to the archive and will disappear from the list after a restart. One visible row remains in "Ungrouped" — the current, protected session.

## The cause is fixed

PR #1350 fixed session creation: workspace creation and lookup scenarios now work through its identifier, not only through a directory. The folders plugin 0.1.3 determines a session's owner from the registry, hides only rows that are actually shown, and allows moving to a folder only a session from the registry. The editor extension 0.1.12 groups by the registry and shows "Ungrouped". The cleanup script gained two safeguards: `--allow-running` for deleting while DSH is alive and `--allow-recent` for a freshness threshold below 24 hours.

The data repair ran with DSH stopped: a backup, two sessions attached to the main workspace, three extra folder assignments removed, and dead archive marks deleted — 219 instead of 288. After DSH started, the prompt in the new session arrived on the sixth attempt. Tests: 12/12, 18/18, 10/10 and 61/61.

## What was checked

The live check after the repair: 1,216 sessions in the list (250 regular, 5 empty), 0 ghosts that appear in the live list but are missing on disk, 225 sessions in the main workspace, 37 folder assignments, 0 dead archive marks. The folders plugin state answers 200, version 0.1.3. The "Handoff" button behaviour is unchanged. Rollback of the repair and of the plugin is documented.
