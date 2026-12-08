import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Отметка в Kuma из rotate-tokens.sh: монитор «Ротация токенов stratum» должен
// получать пинг на каждом реальном запуске (up) и при провале (down), а dry-run
// — нет, иначе ручная проверка выглядела бы как работа таймера. Здесь скрипт
// гоняется целиком, но без хоста: docker и curl подменены заглушками в PATH.
const SCRIPT = fileURLToPath(new URL('../rotate/rotate-tokens.sh', import.meta.url));

function sandbox({ rotation, pushUrl = 'https://kuma.test/api/push/t0ken', due = '', rotateFails = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stratum-rotate-'));
  const secrets = path.join(dir, 'secrets');
  const data = path.join(dir, 'data');
  const bin = path.join(dir, 'bin');
  for (const sub of [secrets, data, bin]) fs.mkdirSync(sub);
  fs.writeFileSync(path.join(secrets, 'tokens.json'), '{}\n');
  if (rotation) fs.writeFileSync(path.join(secrets, 'rotation.json'), JSON.stringify(rotation));

  const curlLog = path.join(dir, 'curl.log');
  // Заглушка curl: запоминает, что у неё просили, и ничего не отправляет.
  fs.writeFileSync(path.join(bin, 'curl'),
    '#!/bin/sh\nfor a in "$@"; do last="$a"; done\nprintf "%s\\n" "$last" >> "$CURL_LOG"\n',
    { mode: 0o755 });
  // Заглушка docker: plan.mjs отвечает списком созревших (по умолчанию пусто),
  // tokens.mjs rotate — успех или провал, остальное — ошибка.
  fs.writeFileSync(path.join(bin, 'docker'),
    '#!/bin/sh\n' +
    'case "$*" in\n' +
    '  *plan.mjs*--mark*) exit 0 ;;\n' +
    '  *plan.mjs*) [ -n "$DUE" ] && printf "%s\\n" "$DUE"; exit 0 ;;\n' +
    '  *tokens.mjs*rotate*) exit "$ROTATE_RC" ;;\n' +
    'esac\n' +
    'exit 1\n', { mode: 0o755 });

  const pushFile = path.join(dir, 'push');
  if (pushUrl) fs.writeFileSync(pushFile, `${pushUrl}\n`);

  const env = {
    PATH: `${bin}:${process.env.PATH}`,
    SECRETS: secrets,
    DATA: data,
    APP: path.join(dir, 'app'),
    KUMA_PUSH_FILE: pushFile,
    CURL_LOG: curlLog,
    DUE: due,
    ROTATE_RC: rotateFails ? '1' : '0',
  };
  const run = (...args) => spawnSync('sh', [SCRIPT, ...args], { env, encoding: 'utf8' });
  const pushes = () => (fs.existsSync(curlLog) ? fs.readFileSync(curlLog, 'utf8').trim().split('\n') : []);
  return { run, pushes, log: () => fs.readFileSync(path.join(data, 'rotation.log'), 'utf8') };
}

const state = { intervalDays: 90, clients: ['dsh'], lastRotated: { dsh: '2026-12-08' } };

test('успешный запуск: пинг up, даже если ротировать нечего', () => {
  const box = sandbox({ rotation: state });
  const res = box.run();
  assert.equal(res.status, 0, res.stderr);
  assert.deepEqual(box.pushes(), ['https://kuma.test/api/push/t0ken?status=up&msg=rotated-0']);
});

test('провал: пинг down с кодом возврата', () => {
  const box = sandbox({ rotation: null });
  const res = box.run();
  assert.equal(res.status, 1, 'без rotation.json скрипт падает');
  assert.deepEqual(box.pushes(), ['https://kuma.test/api/push/t0ken?status=down&msg=failed-rc-1']);
});

test('dry-run не пингует: монитор отражает работу таймера, а не ручную проверку', () => {
  const box = sandbox({ rotation: state });
  const res = box.run('--dry-run');
  assert.equal(res.status, 0, res.stderr);
  assert.deepEqual(box.pushes(), []);
});

test('без push-URL скрипт работает молча: уведомления — дополнение, не зависимость', () => {
  const box = sandbox({ rotation: state, pushUrl: '' });
  const res = box.run();
  assert.equal(res.status, 0, res.stderr);
  assert.deepEqual(box.pushes(), []);
});

test('провал самой ротации: down, в журнале — «ротация не выполнена»', () => {
  const box = sandbox({ rotation: state, due: 'dsh', rotateFails: true });
  const res = box.run();
  assert.equal(res.status, 1, 'провал ротации — код 1');
  assert.deepEqual(box.pushes(), ['https://kuma.test/api/push/t0ken?status=down&msg=failed-rc-1']);
  assert.match(box.log(), /клиент dsh: ротация не выполнена/);
});

test('успешная ротация одного клиента: up с числом ротаций', () => {
  const box = sandbox({ rotation: state, due: 'dsh' });
  const res = box.run();
  assert.equal(res.status, 0, res.stderr);
  assert.deepEqual(box.pushes(), ['https://kuma.test/api/push/t0ken?status=up&msg=rotated-1']);
});
