/**
 * @file src/lib/areas.js
 * @role Рабочие области сессий: метка, имя темы, проверка вложенности.
 * @exports areaLabel, topicName, areaMatches
 * @uses config
 * @invariants Имя темы ≤ 120 символов; область — только внутри WORKDIR.
 */
const fs = require('node:fs');
const path = require('node:path');
const { WORKDIR } = require('../config');

let folderCache = { mtimeMs: -1, map: new Map() };
function folderOfSession(sessionId) {
  if (!sessionId) return '';
  try {
    const file = process.env.REGISTRY_SNAPSHOT || path.join(WORKDIR, 'inbox', 'registry', 'registry.json');
    const stat = fs.statSync(file);
    if (stat.mtimeMs !== folderCache.mtimeMs) {
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      const map = new Map();
      for (const row of data.rows || data.registry || []) {
        if (row && row.session && row.folder) map.set(String(row.session), String(row.folder));
      }
      folderCache = { mtimeMs: stat.mtimeMs, map };
    }
    return folderCache.map.get(String(sessionId)) || '';
  } catch { return ''; }
}


function areaLabel(dir) {
  const path = String(dir || WORKDIR).replace(/\/+$/, '');
  const base = path.split('/').filter(Boolean).pop() || 'workspace';
  return path === WORKDIR ? 'workspace' : base;
}

function topicName(area, title, sessionId) {
  const label = areaLabel(area);
  const folder = folderOfSession(sessionId);
  const clean = String(title || 'Сессия').trim().slice(0, 100);
  return (folder ? `${label} · ${folder} · ${clean}` : `${label} · ${clean}`).slice(0, 120);
}

function areaMatches(cwd, area) {
  if (!cwd || !area) return false;
  if (cwd === area) return true;
  return cwd.startsWith(area.replace(/\/+$/, '') + '/');
}

module.exports = { areaLabel, topicName, areaMatches, folderOfSession };
