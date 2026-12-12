/**
 * @file scripts/plane-engine-timer.test.mjs
 * @role Тесты файлов таймера движка: 5 минут, путь установки, прогон в контейнере,
 *       алерт в тему 7450, наличие установки и снятия.
 * @uses node:test, node:assert, node:fs
 * @invariants Без сети и без хоста: читаем файлы `infra/plane/engine/` как текст.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (name) => readFileSync(new URL(`../infra/plane/engine/${name}`, import.meta.url), 'utf8');

test('таймер: раз в 5 минут и связан с сервисом движка', () => {
  const timer = read('plane-engine.timer');
  assert.match(timer, /^OnUnitActiveSec=5min$/m);
  assert.match(timer, /^Unit=plane-engine\.service$/m);
  assert.match(timer, /^WantedBy=timers\.target$/m);
  assert.match(timer, /^OnBootSec=/m);
});

test('сервис: one-shot и путь, который ставит install.sh', () => {
  const service = read('plane-engine.service');
  assert.match(service, /^Type=oneshot$/m);
  assert.match(service, /^ExecStart=\/usr\/local\/sbin\/plane-engine-run$/m);
  const install = read('install.sh');
  assert.match(install, /plane-engine-run\.sh" \/usr\/local\/sbin\/plane-engine-run/);
  assert.match(install, /systemctl enable --now plane-engine\.timer/);
});

test('прогон: внутри контейнера dsh, с --apply и алертом, под flock', () => {
  const run = read('plane-engine-run.sh');
  assert.match(run, /docker exec "\$CONTAINER" node "\$SCRIPT" --apply --alert-on-error/);
  assert.match(run, /flock -n 9/);
  assert.match(run, /\/var\/log\/plane-engine\.log/);
});

test('лог не растёт бесконечно и снятие не оставляет файлов', () => {
  const logrotate = read('plane-engine.logrotate');
  assert.match(logrotate, /^\/var\/log\/plane-engine\.log \{/m);
  assert.match(logrotate, /^\s+rotate /m);
  const uninstall = read('uninstall.sh');
  for (const path of ['plane-engine.service', 'plane-engine.timer', '/usr/local/sbin/plane-engine-run']) {
    assert.ok(uninstall.includes(path), `uninstall не убирает ${path}`);
  }
});
