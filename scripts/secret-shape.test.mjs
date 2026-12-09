// Тест «формы секрета»: скрипт обязан описывать секрет и не печатать значение.
//
// Это страховка от повторения инцидента 09.12: проверка формата файла секрета
// делалась через `head | sed`, маска не совпала, пароль попал в чат.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { writeFileSync, chmodSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'secret-shape.sh');
const SECRET = 'pwsupercalifragilistic';

function run(args) {
  return new Promise((resolve) => {
    execFile('bash', [SCRIPT, ...args], { timeout: 15000 }, (error, stdout, stderr) =>
      resolve({ code: error ? error.code || 1 : 0, stdout, stderr }));
  });
}

function tmpFile(content, mode = 0o600) {
  const dir = mkdtempSync(join(tmpdir(), 'shape-'));
  const file = join(dir, 'secret.env');
  writeFileSync(file, content);
  chmodSync(file, mode);
  return { file, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

test('env-файл: показывает ключи и длину, но не значение', async () => {
  const { file, cleanup } = tmpFile(`host=smtp.yandex.ru\npassword=${SECRET}\nfrom=a@b.c\n`);
  try {
    const { code, stdout } = await run([file]);
    assert.equal(code, 0);
    assert.match(stdout, /ключи: host password from/);
    assert.match(stdout, new RegExp(`password: длина ${SECRET.length}`));
    assert.ok(!stdout.includes(SECRET), 'значение пароля в вывод не попадает');
  } finally {
    cleanup();
  }
});

test('одна строка-значение: длина и шаблон, без значения', async () => {
  const token = 'plane_api_0123456789abcdef0123456789abcdef';
  const { file, cleanup } = tmpFile(token + '\n');
  try {
    const { code, stdout } = await run([file, '--pattern', '^plane_api_[a-f0-9]{32}$']);
    assert.equal(code, 0);
    assert.match(stdout, /по шаблону ok/);
    assert.ok(!stdout.includes(token), 'значение токена в вывод не попадает');
  } finally {
    cleanup();
  }
});

test('предупреждение о свободных правах и отсутствии файла', async () => {
  const { file, cleanup } = tmpFile(`password=${SECRET}\n`, 0o644);
  try {
    const loose = await run([file]);
    assert.match(loose.stderr, /права 644/);
    const missing = await run(['/nonexistent/secret']);
    assert.notEqual(missing.code, 0);
    assert.match(missing.stderr, /нет файла/);
  } finally {
    cleanup();
  }
});
