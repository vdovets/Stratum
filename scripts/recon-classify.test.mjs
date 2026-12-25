import test from 'node:test';
import assert from 'node:assert/strict';
import { compareRegistry, isPlannedStatus, parseRegistryText } from './lib/recon-classify.mjs';

const registry = parseRegistryText([
  '| ST-16 | `stratum-mcp` | MCP | ✅ стек |',
  '| ST-24 | `xrdp` | RDP | ✅ хост |',
  '| ST-25 | `ingress` | вход | ✅ |',
  '| PL-28 | `stratum-mcp` | плагин | ✅ |',
  '| DM-17 | `onestratum.com` | домен | ➖ куплен, маршрута нет |',
  '| DM-36 | `vpn.offlinenet.io` | vpn | ⏸ waived владельцем |',
  '| DM-37 | `desktop.offlinenet.io` | rdp | ⏳ позже |',
  '| DM-38 | `lost.example` | потерян | ✅ |',
].join('\n'));

function live(extra = {}) {
  return {
    stacks: ['stratum-mcp', 'ingress'],
    hostServices: ['xrdp'],
    containers: [],
    volumes: [], networks: [], timers: [], domains: ['lost.example'], certs: [],
    botVersion: '1.33.6',
    ...extra,
  };
}

test('status читается последней непустой ячейкой, маркеры плана распознаются', () => {
  const st = registry.find((r) => r.id === 'ST-16');
  assert.equal(st.status, '✅ стек');
  assert.equal(isPlannedStatus('➖ куплен'), true);
  assert.equal(isPlannedStatus('⏳ позже'), true);
  assert.equal(isPlannedStatus('⏸ waived'), true);
  assert.equal(isPlannedStatus('✅ живой'), false);
});

test('одноимённый PL-28 не подменяет ST-16 при поиске по префиксу', () => {
  const out = compareRegistry(registry, live(), '1.33.6');
  assert.deepEqual(out.gaps, []);
  assert.deepEqual(out.ghosts, []);
  assert.deepEqual(out.planned.map((r) => r.id).sort(), ['DM-17', 'DM-36', 'DM-37']);
});

test('хост-сервис xrdp закрывает ST-24, а без него это реальный ghost', () => {
  const ok = compareRegistry(registry, live(), '1.33.6');
  assert.equal(ok.ghosts.some((r) => r.id === 'ST-24'), false);
  const down = compareRegistry(registry, live({ hostServices: [] }), '1.33.6');
  assert.equal(down.ghosts.some((r) => r.id === 'ST-24'), true);
});

test('реальные ghost и версия бота остаются расхождениями', () => {
  const out = compareRegistry(registry, live({ domains: [] }), '1.33.7');
  assert.equal(out.ghosts.some((r) => r.id === 'DM-38'), true);
  assert.equal(out.planned.some((r) => r.id === 'DM-38'), false);
  assert.ok(out.gaps.some((g) => g.kind === 'версия' && g.name.includes('1.33.6') && g.name.includes('1.33.7')));
});

test('новый объект вне реестра — gap; planned-статус его не скрывает', () => {
  const out = compareRegistry(registry, live({ domains: ['lost.example', 'new.example'] }), '1.33.6');
  assert.ok(out.gaps.some((g) => g.kind === 'домен' && g.name === 'new.example'));
  assert.equal(out.ghosts.some((r) => r.id === 'DM-38'), false);
  const lost = compareRegistry(registry, live({ domains: [] }), '1.33.6');
  assert.equal(lost.ghosts.some((r) => r.id === 'DM-38'), true);
});
