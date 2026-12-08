#!/usr/bin/env node
// План ротации токенов stratum-mcp. Запускается из rotate-tokens.sh внутри контейнера
// node:24-alpine (на хосте node нет), поэтому зависимостей и импортов здесь нет.
//
//   node plan.mjs                      — напечатать клиентов, у которых срок подошёл
//   node plan.mjs --mark <client>      — записать сегодняшнюю дату как дату ротации
//   node plan.mjs --show               — напечатать состояние одной строкой (для лога)
//   node plan.mjs --next               — напечатать самого просроченного клиента (для --now)
//
// Состояние — /opt/stacks/stratum-mcp/secrets/rotation.json (секретов внутри нет):
//   { "intervalDays": 90, "clients": ["perplexity","dsh"], "lastRotated": {"dsh": "2026-12-08"} }
// Клиент без даты считается созревшим: значит, ротации ещё не было.
import fs from 'node:fs';

function statePath() {
  return process.env.STATE || '/secrets/rotation.json';
}

function forcedClient() {
  return process.env.FORCE || '';
}

function today() {
  return process.env.TODAY || new Date().toISOString().slice(0, 10);
}

export function load() {
  const raw = fs.readFileSync(statePath(), 'utf8');
  const state = JSON.parse(raw);
  if (!state || typeof state !== 'object' || Array.isArray(state)) throw new Error('состояние: ожидается объект');
  const clients = Array.isArray(state.clients) ? state.clients.filter((c) => typeof c === 'string') : [];
  if (clients.length === 0) throw new Error('состояние: пустой список clients');
  const lastRotated = state.lastRotated && typeof state.lastRotated === 'object' ? state.lastRotated : {};
  const intervalDays = Number(state.intervalDays ?? 90);
  if (!Number.isFinite(intervalDays) || intervalDays < 1) throw new Error('состояние: intervalDays >= 1');
  return { clients, lastRotated, intervalDays };
}

export function save(state) {
  // Атомарно: пишем во временный файл и переименовываем. Иначе оборванная запись
  // оставляет битый rotation.json, и следующий запуск таймера упадёт на нём же.
  const target = statePath();
  const temp = `${target}.tmp-${process.pid}`;
  fs.writeFileSync(temp, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
  fs.renameSync(temp, target);
}

/** Клиенты, у которых с последней ротации прошло не меньше intervalDays. */
export function dueClients({ clients, lastRotated, intervalDays }, todayIso) {
  const now = new Date(`${todayIso}T00:00:00Z`);
  return clients.filter((client) => {
    const stamped = lastRotated[client];
    if (!stamped) return true;
    const date = new Date(`${stamped}T00:00:00Z`);
    if (Number.isNaN(date.getTime())) return true;
    return (now - date) / 86_400_000 >= intervalDays;
  });
}

export function main(argv) {
  if (argv[0] === '--mark') {
    const client = argv[1];
    if (!client) {
      console.error('plan: --mark без имени клиента');
      return 2;
    }
    const state = load();
    if (!state.clients.includes(client)) {
      console.error(`plan: клиента "${client}" нет в состоянии`);
      return 2;
    }
    save({ ...state, lastRotated: { ...state.lastRotated, [client]: today() } });
    console.log(`plan: ${client} отмечен как ротированный ${today()}`);
    return 0;
  }
  if (argv[0] === '--next') {
    const state = load();
    const due = dueClients(state, today());
    if (due.length === 0) return 0;
    // Самый просроченный: у кого дата ротации самая старая (клиенты без даты — первыми).
    due.sort((a, b) => String(state.lastRotated[a] ?? '').localeCompare(String(state.lastRotated[b] ?? '')));
    console.log(due[0]);
    return 0;
  }
  if (argv[0] === '--show') {
    const state = load();
    const last = Object.entries(state.lastRotated)
      .map(([client, date]) => `${client}=${date}`)
      .join(' ');
    console.log(`интервал ${state.intervalDays} дн., клиенты: ${state.clients.join(', ')}; последняя ротация: ${last || '—'}`);
    return 0;
  }
  const state = load();
  const forced = forcedClient();
  const due = forced ? state.clients.filter((client) => client === forced) : dueClients(state, today());
  if (forced && due.length === 0) {
    console.error(`plan: клиента "${forced}" нет в состоянии`);
    return 2;
  }
  process.stdout.write(due.join('\n'));
  if (due.length > 0) process.stdout.write('\n');
  return 0;
}

const isMain = process.argv[1] && import.meta.url === `file://${process.argv[1]}`;
if (isMain) process.exit(main(process.argv.slice(2)));
