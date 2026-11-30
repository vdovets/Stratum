import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from './config.mjs';

const SIGNALS_FILE = 'signals.json';
const SUMMARY_FILE = 'summary.json';
const SNAPSHOTS_FILE = 'snapshots.json';

async function ensureDir(dir) {
  await fs.mkdir(dir, { recursive: true });
}

async function readJson(file, fallback) {
  try {
    const text = await fs.readFile(file, 'utf8');
    return JSON.parse(text);
  } catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw error;
  }
}

async function writeJson(file, value) {
  await ensureDir(path.dirname(file));
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  await fs.rename(tmp, file);
}

export function signalId(signal) {
  const basis = `${signal.source?.name ?? ''}|${signal.url ?? ''}|${signal.text ?? ''}`;
  return crypto.createHash('sha256').update(basis).digest('hex').slice(0, 16);
}

export class Store {
  constructor(dir = config.dataDir) {
    this.dir = dir;
    this.signals = [];
    this.snapshots = [];
    this.summary = null;
    this.ready = this.#load();
  }

  async #load() {
    await ensureDir(this.dir);
    this.signals = await readJson(path.join(this.dir, SIGNALS_FILE), []);
    this.snapshots = await readJson(path.join(this.dir, SNAPSHOTS_FILE), []);
    this.summary = await readJson(path.join(this.dir, SUMMARY_FILE), null);
  }

  async listSignals({ limit = 60 } = {}) {
    await this.ready;
    return this.signals.slice(0, limit);
  }

  async addSignals(items) {
    await this.ready;
    const known = new Set(this.signals.map((item) => item.id));
    const fresh = [];
    for (const item of items) {
      const candidate = { ...item, id: item.id || signalId(item) };
      if (known.has(candidate.id)) continue;
      known.add(candidate.id);
      fresh.push(candidate);
    }
    if (fresh.length === 0) return { added: [], total: this.signals.length };
    this.signals = [...fresh, ...this.signals]
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .slice(0, 500);
    await writeJson(path.join(this.dir, SIGNALS_FILE), this.signals);
    return { added: fresh, total: this.signals.length };
  }

  async removeSignal(id) {
    await this.ready;
    const before = this.signals.length;
    this.signals = this.signals.filter((item) => item.id !== id);
    if (this.signals.length !== before) {
      await writeJson(path.join(this.dir, SIGNALS_FILE), this.signals);
    }
    return before - this.signals.length;
  }

  async loadSummary() {
    await this.ready;
    return this.summary;
  }

  async saveSummary(summary) {
    await this.ready;
    this.summary = summary;
    await writeJson(path.join(this.dir, SUMMARY_FILE), summary);
  }

  async recordSnapshot(point) {
    await this.ready;
    const last = this.snapshots.at(-1);
    if (last && Math.abs(Date.parse(point.ts) - Date.parse(last.ts)) < 9 * 60_000) return;
    this.snapshots.push(point);
    this.snapshots = this.snapshots.slice(-2880);
    await writeJson(path.join(this.dir, SNAPSHOTS_FILE), this.snapshots);
  }

  async history(limit = 288) {
    await this.ready;
    return this.snapshots.slice(-limit);
  }
}
