#!/usr/bin/env node
// Патч HarcoChen 0.12.0: refreshDynamicPlugins не должен повторно вызывать
// runtime.start(), когда Runtime уже running — иначе health-check иногда падает
// на transient invalid JSON и в чате остаётся красный баннер.
// Режимы: --check | --apply | --rollback.
import { spawnSync } from "node:child_process";

const SSH_HOST = process.env.SSH_HOST || "82.23.177.216";
const SSH_PORT = process.env.SSH_PORT || "2222";
const SSH_USER = process.env.SSH_USER || "agent";
const SSH_KEY = process.env.SSH_KEY || "/run/secrets/ssh/id_ed25519_stratum";
const TARGET = "/opt/stacks/code/data/extensions/harcochen.dsh-vsc-integration-0.12.0-universal/dist/chatView.js";
const BACKUP = "/opt/stacks/code/data/backups/harcochen-0.12.0-chatView.js.before-dynamic-start";
const OLD = `        try {
            await this.runtime.start(this.workspaceRoot());
            const rows = await this.runtime.dynamicPluginInventory();`;
const NEW = `        try {
            if (this.runtime.getStatus().state !== "running")
                await this.runtime.start(this.workspaceRoot());
            const rows = await this.runtime.dynamicPluginInventory();`;
const MARKER = `if (this.runtime.getStatus().state !== "running")`;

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
    step: "harcochen-dynamic-start",
    patched: count(text, MARKER),
    old: count(text, OLD),
    backupExists: sshRun(`sudo -n test -f '${BACKUP}' && echo yes || echo no`).trim() === "yes",
  };
};

const mode = process.argv[2] || "--check";
if (mode === "--check") {
  console.log(JSON.stringify(status()));
} else if (mode === "--apply") {
  let text = read();
  if (count(text, MARKER) === 0) {
    if (count(text, OLD) !== 1) throw new Error(`old block count ${count(text, OLD)}`);
    sshRun(`sudo -n cp -p '${TARGET}' '${BACKUP}'`);
    text = text.replace(OLD, NEW);
    write(text);
  }
  const st = status();
  console.log(JSON.stringify({ ...st, status: st.patched === 1 && st.old === 0 ? "ok" : "bad" }));
} else if (mode === "--rollback") {
  sshRun(`sudo -n cp -p '${BACKUP}' '${TARGET}'`);
  console.log(JSON.stringify({ ...status(), rolledBack: true }));
} else {
  console.error("usage: patch-harcochen-dynamic-start.mjs [--check|--apply|--rollback]");
  process.exit(2);
}
