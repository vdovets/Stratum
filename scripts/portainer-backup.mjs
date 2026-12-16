#!/usr/bin/env node
/**
 * @file scripts/portainer-backup.mjs
 * Снимок данных Portainer (всё, что нужно для подъёма «сердца» инфраструктуры):
 *   /data контейнера portainer -> tar.gz в /workspace/backups/portainer/
 * Внутри: portainer.db (bbolt), сертификаты, compose-файлы всех стеков
 * (/data/compose/<id>/docker-compose.yml).
 *
 * Зачем: Portainer управляет всеми стеками; при потере его тома стеки
 * восстанавливаются только из этого снимка (compose-файлы живут внутри тома).
 *
 * Запуск:  node scripts/portainer-backup.mjs [--keep N]
 * Требуется: /run/secrets/portainer-token (ro), доступ к https://infra.offlinenet.io.
 * Значение токена не печатается.
 */
import { readFileSync, mkdirSync, writeFileSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';
import { isEnabled, disabledMessage } from './lib/script-switch.mjs';

if (!isEnabled('script:portainer-backup')) {
  console.error(disabledMessage('script:portainer-backup'));
  process.exit(2);
}

const BASE = process.env.PORTAINER_URL || 'https://infra.offlinenet.io';
const TOKEN_FILE = process.env.PORTAINER_TOKEN_FILE || '/run/secrets/portainer-token';
const OUT_DIR = process.env.PORTAINER_BACKUP_DIR || '/workspace/backups/portainer';
const KEEP = Number((process.argv.includes('--keep')
  ? process.argv[process.argv.indexOf('--keep') + 1]
  : process.env.PORTAINER_BACKUP_KEEP) || 7);

const token = readFileSync(TOKEN_FILE, 'utf8').trim();
if (!token) throw new Error('пустой токен Portainer');

const headers = { 'X-API-KEY': token };

async function json(url) {
  const r = await fetch(url, { headers });
  if (!r.ok) throw new Error(`${url} -> ${r.status}`);
  return r.json();
}

// 1. Эндпоинт docker (обычно 3) — берём из списка окружений.
const endpoints = await json(`${BASE}/api/endpoints`);
const docker = endpoints.find((e) => String(e.Type) === '1' && e.Status === 1) || endpoints[0];
if (!docker) throw new Error('не найден docker-эндпоинт');

// 2. Контейнер portainer.
const containers = await json(`${BASE}/api/endpoints/${docker.Id}/docker/containers/json?all=1`);
const portainer = containers.find((c) => c.Names.includes('/portainer'));
if (!portainer) throw new Error('контейнер portainer не найден');

// 3. Метаданные (образ, порты, монтирования) — чтобы поднять контейнер тем же.
const inspect = await json(`${BASE}/api/endpoints/${docker.Id}/docker/containers/${portainer.Id}/json`);
const meta = {
  image: inspect.Config.Image,
  restart: inspect.HostConfig.RestartPolicy,
  network: inspect.HostConfig.NetworkMode,
  ports: inspect.HostConfig.PortBindings,
  mounts: inspect.Mounts.map((m) => ({ type: m.Type, name: m.Name, source: m.Source, target: m.Destination, rw: m.RW })),
  created: inspect.Created,
};

// 4. Архив /data.
const r = await fetch(
  `${BASE}/api/endpoints/${docker.Id}/docker/containers/${portainer.Id}/archive?path=/data`,
  { headers },
);
if (!r.ok) throw new Error(`archive -> ${r.status}`);
const tar = Buffer.from(await r.arrayBuffer());
const gz = gzipSync(tar, { level: 9 });

// 5. Проверка: в архиве должны быть portainer.db и хоть один compose.
const hasDb = tar.includes(Buffer.from('data/portainer.db'));
const composeCount = (tar.toString('latin1').match(/data\/compose\/\d+\/docker-compose\.yml/g) || []).length;
if (!hasDb) throw new Error('в архиве нет data/portainer.db — снимок не записан');

// 6. Запись снимка.
mkdirSync(OUT_DIR, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const file = join(OUT_DIR, `portainer-data-${stamp}.tar.gz`);
writeFileSync(file, gz, { mode: 0o600 });
writeFileSync(join(OUT_DIR, 'inspect.json'), JSON.stringify(meta, null, 2), { mode: 0o600 });

// 7. Ротация: оставляем KEEP последних снимков.
const old = readdirSync(OUT_DIR)
  .filter((f) => f.startsWith('portainer-data-') && f.endsWith('.tar.gz'))
  .map((f) => ({ f, t: statSync(join(OUT_DIR, f)).mtimeMs }))
  .sort((a, b) => b.t - a.t)
  .slice(KEEP);
for (const { f } of old) unlinkSync(join(OUT_DIR, f));

console.log(`ok: ${file}`);
console.log(`   tar ${(tar.length / 1024).toFixed(0)} KiB -> gz ${(gz.length / 1024).toFixed(0)} KiB, compose-файлов: ${composeCount}`);
console.log(`   образ: ${meta.image}, монтирований: ${meta.mounts.length}, храним снимков: ${KEEP}`);
