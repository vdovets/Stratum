/**
 * @file src/store.js
 * @role Состояние бота: чтение и запись /data/state.json (bindings, offset, напоминания).
 * @exports state, load, save
 * @uses config
 * @invariants state создаётся один раз и не переприсваивается; ошибка записи не роняет бота;
 *             state.threads — только проекция bindings для отката.
 */
const fs = require('fs');
const path = require('path');
const { STATE_FILE } = require('./config');


let state = load();

function load() {
  try {
    const data = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('state: не объект');
    if (!data.threads || typeof data.threads !== 'object') data.threads = {};
    if (!data.bindings || typeof data.bindings !== 'object') data.bindings = {};
    return data;
  } catch { return { offset: 0, threads: {}, bindings: {} }; }
}
function save() {
  try { fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true }); fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2)); }
  catch (e) { console.error('state save:', e.message); }
}

module.exports = { state, load, save };
