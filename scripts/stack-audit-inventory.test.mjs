import test from 'node:test'
import assert from 'node:assert/strict'
import { renderReport } from './stack-audit-inventory.mjs'

function container(over = {}) {
  return {
    Name: '/' + (over.name || 'c1'),
    Config: {
      Image: over.image || 'img:1',
      User: over.user || '',
      Labels: over.labels || { 'com.docker.compose.project': over.group || 'g', 'com.docker.compose.service': over.service || over.name || 'c1' },
    },
    State: { Status: 'running', Health: over.health ? { Status: over.health } : undefined },
    HostConfig: { RestartPolicy: { Name: over.restart === undefined ? 'unless-stopped' : over.restart }, Privileged: Boolean(over.priv) },
    Mounts: over.sock ? [{ Destination: '/var/run/docker.sock', Source: '/var/run/docker.sock' }] : [],
    NetworkSettings: { Ports: over.ports || {} },
  }
}

test('renderReport: группы, сортировка, порты, docker.sock и секреты не печатаются', () => {
  const raw = [
    container({ name: 'b', service: 'b', group: 'beta', ports: { '80/tcp': [{ HostIp: '0.0.0.0', HostPort: '8080' }] } }),
    container({ name: 'a', service: 'a', group: 'beta', health: 'healthy', user: 'node' }),
    container({ name: 'portainer', service: 'portainer', group: '(none)', labels: {}, sock: true, restart: 'always', env: 'SECRET_SHOULD_NOT_PRINT' }),
    container({ name: 'c', service: 'c', group: 'alpha', priv: true }),
  ]
  const text = renderReport(raw, { date: '2026-12-18' })
  assert.match(text, /^# Сырой инвентарь running-контейнеров \(2026-12-18, stratum\)/m)
  assert.match(text, /Всего: 4 контейнеров, 3 групп\./)
  assert.match(text, /\| `\(none\)` \| portainer \|/)
  assert.match(text, /\| `alpha` \| c \|/)
  assert.match(text, /\| `beta` \| a, b \|/)
  assert.match(text, /\| `beta` \| `a` \| `a` \| `img:1` \| running \| healthy \| unless-stopped \| нет \| нет \| node \| `-` \| `-` \|/)
  assert.match(text, /\| `\(none\)` \| `portainer` \| `portainer` \| `img:1` \| running \| - \| always \| нет \| да \| - \| `-` \| `\/var\/run\/docker\.sock` \|/)
  assert.match(text, /0\.0\.0\.0:8080->80\/tcp/)
  assert.doesNotMatch(text, /SECRET_SHOULD_NOT_PRINT/)
})
