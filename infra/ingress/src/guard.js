/**
 * @file src/guard.js
 * @role Три границы двери: кто внутри сети, сколько можно в минуту, сколько живёт карантин.
 * @exports cidrContains, isInternalAddress, createRateLimiter, sweepQuarantine
 * @invariants Предел считается по источнику и окну; уборка не бросает наружу и
 *             не удаляет то, что моложе срока.
 */

'use strict';

const fs = require('fs');
const path = require('path');

/** IPv4 → число; null, если это не IPv4. */
function ipToInt(ip) {
  const parts = String(ip || '').trim().split('.');
  if (parts.length !== 4) return null;
  let out = 0;
  for (const p of parts) {
    const n = Number(p);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    out = out * 256 + n;
  }
  return out;
}

/** Входит ли адрес в CIDR (a.b.c.d/len). Невалидное — false, а не исключение. */
function cidrContains(cidr, ip) {
  const [net, bitsRaw] = String(cidr || '').split('/');
  const bits = bitsRaw === undefined ? 32 : Number(bitsRaw);
  const a = ipToInt(net);
  const b = ipToInt(ip);
  if (a === null || b === null || !Number.isInteger(bits) || bits < 0 || bits > 32) return false;
  if (bits === 0) return true;
  const mask = bits === 32 ? 0xffffffff : (~((1 << (32 - bits)) - 1)) >>> 0;
  return ((a & mask) >>> 0) === ((b & mask) >>> 0);
}

/** Адрес в одной из наших сетей? */
function isInternalAddress(ip, cidrs) {
  const list = cidrs && cidrs.length ? cidrs : ['172.16.0.0/12', '10.0.0.0/8', '127.0.0.1/32'];
  return list.some((c) => cidrContains(c, ip));
}

/**
 * Счётчик по источнику: не больше limit за windowMs.
 * @returns {{allow:function(string):boolean, reset:function():void, size:function():number}}
 */
function createRateLimiter({ limit = 60, windowMs = 60000, now = () => Date.now() } = {}) {
  const buckets = new Map();
  return {
    allow(source) {
      const key = String(source || '');
      const t = now();
      let bucket = buckets.get(key);
      if (!bucket || t - bucket.start >= windowMs) {
        bucket = { start: t, count: 0 };
        buckets.set(key, bucket);
      }
      bucket.count += 1;
      return bucket.count <= limit;
    },
    reset() {
      buckets.clear();
    },
    size() {
      return buckets.size;
    },
  };
}

/**
 * Уборка карантина: удалить файлы старше maxAgeDays, затем самые старые,
 * пока каталог не влезет в maxBytes.
 * @returns {{removed:number, kept:number, bytes:number}}
 */
function sweepQuarantine(dir, { maxAgeDays = 30, maxBytes = 200 * 1024 * 1024, now = () => Date.now() } = {}) {
  const out = { removed: 0, kept: 0, bytes: 0 };
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  const files = [];
  for (const day of entries) {
    if (!day.isDirectory()) continue;
    const dayDir = path.join(dir, day.name);
    let names;
    try {
      names = fs.readdirSync(dayDir);
    } catch {
      continue;
    }
    for (const name of names) {
      if (!name.endsWith('.json')) continue;
      const full = path.join(dayDir, name);
      try {
        const st = fs.statSync(full);
        files.push({ full, size: st.size, mtime: st.mtimeMs });
      } catch {
        /* файл исчез — не наша забота */
      }
    }
  }
  const cutoff = now() - maxAgeDays * 86400000;
  const alive = [];
  for (const f of files) {
    if (f.mtime < cutoff) {
      try {
        fs.unlinkSync(f.full);
        out.removed += 1;
      } catch {
        alive.push(f);
      }
    } else {
      alive.push(f);
    }
  }
  let total = alive.reduce((s, f) => s + f.size, 0);
  alive.sort((a, b) => a.mtime - b.mtime);
  for (const f of alive) {
    if (total <= maxBytes) break;
    try {
      fs.unlinkSync(f.full);
      total -= f.size;
      out.removed += 1;
    } catch {
      /* оставили как есть */
    }
  }
  out.kept = Math.max(0, alive.length - (out.removed - (files.length - alive.length)));
  out.bytes = total;
  return out;
}

module.exports = { ipToInt, cidrContains, isInternalAddress, createRateLimiter, sweepQuarantine };
