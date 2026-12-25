/**
 * Чистая часть кросс-теста: разбор реестра и сопоставление с живым рантаймом.
 * Без сети и файлов — чтобы правила «план/waived» и совпадения имён проверялись тестами.
 */

export function norm(s) {
  return String(s).replace(/`/g, '').trim().toLowerCase()
    .replace(/\.timer$/, '').replace(/^www\./, '');
}

/** Строки реестра: id, name, status (последняя непустая ячейка строки таблицы). */
export function parseRegistryText(text) {
  const items = [];
  for (const line of text.split('\n')) {
    const m = line.match(/^\|\s*([A-Z]{2}-\d{2})\s*\|\s*([^|]+?)\s*\|/);
    if (!m) continue;
    const cells = line.split('|').map((s) => s.trim()).filter(Boolean);
    items.push({
      id: m[1],
      name: m[2].replace(/`/g, '').trim(),
      status: cells.length ? cells[cells.length - 1] : '',
    });
  }
  return items;
}

/** Плановые/отложенные объекты не считаются живыми расхождениями (решение владельца P-04). */
export function isPlannedStatus(status) {
  return /^[➖⏳⏸]/u.test(String(status || '').trim());
}

export function compareRegistry(registry, live, repoBot = '') {
  const byPrefix = (p) => registry.filter((r) => r.id.startsWith(p));
  // Ищем только среди своего префикса: одноимённые объекты разных разделов
  // (PL-28 stratum-mcp и ST-16 stratum-mcp) не должны подменять друг друга.
  const knownId = (prefix, name) => {
    const key = norm(name);
    return byPrefix(prefix).find((r) => norm(r.name) === key)?.id;
  };

  const gaps = [];
  const seen = new Set();
  const check = (kind, prefix, values) => {
    for (const raw of values) {
      const id = knownId(prefix, raw);
      if (id) { seen.add(id); continue; }
      gaps.push({ kind, name: raw });
    }
  };

  check('стек', 'ST', [...live.stacks, ...(live.hostServices || [])]);
  check('домен', 'DM', live.domains);
  check('сертификат', 'CR', live.certs);
  check('таймер', 'TM', live.timers);
  check('том', 'DT', live.volumes.filter((v) => !/^[0-9a-f]{64}$/.test(v)));
  check('сеть', 'NW', live.networks.filter((n) => !['bridge', 'host', 'none'].includes(n)));

  if (live.containers.some((c) => c.name === 'portainer')) seen.add('ST-15');

  const anon = live.volumes.filter((v) => /^[0-9a-f]{64}$/.test(v));
  if (anon.length && !registry.some((r) => /анонимн/i.test(r.name))) {
    gaps.push({ kind: 'том', name: anon.length + ' безымянных' });
  }
  if (live.botVersion && repoBot && live.botVersion !== repoBot) {
    gaps.push({ kind: 'версия', name: 'бот ' + live.botVersion + ' в проде, ' + repoBot + ' в git' });
  }

  const unseen = byPrefix('ST').concat(byPrefix('DM')).filter((r) => {
    if (r.id.startsWith('DM') && /stratumuniverse|stratumworld/.test(r.name)) return false;
    return !seen.has(r.id);
  });
  const planned = unseen.filter((r) => isPlannedStatus(r.status));
  const ghosts = unseen.filter((r) => !isPlannedStatus(r.status));
  return { gaps, ghosts, planned };
}
