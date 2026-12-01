/**
 * @file src/lib/areas.js
 * @role Рабочие области сессий: метка, имя темы, проверка вложенности.
 * @exports areaLabel, topicName, areaMatches
 * @uses config
 * @invariants Имя темы ≤ 120 символов; область — только внутри WORKDIR.
 */
const { WORKDIR } = require('../config');


function areaLabel(dir) {
  const path = String(dir || WORKDIR).replace(/\/+$/, '');
  const base = path.split('/').filter(Boolean).pop() || 'workspace';
  return path === WORKDIR ? 'workspace' : base;
}

function topicName(area, title) {
  const label = areaLabel(area);
  const clean = String(title || 'Сессия').trim().slice(0, 100);
  return `${label} · ${clean}`.slice(0, 120);
}

function areaMatches(cwd, area) {
  if (!cwd || !area) return false;
  if (cwd === area) return true;
  return cwd.startsWith(area.replace(/\/+$/, '') + '/');
}

module.exports = { areaLabel, topicName, areaMatches };
