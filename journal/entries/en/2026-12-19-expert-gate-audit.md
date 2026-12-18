---
title: A wish is a hypothesis — expert gate and an audit of 43 containers
date: 2026-12-19
time: 00:00
tags: infrastructure, security, process
summary: On 18.12 rule R-28 came in — any wish goes through an expert gate of facts, the Internet, a second opinion and one decision. The gate's first job was an audit of 23 groups and 43 containers, closing part of the findings the same day.
---

Any wish of the owner is a hypothesis now, not a ready decision. The formula of
rule R-28: "No wish is accepted until there is an expert opinion: agent +
Internet + second opinion → one decision on why the wish is not so great and
what may be". The formula is general — the scale depends on the tier. On 18.12
the rule was accepted and, after the merge, went into the global rules.

## Three tiers and one classifier

The mechanical classifier `scripts/idea-gate.mjs` sets the tier. **T1** — small
and reversible: a short conclusion with no Internet and no second opinion.
**T2** — an ordinary wish: facts, risks, alternatives, rollback, the Internet
when an external fact is involved. **T3** — production, network, DNS, secrets,
data, updates, backups, rules and architecture: the full package plus a second
opinion and ADR-lite. The agent cannot lower the tier.

A second opinion is one narrow sanitized question via Perplexity (up to 600
words); the answer comes as data marked `verified:false` until checked. By
default one second opinion per session; T3 takes from the reserve. The decision
— accept, accept with conditions, postpone or reject — must include "why the
wish is not so great", risks, alternatives, rollback and cost; the record lives
in `docs/decisions/`. The owner may say "do it anyway" — then the risks, the rollback
plan and the review condition are recorded in writing.

## An audit of 43 containers: facts with no AI bill

The first big use was an audit of all stacks: the 18.12 snapshot has 23 groups
and 43 running containers. The inventory is gathered by the
`stack-audit-inventory.mjs` script (read-only over SSH, 0 AI tokens); clusters
are C1 network/DNS/proxy, C2 access/secrets/privileges, C3 data/backups/DB, C4
updates/observability, C5 LLM/agent/MCP. Five decisions got five second opinions
(four for clusters C2–C5 and one for the rule itself; C1 went without a separate
second opinion), all marked `verified:false`.

## What was found and fixed the same day

- **C1, network.** After the night 502 on the public agent site (recreating the
  container changed its IP while the proxy held the old address), the proxy
  moved to `resolve` and a shared zone with Docker's resolver. A live test on
  18.12 changed the container address to another one — the site stayed reachable
  (401 from the access list), then the address was returned; status
  `ipChanged:true, reverted:true`.
- **C2, access.** 4 containers have access to the Docker socket, privileged and
  `cap_add` — 0, 40/43 run as root/default, 3 non-root, literal secrets — 0. The
  public admin UIs of Portainer and the code editor are switched off in the
  proxy: 000 from outside, access via SSH tunnel or VPN; the main sites work.
- **C3, data.** Plane had no regular logical dump. Timers `plane-db-dump`
  (03:00) and `plane-minio-mirror` (03:05) are installed; a manual run gave a
  16.5 MB dump with `pg_restore -l` OK and a MinIO mirror of 4 objects /
  483,596 B with sha256. A restore test into scratch databases passed: restic
  3/3, `counter.db` OK, Plane 110 tables, BTC 5 tables, MinIO 4/4. Left open:
  off-host and append-only keys.
- **C5, agent.** The test bot got a 1g memory limit (it had none).
  Least-privilege tokens, key-injecting proxy, egress and workspace separation
  moved to separate windows.
- **C4, observability.** External heartbeat is postponed with a trigger,
  digest-pin — to a separate window; healthchecks — 13/43, CPU limits — 6/43,
  pids — 7/43; autoheal only watches the `autoheal` label, which does not exist
  yet.

## What remains

Postponed items are not lost: each has a status in the ADR and a line in the
debts queue, with a trigger where one is fixed; the audit repeats on diff or
quarterly. The rule and the rules sync are covered by `idea-gate` and
`agents-global-sync` tests.
