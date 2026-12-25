#!/usr/bin/env node
// Устанавливает/проверяет/удаляет companion-расширение stratum.dsh-sessions в code-server.
// Сборка VSIX — infra/vscode-dsh-sessions/build-vsix.mjs; установка — code-server CLI
// внутри контейнера code по SSH. Токены не печатаются.
import { spawnSync } from "node:child_process";

const SSH_HOST = process.env.SSH_HOST || "82.23.177.216";
const SSH_PORT = process.env.SSH_PORT || "2222";
const SSH_USER = process.env.SSH_USER || "agent";
const SSH_KEY = process.env.SSH_KEY || "/run/secrets/ssh/id_ed25519_stratum";
const EXT_ID = "stratum.dsh-sessions";
const VIEW_PATH = "/workspace/test/dsh-sessions.vsix";
const VIEW_IN_CONTAINER = "/workspace/test/dsh-sessions.vsix";

function sshRun(command) {
  const args = ["-o", "BatchMode=yes", "-o", "ConnectTimeout=10", "-o", "StrictHostKeyChecking=accept-new", "-p", SSH_PORT, "-i", SSH_KEY, `${SSH_USER}@${SSH_HOST}`, command];
  const r = spawnSync("ssh", args, { encoding: "utf8", timeout: 120000 });
  if (r.error) throw new Error(`ssh: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`ssh exited ${r.status}: ${String(r.stderr || "").trim().split("\n").slice(-1)[0]}`);
  return r.stdout || "";
}
function codeRun(command) { return sshRun(`sudo -n docker exec code sh -c ${JSON.stringify(command)}`); }
function build() {
  const r = spawnSync(process.execPath, ["infra/vscode-dsh-sessions/build-vsix.mjs", "--out", VIEW_PATH], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(r.stderr || r.stdout || "build failed");
  return JSON.parse((r.stdout || "").trim().split("\n").pop() || "{}");
}
function installed() {
  return codeRun("code-server --list-extensions --show-versions 2>/dev/null").split("\n").some((line) => line.trim().toLowerCase().startsWith(`${EXT_ID}@`));
}

const mode = process.argv[2] || "--check";
if (mode === "--check") {
  console.log(JSON.stringify({ step: "install-vscode-dsh-sessions", extension: EXT_ID, installed: installed() }));
} else if (mode === "--apply") {
  build();
  const out = codeRun(`code-server --install-extension ${VIEW_IN_CONTAINER} 2>&1`);
  console.log(JSON.stringify({ step: "install-vscode-dsh-sessions", extension: EXT_ID, installed: installed(), output: out.trim().split("\n").slice(-2).join(" | ") }));
} else if (mode === "--rollback") {
  const out = codeRun(`code-server --uninstall-extension ${EXT_ID} 2>&1`);
  console.log(JSON.stringify({ step: "install-vscode-dsh-sessions", extension: EXT_ID, installed: installed(), output: out.trim().split("\n").slice(-2).join(" | ") }));
} else {
  console.error("usage: install-vscode-dsh-sessions.mjs [--check|--apply|--rollback]");
  process.exit(2);
}
