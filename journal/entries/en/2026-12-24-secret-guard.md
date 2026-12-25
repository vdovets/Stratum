---
title: The secret guard: why reissuing a token is not enough
date: 2026-12-24
time: 00:00
tags: security, infrastructure, process
summary: On 5 December an agent opened a profile in full and put five live Yandex OAuth tokens into the session log. Reissuing them did not close the leak — the old ones stayed alive until the app access was revoked. Now tool output is masked by token shape, the diff is checked before commit, and every catch is audited without the value.
---

"Be careful" is poor protection: once a secret reaches tool output, it reaches the session log too. That happened on 5 December with five tokens, and the case became a reason to put the mask in the tooling rather than in someone's head.

## What happened

A session was checking which client services existed, opened a configuration file in full, and the output carried five live OAuth tokens of five Yandex 360 MCP servers: Disk, Calendar, Mail, Telemost and Admin. A one-time web launch token also landed in one diagnostic line; it is random per process, and a restart made it dead. The cookie secret was untouched that time.

The rule already said a secret in chat is compromised. But the first reaction — "issue new ones" — turned out to be incomplete.

## Why reissuing is not enough

Per the Yandex ID OAuth documentation, a new token does not kill previously issued ones: they are different tokens of the same app, and the old ones keep working. The leak is closed by revoking the app's access on the "Data access" page — after that the five old tokens become invalid at once.

That is what happened on 5 December: the owner revoked access, five new tokens were issued, entered without echo and substituted into the profile by a script; the backup has 600 permissions, the temporary directory was removed. All five services answered with the new tokens: Disk, Mail (9 folders), Calendar, Admin (an organization) and Telemost.

## A mask on the way out

`@stratum/control` 0.4.0 added a host part: it subscribes to the post-tool event and replaces the result text before it reaches the model and the log. The patterns cover Yandex `y0__`, `sk-`, GitHub `gh[pousr]_`, Slack `xox[baprs]-`, private-key blocks, `token=…` and authorization headers.

A match becomes `<redacted:first 4 chars…:type>`, a line says "a secret was in the output, the value is hidden", and the audit gets a `secret-redacted` event with the tool, count and pattern types — never the value. First live run after a restart: a deliberately fake token came back masked and the audit event was recorded. Tests: 30 in the control plugin, 10 of them for the secret guard.

The second half is `check-secrets.sh`: it checks the staged diff against the same patterns before commit; the repository enables the hooks path, so pre-commit runs it automatically.

## Honest limits

The mask catches known shapes, not meaning. 10 December showed the limit: `JSON.parse` quoted its input in full, and a cookie got into the log past the patterns. The rule was extended: never parse secret files in memory, print only counts and masks.

Rolling the guard back is simple: remove the plugin or the handler and restart DSH. An empty audit is normal; a non-zero `secret-redacted` count means a secret was in the output and must be revoked.
