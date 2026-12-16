/**
 * @file test/scripts-api.test.js
 * @role Выключатели скриптов в мосте: состояние, валидация id, запись состояния.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const api = require('../src/features/scripts-api');

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scripts-api-'));
  const workspace = path.join(dir, 'workspace');
  fs.mkdirSync(path.join(workspace, 'docs', 'scripts'), { recursive: true });
  fs.writeFileSync(path.join(workspace, 'docs', 'scripts', 'registry.json'), JSON.stringify({
    switches: [
      { id: 'timer:demo', kind: 'таймер', title: 'Демо', entry: 'scripts/demo.mjs' },
      { id: 'script:deploy-tgbridge', kind: 'админ-операция', title: 'Деплой', entry: 'scripts/deploy-tgbridge.sh' },
    ],
  }));
  return { dir, workspace };
}

test('getState: отдаёт разрешённые выключатели и состояние по умолчанию', () => {
  const f = fixture();
  try {
    const s = api.getState({ workspace: f.workspace });
    assert.equal(s.ok, true);
    assert.equal(s.switches.length, 2);
    assert.deepEqual(s.state, {});
  } finally { fs.rmSync(f.dir, { recursive: true, force: true }); }
});

test('toggle: сохраняет только известный id и boolean', () => {
  const f = fixture();
  try {
    const r = api.toggle({ id: 'timer:demo', enabled: false }, { workspace: f.workspace });
    assert.equal(r.ok, true);
    assert.equal(r.enabled, false);
    assert.equal(api.readState({ workspace: f.workspace })['timer:demo'], false);
    assert.equal(api.getState({ workspace: f.workspace }).state['timer:demo'], false);
    const on = api.toggle({ id: 'timer:demo', enabled: true }, { workspace: f.workspace });
    assert.equal(on.state['timer:demo'], true);
    assert.throws(() => api.toggle({ id: 'timer:unknown', enabled: false }, { workspace: f.workspace }), /неизвестный/);
    assert.throws(() => api.toggle({ id: 'timer:demo', enabled: 'no' }, { workspace: f.workspace }), /boolean/);
  } finally { fs.rmSync(f.dir, { recursive: true, force: true }); }
});

test('getState/toggle: повреждённое состояние и отсутствие реестра — ошибка, не пустой объект', () => {
  const f = fixture();
  try {
    fs.mkdirSync(path.join(f.workspace, 'var'), { recursive: true });
    fs.writeFileSync(path.join(f.workspace, 'var', 'script-switches.json'), '{"switches":');
    assert.throws(() => api.getState({ workspace: f.workspace }), /повреждено/);
    assert.throws(() => api.toggle({ id: 'timer:demo', enabled: false }, { workspace: f.workspace }), /повреждено/);
  } finally { fs.rmSync(f.dir, { recursive: true, force: true }); }
  const empty = fixture();
  try {
    fs.rmSync(path.join(empty.workspace, 'docs', 'scripts', 'registry.json'));
    assert.throws(() => api.getState({ workspace: empty.workspace }), /не читается реестр/);
  } finally { fs.rmSync(empty.dir, { recursive: true, force: true }); }
});

test('handle: POST без маркера — 403, GET неизвестного пути — 404', () => {
  const f = fixture();
  const mkRes = () => { const out = { code: 0, body: '' }; return { out, writeHead(c) { out.code = c }, end(t) { out.body = t } }; };
  try {
    const res = mkRes();
    assert.equal(api.handle({ method: 'POST', url: '/scripts/toggle', headers: {} }, res, { workspace: f.workspace }), true);
    assert.equal(res.out.code, 403);
    const notFound = mkRes();
    assert.equal(api.handle({ method: 'GET', url: '/scripts/nope', headers: {} }, notFound, { workspace: f.workspace }), true);
    assert.equal(notFound.out.code, 404);
  } finally { fs.rmSync(f.dir, { recursive: true, force: true }); }
});
