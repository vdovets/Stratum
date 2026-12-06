import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const read = (rel) => JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));

test('плагин: plugin.json и mcp.json валидны и указывают на тот же URL', () => {
  const plugin = read('plugin/plugin.json');
  const mcp = read('plugin/mcp.json');
  assert.ok(plugin.name && plugin.description);
  assert.ok(plugin.description.length <= 1024, 'описание до 1024 символов');
  const server = mcp.mcpServers.stratum;
  assert.equal(server.type, 'streamable-http');
  assert.match(server.url, /^https:\/\/mcp\.offlinenet\.io\/mcp$/);
});

test('плагин: навык с frontmatter name/description и без секретов', () => {
  const skill = fs.readFileSync(path.join(root, 'plugin/skills/stratum-journal/SKILL.md'), 'utf8');
  assert.match(skill, /^---\nname: stratum-journal\n/);
  assert.match(skill, /description: /);
  assert.ok(!/Bearer\s+[A-Za-z0-9_-]{20,}/.test(skill), 'в навыке нет токена');
});
