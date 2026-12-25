#!/usr/bin/env node
// Включает встроенный правый sidebar-browser в Web-профиле DSH.
// Режимы: --check (только проверка), --apply (правка с бэкапом), --rollback.
import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync } from "node:fs";

const PROFILE = "/root/.dsh/profiles/web/cordis.patch.yml";
const BACKUP_DIR = "/workspace/inbox/backups/20261222T065419Z-vscode-link";
const BACKUP = `${BACKUP_DIR}/cordis.patch.yml.before-ui-sidebar-browser`;
const BLOCK = "\n# Включён встроенный правый sidebar Browser (страница VS Code внутри DSH).\n- id: ui-sidebar-browser\n  disabled: false\n";

const ENTRY = /^- id: ui-sidebar-browser\s*$/m;

function apply() {
  const source = readFileSync(PROFILE, "utf8");
  if (!existsSync(BACKUP_DIR)) mkdirSync(BACKUP_DIR, { recursive: true, mode: 0o700 });
  if (!existsSync(BACKUP)) copyFileSync(PROFILE, BACKUP);
  if (ENTRY.test(source)) {
    const updated = source.replace(/(- id: ui-sidebar-browser\s*\n\s+disabled:\s*)true\b/m, "$1false");
    if (updated === source && !/- id: ui-sidebar-browser\s*\n\s+disabled:\s*false\b/m.test(source)) {
      throw new Error("entry exists but disabled value is not recognised");
    }
    if (updated !== source) writeFileSync(PROFILE, updated, { mode: 0o600 });
    return { changed: updated !== source, entry: "existing" };
  }
  if ((source.match(/ui-sidebar-browser/g) ?? []).length > 0) {
    throw new Error("ui-sidebar-browser mentioned, but entry format not recognised");
  }
  const updated = source.endsWith("\n") ? source : `${source}\n`;
  writeFileSync(PROFILE, updated + BLOCK, { mode: 0o600 });
  return { changed: true, entry: "appended" };
}

function status() {
  const source = readFileSync(PROFILE, "utf8");
  const match = source.match(/- id: ui-sidebar-browser\s*\n\s+disabled:\s*(true|false)/);
  return { enabled: match?.[1] === "false", present: !!match, backup: existsSync(BACKUP), profile: PROFILE };
}

const mode = process.argv[2] ?? "--check";
if (mode === "--apply") {
  const result = apply();
  console.log(JSON.stringify({ step: "ui-sidebar-browser", ...result, ...status() }));
} else if (mode === "--check") {
  console.log(JSON.stringify({ step: "ui-sidebar-browser", ...status() }));
} else if (mode === "--rollback") {
  if (!existsSync(BACKUP)) throw new Error("backup not found");
  copyFileSync(BACKUP, PROFILE);
  console.log(JSON.stringify({ step: "ui-sidebar-browser", rolledBack: true, ...status() }));
} else {
  console.error("usage: enable-ui-sidebar-browser.mjs [--check|--apply|--rollback]");
  process.exit(2);
}
