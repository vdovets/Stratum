#!/usr/bin/env node
// Локальный патч HarcoChen 0.12.0 под DSH 0.2.2-rc.5:
// session/attachment принимает { sessionId, attachment: ImageAttachmentRef },
// а не { sessionId, attachmentId }. Без патча картинки из DSH в VS Code
// показываются как «Retry image».
// Режимы: --check | --apply | --rollback.
import { spawnSync } from "node:child_process";

const SSH_HOST = process.env.SSH_HOST || "82.23.177.216";
const SSH_PORT = process.env.SSH_PORT || "2222";
const SSH_USER = process.env.SSH_USER || "agent";
const SSH_KEY = process.env.SSH_KEY || "/run/secrets/ssh/id_ed25519_stratum";
const EXT_DIR = "/opt/stacks/code/data/extensions/harcochen.dsh-vsc-integration-0.12.0-universal/dist";
const RUNTIME = `${EXT_DIR}/dshRuntime.js`;
const CHAT = `${EXT_DIR}/chatView.js`;
const BACKUPS_DIR = "/opt/stacks/code/data/backups";
const BACKUP_RUNTIME = `${BACKUPS_DIR}/harcochen-0.12.0-dshRuntime.js.before-image-attachment`;
const BACKUP_CHAT = `${BACKUPS_DIR}/harcochen-0.12.0-chatView.js.before-image-attachment`;

const OLD_RUNTIME = `    attachment(sessionId, attachmentId) {
        return this.apiClient.call("session/attachment", { request: { sessionId, attachmentId } });
    }`;
const NEW_RUNTIME = `    attachment(sessionId, attachment) {
        return this.apiClient.call("session/attachment", { request: { sessionId, attachment } });
    }`;
const OLD_CHAT_HEAD = `        const referencedByRoot = (0, chatState_1.projectChatMessages)(this.runtime.getSessionStore().get(rootSessionId), this.optimisticPrompts).some((message) => message.images?.some((image) => image.attachmentId === attachmentId) === true ||
            message.tool?.images?.some((image) => image.attachmentId === attachmentId) === true);
        const preview = this.subagents.previewFor(rootSessionId);
        const referencedByPreview = preview !== undefined &&
            preview.messages.some((message) => message.images?.some((image) => image.attachmentId === attachmentId) === true ||
                message.tool?.images?.some((image) => image.attachmentId === attachmentId) === true);
        const sessionId = referencedByRoot
            ? rootSessionId
            : referencedByPreview
                ? preview?.childSessionId
                : undefined;
        if (!sessionId)
            return;`;
const NEW_CHAT_HEAD = `        const findImage = (messages) => (messages ?? []).flatMap((message) => [
            ...(message.images ?? []),
            ...(message.tool?.images ?? []),
        ]).find((image) => image && image.attachmentId === attachmentId);
        const rootMessages = (0, chatState_1.projectChatMessages)(this.runtime.getSessionStore().get(rootSessionId), this.optimisticPrompts);
        const rootImage = findImage(rootMessages);
        const preview = this.subagents.previewFor(rootSessionId);
        const previewImage = preview !== undefined ? findImage(preview.messages) : undefined;
        const sessionId = rootImage !== undefined
            ? rootSessionId
            : previewImage !== undefined
                ? preview?.childSessionId
                : undefined;
        const image = rootImage ?? previewImage;
        const attachmentRef = image === undefined
            ? undefined
            : {
                attachmentId: image.attachmentId,
                mediaType: image.mediaType,
                bytes: image.bytes,
                ...(typeof image.width === "number" ? { width: image.width } : {}),
                ...(typeof image.height === "number" ? { height: image.height } : {}),
                ...(typeof image.name === "string" ? { name: image.name } : {}),
            };
        if (!sessionId || attachmentRef === undefined || typeof attachmentRef.mediaType !== "string" || typeof attachmentRef.bytes !== "number" || typeof attachmentRef.width !== "number" || typeof attachmentRef.height !== "number")
            return;`;
