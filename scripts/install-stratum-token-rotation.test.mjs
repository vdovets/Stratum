import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Откат установщика: `--remove` обязан снять таймер и выйти, а не продолжить
// установкой. 2026-12-08 при добавлении push-URL случайно потерялся `exit 0`, и
// откат ставил таймер обратно — ревью поймало; здесь дешёвая страховка.
const SCRIPT = fileURLToPath(new URL('./install-stratum-token-rotation.sh', import.meta.url));

function fakeSsh() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'install-rotation-'));
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin);
  const log = path.join(dir, 'ssh.log');
  fs.writeFileSync(path.join(bin, 'ssh'),
    '#!/bin/sh\nfor a in "$@"; do printf "%s " "$a"; done >> "$SSH_LOG"\nprintf "\\n" >> "$SSH_LOG"\n',
    { mode: 0o755 });
  for (const name of ['key', 'known']) fs.writeFileSync(path.join(dir, name), '');
  return { dir, log };
}

function run(mode) {
  const box = fakeSsh();
  const res = spawnSync('bash', [SCRIPT, mode], {
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${path.join(box.dir, 'bin')}:${process.env.PATH}`,
      SSH_LOG: box.log,
      KEY: path.join(box.dir, 'key'),
      KNOWN: path.join(box.dir, 'known'),
    },
  });
  const calls = fs.existsSync(box.log) ? fs.readFileSync(box.log, 'utf8') : '';
  return { res, calls };
}

test('--remove снимает таймер, скрипт и секрет и выходит — без повторной установки', () => {
  const { res, calls } = run('--remove');
  assert.equal(res.status, 0, res.stderr);
  assert.match(calls, /systemctl disable --now stratum-token-rotation\.timer/, 'таймер выключается');
  assert.match(calls, /rm -f \/etc\/systemd\/system\/stratum-token-rotation\.service/, 'юниты удаляются');
  assert.match(calls, /kuma-rotation-push/, 'секрет монитора снимается');
  assert.doesNotMatch(calls, /install -d/, 'после отката ничего не ставится заново');
  assert.doesNotMatch(calls, /enable --now stratum-token-rotation\.timer/, 'таймер не включается обратно');
});
