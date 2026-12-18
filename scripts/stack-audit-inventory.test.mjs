import test from 'node:test'
import assert from 'node:assert/strict'
import { renderReport, RESTIC_BACKUP_PATHS } from './stack-audit-inventory.mjs'

function container(over = {}) {
  return {
    Name: '/' + (over.name || 'c1'),
    Config: {
      Image: over.image || 'img:1',
      User: over.user || '',
      Env: over.env || [],
      Labels: over.labels || { 'com.docker.compose.project': over.group || 'g', 'com.docker.compose.service': over.service || over.name || 'c1' },
    },
    State: { Status: 'running', Health: over.health ? { Status: over.health } : undefined },
    HostConfig: {
      RestartPolicy: { Name: over.restart === undefined ? 'unless-stopped' : over.restart },
      Privileged: Boolean(over.priv),
      Memory: over.memory || 0,
      NanoCpus: over.cpu || 0,
      PidsLimit: over.pids || 0,
      ReadonlyRootfs: Boolean(over.ro),
      CapDrop: over.capdrop || [],
    },
    Mounts: over.mounts || (over.sock ? [{ Type: 'bind', Destination: '/var/run/docker.sock', Source: '/var/run/docker.sock' }] : []),
    NetworkSettings: { Ports: over.ports || {}, Networks: over.networks || { bridge: {} } },
  }
}

test('renderReport: группы, сортировка, порты, docker.sock и секреты не печатаются', () => {
  const raw = [
    container({ name: 'b', service: 'b', group: 'beta', ports: { '80/tcp': [{ HostIp: '0.0.0.0', HostPort: '8080' }] } }),
    container({ name: 'a', service: 'a', group: 'beta', health: 'healthy', user: 'node' }),
    container({ name: 'portainer', service: 'portainer', group: '(none)', labels: {}, sock: true, restart: 'always', env: ['SECRET_SHOULD_NOT_PRINT=topsecret'] }),
    container({ name: 'c', service: 'c', group: 'alpha', priv: true }),
  ]
  const text = renderReport(raw, { date: '2026-12-18' })
  assert.match(text, /^# Сырой инвентарь running-контейнеров \(2026-12-18, stratum\)/m)
  assert.match(text, /Всего: 4 контейнеров, 3 групп\./)
  assert.match(text, /\| `\(none\)` \| portainer \|/)
  assert.match(text, /\| `alpha` \| c \|/)
  assert.match(text, /\| `beta` \| a, b \|/)
  assert.match(text, /\| `beta` \| `a` \| `a` \| `img:1` \| running \| healthy \| unless-stopped \| нет \| нет \| node \|/)
  assert.match(text, /\| `\(none\)` \| `portainer` \| `portainer` \| `img:1` \| running \| - \| always \| нет \| да \| - \|/)
  assert.match(text, /0\.0\.0\.0:8080->80\/tcp/)
  assert.doesNotMatch(text, /topsecret/)
  // имена env-ключей печатаются, значения — нет
  assert.match(text, /SECRET_SHOULD_NOT_PRINT(?!\=)/)
})

test('renderReport: лимиты ресурсов, RO, сети, named volumes и restic-покрытие', () => {
  const raw = [
    container({
      name: 'dsh',
      group: 'dsh',
      memory: 6442450944,
      cpu: 1500000000,
      pids: 512,
      ro: true,
      capdrop: ['ALL'],
      networks: { proxy_net: {}, dsh_default: {} },
      mounts: [
        { Type: 'volume', Name: 'dsh_home', Source: '/var/lib/docker/volumes/dsh_home/_data', Destination: '/root/.dsh' },
        { Type: 'bind', Name: undefined, Source: '/srv/stratum/volume', Destination: '/workspace' },
      ],
      env: ['DEEPSEEK_API_KEY=x', 'TZ=UTC'],
    }),
  ]
  const text = renderReport(raw, { date: '2026-12-18' })
  // 6g | 1.5 | 512 | да | ... | сети через запятую | env-ключи | том
  assert.match(text, /6g \| 1\.5 \| 512 \| да \| `-` \| `dsh_default, proxy_net` \| DEEPSEEK_API_KEY, TZ \| `dsh_home:\/root\/\.dsh` \|/)
  assert.match(text, /Именованные тома и файловый restic/)
  assert.match(text, /\| `dsh` \| `dsh_home` \| `\/root\/\.dsh` \| нет \|/)
  assert.match(text, /Именованных томов: 1; вне BACKUP_PATHS: 1\./)
  assert.ok(RESTIC_BACKUP_PATHS.includes('/opt/stacks'))
  assert.doesNotMatch(text, /DEEPSEEK_API_KEY=x/)
})
