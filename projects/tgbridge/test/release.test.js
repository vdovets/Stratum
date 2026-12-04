/**
 * @file test/release.test.js
 * @role Релизные инварианты: у версии из package.json есть секция в CHANGELOG.
 * @uses package.json, CHANGELOG.md
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const pkg = require('../package.json');

test('release: версия из package.json описана в CHANGELOG', () => {
  const changelog = fs.readFileSync(path.join(__dirname, '..', 'CHANGELOG.md'), 'utf8');
  const escaped = String(pkg.version).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  assert.match(changelog, new RegExp(`^## \\[${escaped}\\]`, 'm'),
    `в CHANGELOG нет секции [${pkg.version}] — релиз без описания`);
});

test('release: версия SemVer без префикса v', () => {
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
});
