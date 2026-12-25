#!/usr/bin/env node
// Локальный патч HarcoChen 0.12.0: команда dsh.switchSession принимает sessionId
// и открывает сессию в боковом Chat-представлении (для companion-дерева).
// Без аргумента поведение прежнее — QuickPick выбора сессии.
// Режимы: --check | --apply | --rollback.
import { spawnSync } from "node:child_process";

const SSH_HOST = process.env.SSH_HOST || "82.23.177.216";
const SSH_PORT = process.env.SSH_PORT || "2222";
const SSH_USER = process.env.SSH_USER || "agent";
const SSH_KEY = process.env.SSH_KEY || "/run/secrets/ssh/id_ed25519_stratum";
const EXT_DIR = "/opt/stacks/code/data/extensions/harcochen.dsh-vsc-integration-0.12.0-universal";
const TARGET = `${EXT_DIR}/dist/extension.js`;
const BACKUP = "/opt/stacks/code/data/backups/harcochen-0.12.0-extension.js.orig";

const OLD = 'vscode.commands.registerCommand("dsh.switchSession", () => runCommand((0, localize_1.t)("Switch session"), () => chatView.commandTarget().chooseSession()))';
const NEW = 'vscode.commands.registerCommand("dsh.switchSession", (sessionId) => (typeof sessionId === "string" && sessionId ? runQuietCommand((0, localize_1.t)("Switch session"), async () => { chatView.reveal(); await chatView.switchSession(sessionId); }) : runCommand((0, localize_1.t)("Switch session"), () => chatView.commandTarget().chooseSession())))';

function sshRun(command, input) {
  const args = ["-o", "BatchMode=yes", "-o", "ConnectTimeout=10", "-o", "StrictHostKeyChecking=accept-new", "-p", SSH_PORT, "-i", SSH_KEY, `${SSH_USER}@${SSH_HOST}`, command];
  const r = spawnSync("ssh", args, { input, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, timeout: 60000 });
  if (r.error) throw new Error(`ssh: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`ssh exited ${r.status}: ${String(r.stderr || "").trim().split("\n").slice(-1)[0]}`);
  return r.stdout || "";
}

const count = (s, needle) => s.split(needle).length - 1;
function readTarget() { return sshRun(`sudo -n cat '${TARGET}'`); }
function status(text) {
  return {
    step: "harcochen-open-session",
    old: count(text, OLD),
    patched: count(text, NEW),
    backupExists: sshRun(`sudo -n test -f '${BACKUP}' && echo yes || echo no`).trim() === "yes",
  };
}

const mode = process.argv[2] || "--check";
if (mode === "--check") {
  console.log(JSON.stringify(status(readTarget())));
} else if (mode === "--apply") {
  const text = readTarget();
  if (count(text, NEW) === 0) {
    if (count(text, OLD) !== 1) throw new Error(`expected exactly 1 old switchSession registration, found ${count(text, OLD)}`);
    sshRun(`sudo -n mkdir -p '${EXT_DIR}/../../backups' && sudo -n cp -p '${TARGET}' '${BACKUP}'`);
    sshRun(`sudo -n tee '${TARGET}' >/dev/null`, text.replace(OLD, NEW));
  }
  const after = readTarget();
  console.log(JSON.stringify({ ...status(after), status: count(after, NEW) === 1 && count(after, OLD) === 0 ? "ok" : "bad" }));
} else if (mode === "--rollback") {
  sshRun(`sudo -n cp -p '${BACKUP}' '${TARGET}'`);
  console.log(JSON.stringify({ ...status(readTarget()), rolledBack: true }));
} else {
  console.error("usage: patch-harcochen-open-session.mjs [--check|--apply|--rollback]");
  process.exit(2);
}
