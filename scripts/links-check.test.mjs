import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkFile, localTargets } from './links-check.mjs';

test('localTargets: внешние, якоря, абсолютные и html не проверяются', () => {
  const text = [
    '[внешняя](https://example.com/x)',
    '[якорь](#раздел)',
    '[сайт](/posts/a.html)',
    '[портал](map.html)',
    '[многоточие](inbox/…)',
    '[живая](docs/a.md)',
    '[с якорем](docs/b.md#часть)',
    '`[в коде](нет.md)`',
    '```',
    '[в блоке](тоже-нет.md)',
    '```',
  ].join('\n');
  assert.deepEqual(localTargets(text), ['docs/a.md', 'docs/b.md']);
});

test('checkFile: мёртвая ссылка найдена, живая — нет, %20 разворачивается', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'links-'));
  fs.mkdirSync(path.join(dir, 'sub'));
  fs.writeFileSync(path.join(dir, 'sub', 'target file.md'), '# ok');
  const page = path.join(dir, 'page.md');
  fs.writeFileSync(page, '[живая](sub/target%20file.md)\n[мёртвая](sub/missing.md)\n');
  const dead = checkFile(page, dir);
  assert.equal(dead.length, 1);
  assert.equal(dead[0].target, 'sub/missing.md');
});