const OLD_CHAT_CALL = `            const result = await this.runtime.attachment(sessionId, attachmentId);`;
const NEW_CHAT_CALL = `            const result = await this.runtime.attachment(sessionId, attachmentRef);`;

function sshRun(command, input) {
  const args = ["-o", "BatchMode=yes", "-o", "ConnectTimeout=10", "-o", "StrictHostKeyChecking=accept-new", "-p", SSH_PORT, "-i", SSH_KEY, `${SSH_USER}@${SSH_HOST}`, command];
  const r = spawnSync("ssh", args, { input, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, timeout: 60000 });
  if (r.error) throw new Error(`ssh: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`ssh exited ${r.status}: ${String(r.stderr || "").trim().split("\n").slice(-1)[0]}`);
  return r.stdout || "";
}
const count = (s, needle) => s.split(needle).length - 1;
const read = (path) => sshRun(`sudo -n cat '${path}'`);
const write = (path, content) => sshRun(`sudo -n tee '${path}' >/dev/null`, content);
const status = () => {
  const runtime = read(RUNTIME);
  const chat = read(CHAT);
  return {
    step: "harcochen-image-attachment",
    runtimeNew: count(runtime, "request: { sessionId, attachment }"),
    runtimeOld: count(runtime, "request: { sessionId, attachmentId }"),
    chatNew: count(chat, "attachmentRef"),
    chatOldHead: count(chat, OLD_CHAT_HEAD),
    chatOldCall: count(chat, OLD_CHAT_CALL),
    backupRuntime: sshRun(`sudo -n test -f '${BACKUP_RUNTIME}' && echo yes || echo no`).trim() === "yes",
    backupChat: sshRun(`sudo -n test -f '${BACKUP_CHAT}' && echo yes || echo no`).trim() === "yes",
  };
};

const mode = process.argv[2] || "--check";
if (mode === "--check") {
  console.log(JSON.stringify(status()));
} else if (mode === "--apply") {
  sshRun(`sudo -n mkdir -p '${BACKUPS_DIR}'`);
  const runtime = read(RUNTIME);
  if (count(runtime, "request: { sessionId, attachment }") === 0) {
    if (count(runtime, OLD_RUNTIME) !== 1) throw new Error(`runtime: old attachment method count ${count(runtime, OLD_RUNTIME)}`);
    sshRun(`sudo -n cp -p '${RUNTIME}' '${BACKUP_RUNTIME}'`);
    write(RUNTIME, runtime.replace(OLD_RUNTIME, NEW_RUNTIME));
  }
  const chat = read(CHAT);
  if (count(chat, "attachmentRef") === 0) {
    if (count(chat, OLD_CHAT_HEAD) !== 1 || count(chat, OLD_CHAT_CALL) !== 1) throw new Error(`chat: unexpected old blocks head=${count(chat, OLD_CHAT_HEAD)} call=${count(chat, OLD_CHAT_CALL)}`);
    sshRun(`sudo -n cp -p '${CHAT}' '${BACKUP_CHAT}'`);
    write(CHAT, chat.replace(OLD_CHAT_HEAD, NEW_CHAT_HEAD).replace(OLD_CHAT_CALL, NEW_CHAT_CALL));
  }
  const st = status();
  console.log(JSON.stringify({ ...st, status: st.runtimeNew === 1 && st.runtimeOld === 0 && st.chatNew > 0 && st.chatOldHead === 0 && st.chatOldCall === 0 ? "ok" : "bad" }));
} else if (mode === "--rollback") {
  sshRun(`sudo -n cp -p '${BACKUP_RUNTIME}' '${RUNTIME}' && sudo -n cp -p '${BACKUP_CHAT}' '${CHAT}'`);
  console.log(JSON.stringify({ ...status(), rolledBack: true }));
} else {
  console.error("usage: patch-harcochen-image-attachment.mjs [--check|--apply|--rollback]");
  process.exit(2);
}
