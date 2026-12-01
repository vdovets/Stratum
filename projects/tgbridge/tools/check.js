#!/usr/bin/env node
/**
 * @file tools/check.js
 * @role Статическая проверка проекта: синтаксис каждого модуля и обязательная шапка файла.
 * @exports —
 * @uses fs, child_process
 * @invariants Красный результат останавливает деплой (scripts/deploy-tgbridge.sh вызывает его неявно через node --check).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const problems = [];

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p, out);
    else if (entry.name.endsWith('.js')) out.push(p);
  }
  return out;
}

const files = [path.join(ROOT, 'bridge.js'), ...walk(path.join(ROOT, 'src'))].sort();

for (const file of files) {
  const rel = path.relative(ROOT, file);
  const check = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (check.status !== 0) problems.push(`${rel}: синтаксис — ${(check.stderr || '').trim().split('\n').pop()}`);

  const head = fs.readFileSync(file, 'utf8').split('\n').slice(0, 12).join('\n');
  if (!head.startsWith('/**')) problems.push(`${rel}: нет шапки /** … */ в начале файла`);
  for (const tag of ['@file', '@role']) {
    if (!head.includes(tag)) problems.push(`${rel}: в шапке нет ${tag}`);
  }
}

if (problems.length) {
  console.error('Проблемы:\n' + problems.map((p) => '  • ' + p).join('\n'));
  process.exit(1);
}
console.log(`ok: ${files.length} файлов, синтаксис и шапки на месте`);
