import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { dueClients, load, save, main } from '../rotate/plan.mjs';

function stateFile(contents) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stratum-plan-'));
  const file = path.join(dir, 'rotation.json');
  fs.writeFileSync(file, JSON.stringify(contents), 'utf8');
  return file;
}

test('dueClients: клиент без даты созревает, внутри интервала — нет', () => {
  const state = {
    clients: ['perplexity', 'dsh'],
    lastRotated: { dsh: '2026-09-10' },
    intervalDays: 90,
  };
  assert.deepEqual(dueClients(state, '2026-12-08'), ['perplexity'], 'без даты — ротировать');
  assert.deepEqual(dueClients({ ...state, clients: ['dsh'] }, '2026-09-11'), [], 'на следующий день после ротации — рано');
  assert.deepEqual(dueClients({ ...state, clients: ['dsh'], lastRotated: { dsh: '2026-09-09' } }, '2026-12-08'), ['dsh'], 'ровно 90 дней — пора');
});

test('dueClients: битая дата считается созревшей, а не «пропускается навсегда»', () => {
  const state = { clients: ['dsh'], lastRotated: { dsh: 'мусор' }, intervalDays: 90 };
  assert.deepEqual(dueClients(state, '2026-12-08'), ['dsh']);
});

test('load: мусор в состоянии — ошибка, а не тихий пустой список', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stratum-plan-bad-'));
  const file = path.join(dir, 'rotation.json');
  const withState = (contents) => {
    fs.writeFileSync(file, contents, 'utf8');
    const previous = process.env.STATE;
    process.env.STATE = file;
    try {
      return load();
    } finally {
      if (previous === undefined) delete process.env.STATE;
      else process.env.STATE = previous;
    }
  };
  assert.throws(() => withState('[]'), /объект/);
  assert.throws(() => withState('{"clients":[],"intervalDays":90}'), /пустой список/);
  assert.throws(() => withState('{"clients":["dsh"],"intervalDays":0}'), /intervalDays/);
  assert.deepEqual(
    withState('{"clients":["dsh"],"intervalDays":30}').clients,
    ['dsh'],
    'нормальное состояние проходит',
  );
});

test('main: --mark ставит дату и переживает повторное чтение', () => {
  const file = stateFile({ clients: ['dsh'], lastRotated: {}, intervalDays: 90 });
  const previous = process.env.STATE;
  process.env.STATE = file;
  try {
    process.env.TODAY = '2026-12-08';
    assert.equal(main(['--mark', 'dsh']), 0);
    const state = load();
    assert.equal(state.lastRotated.dsh, '2026-12-08');
    assert.equal(main(['--mark', 'нет-такого']), 2, 'неизвестный клиент — отказ');
    assert.equal(main(['--mark']), 2, 'без имени — отказ');
  } finally {
    delete process.env.TODAY;
    if (previous === undefined) delete process.env.STATE;
    else process.env.STATE = previous;
  }
});

test('main: FORCE ротирует конкретного клиента, даже если срок не подошёл', () => {
  const file = stateFile({ clients: ['dsh', 'perplexity'], lastRotated: { dsh: '2026-12-01' }, intervalDays: 90 });
  const previous = { STATE: process.env.STATE, FORCE: process.env.FORCE, TODAY: process.env.TODAY };
  process.env.STATE = file;
  process.env.TODAY = '2026-12-08';
  try {
    process.env.FORCE = 'dsh';
    assert.equal(main([]), 0);
    process.env.FORCE = 'нет-такого';
    assert.equal(main([]), 2);
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('save: пишет читаемый JSON с завершающим переводом строки', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stratum-save-'));
  const file = path.join(dir, 'rotation.json');
  const previous = process.env.STATE;
  process.env.STATE = file;
  try {
    save({ clients: ['dsh'], lastRotated: {}, intervalDays: 30 });
    const raw = fs.readFileSync(file, 'utf8');
    assert.ok(raw.endsWith('\n'));
    assert.equal(JSON.parse(raw).intervalDays, 30);
  } finally {
    if (previous === undefined) delete process.env.STATE;
    else process.env.STATE = previous;
  }
});

test('main: --next отдаёт самого просроченного клиента', () => {
  const file = stateFile({
    clients: ['dsh', 'perplexity'],
    lastRotated: { dsh: '2026-11-01', perplexity: '2026-05-01' },
    intervalDays: 30,
  });
  const previous = { STATE: process.env.STATE, TODAY: process.env.TODAY, FORCE: process.env.FORCE };
  process.env.STATE = file;
  process.env.TODAY = '2026-12-08';
  delete process.env.FORCE;
  const chunks = [];
  const write = process.stdout.write.bind(process.stdout);
  process.stdout.write = (chunk) => {
    chunks.push(String(chunk));
    return true;
  };
  try {
    assert.equal(main(['--next']), 0);
  } finally {
    process.stdout.write = write;
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
  assert.equal(chunks.join('').trim(), 'perplexity', 'самая старая дата — первой');
});

test('save: запись атомарная — нет временного файла рядом после записи', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stratum-save-atomic-'));
  const file = path.join(dir, 'rotation.json');
  const previous = process.env.STATE;
  process.env.STATE = file;
  try {
    save({ clients: ['dsh'], lastRotated: {}, intervalDays: 30 });
    const leftovers = fs.readdirSync(dir).filter((name) => name.includes('.tmp-'));
    assert.deepEqual(leftovers, [], 'временных файлов остаться не должно');
  } finally {
    if (previous === undefined) delete process.env.STATE;
    else process.env.STATE = previous;
  }
});
