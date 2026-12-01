/**
 * @file src/store.js
 * @role Состояние бота: чтение и запись /data/state.json.
 * @exports state, load, save
 * @uses config
 * @invariants state создаётся один раз и не переприсваивается; ошибка записи не роняет бота.
 */
const fs = require('fs');
const { STATE_FILE } = require('./config');


let state = load();

function load() { try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); } catch { return { offset: 0, threads: {} }; } }
function save() {
  try { fs.mkdirSync('/data', { recursive: true }); fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2)); }
  catch (e) { console.error('state save:', e.message); }
}

module.exports = { state, load, save };
