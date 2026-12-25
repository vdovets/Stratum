#!/usr/bin/env node
// Патч HarcoChen 0.12.0: после смены dsh.serverUrl/serverToken (token-sync)
// перезапускать подключение к Runtime, чтобы не оставаться с 401 до Reload Window.
// Режимы: --check | --apply | --rollback.
import { spawnSync } from "node:child_process";

const SSH_HOST = process.env.SSH_HOST || "82.23.177.216";
const SSH_PORT = process.env.SSH_PORT || "2222";
const SSH_USER = process.env.SSH_USER || "agent";
const SSH_KEY = process.env.SSH_KEY || "/run/secrets/ssh/id_ed25519_stratum";
const TARGET = "/opt/stacks/code/data/extensions/harcochen.dsh-vsc-integration-0.12.0-universal/dist/extension.js";
const BACKUP = "/opt/stacks/code/data/backups/harcochen-0.12.0-extension.js.before-token-refresh";
const ANCHOR = `        const autonomousDebuggingChanged = event.affectsConfiguration("dsh.autonomousDebugging");`;
const INSERT = `        const endpointChanged = event.affectsConfiguration("dsh.serverUrl") || event.affectsConfiguration("dsh.serverToken");
        if (endpointChanged) {
            const runtimeState = runtime.getStatus().state;
            if (runtimeState === "running" || runtimeState === "error") {
                output.appendLine("[dsh] endpoint/token changed; reconnecting to Runtime");
                void runtime.restart(workspaceRoot()).catch((error) => {
                    output.appendLine("[dsh] reconnect after token change failed: " + (error instanceof Error ? error.message : String(error)));
                });
            }
            return;
        }
`;

function sshRun(command, input) {
  const args = ["-o", "BatchMode=yes", "-o", "ConnectTimeout=10", "-o", "StrictHostKeyChecking=accept-new", "-p", SSH_PORT, "-i", SSH_KEY, `${SSH_USER}@${SSH_HOST}`, command];
  const r = spawnSync("ssh", args, { input, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, timeout: 60000 });
  if (r.error) throw new Error(`ssh: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`ssh exited ${r.status}: ${String(r.stderr || "").trim().split("\n").slice(-1)[0]}`);
  return r.stdout || "";
}
const count = (s, needle) => s.split(needle).length - 1;
const read = () => sshRun(`sudo -n cat '${TARGET}'`);
const write = (content) => sshRun(`sudo -n tee '${TARGET}' >/dev/null`, content);
const status = () => {
  const text = read();
  return {
    step: "harcochen-token-refresh",
    patched: count(text, "[dsh] endpoint/token changed; reconnecting to Runtime"),
    anchor: count(text, ANCHOR),
    backupExists: sshRun(`sudo -n test -f '${BACKUP}' && echo yes || echo no`).trim() === "yes",
  };
};

const mode = process.argv[2] || "--check";
if (mode === "--check") {
  console.log(JSON.stringify(status()));
} else if (mode === "--apply") {
  let text = read();
  if (count(text, "[dsh] endpoint/token changed; reconnecting to Runtime") === 0) {
    if (count(text, ANCHOR) !== 1) throw new Error(`anchor count ${count(text, ANCHOR)}`);
    sshRun(`sudo -n mkdir -p /opt/stacks/code/data/backups`);
    sshRun(`sudo -n cp -p '${TARGET}' '${BACKUP}'`);
    text = text.replace(ANCHOR, INSERT + ANCHOR);
    write(text);
  }
  const st = status();
  console.log(JSON.stringify({ ...st, status: st.patched === 1 && st.anchor === 1 ? "ok" : "bad" }));
} else if (mode === "--rollback") {
  sshRun(`sudo -n cp -p '${BACKUP}' '${TARGET}'`);
  console.log(JSON.stringify({ ...status(), rolledBack: true }));
} else {
  console.error("usage: patch-harcochen-token-refresh.mjs [--check|--apply|--rollback]");
  process.exit(2);
}
