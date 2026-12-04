#!/usr/bin/env node
/**
 * @file scripts/deploy-log-entry.js
 * @role Дописать запись о деплое tgbridge в docs/tgbridge-deploy-log.md по фактам, которые знает deploy-скрипт.
 * @exports —
 * @uses fs
 * @invariants Файл читается целиком; запись вставляется перед первой записью журнала, вступление не трогается.
 */
'use strict';
const fs = require('fs');

const [file, dir, ts, version, commit, branch, backup, prev, health] = process.argv.slice(2);
if (!file || !dir || !version) {
  console.error('usage: deploy-log-entry.js <file> <dir> <ts> <version> <commit> <branch> <backup> <prev> <health>');
  process.exit(2);
}

const note = [];
if (backup) note.push(`- Приложение: \`${backup}\` (версия до деплоя: \`${prev || 'неизвестно'}\`).`);
if (health) note.push(`- Проверки: \`/health\` → \`${health}\`.`);

const entry = [
  `## ${dir} — ${version} (deploy script)`,
  '',
  `- Автозапись: \`scripts/deploy-tgbridge.sh\`, ${ts}.`,
  `- Коммит: \`${commit || '?'}\` (ветка \`${branch || '?'}\`).`,
  ...note,
  '',
  '',
].join('\n');

const text = fs.readFileSync(file, 'utf8');
const marker = text.indexOf('\n## ');
if (marker < 0) {
  console.error('в журнале не найдено ни одной записи');
  process.exit(3);
}
fs.writeFileSync(file, text.slice(0, marker + 1) + entry + text.slice(marker + 1));
