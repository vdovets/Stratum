// Тесты чистой части индикатора расхождений: разбор номеров, служебные
// названия, окно активных сессий, пары пространств и текст алерта.
// Сеть не трогаем — так тест идёт в CI без секретов Plane и DSH.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseIdentifiers, isServiceTitle, activeSessions, pairNotes, findings, alertText,
} from './plane-reconcile.mjs';

const HOUR = 60 * 60 * 1000;

test('parseIdentifiers: номера задач из названия и цели', () => {
  assert.deepEqual([...parseIdentifiers('Stratum One · SO-4 Движок')], ['SO-4']);
  assert.deepEqual([...parseIdentifiers('SO-4 и ND-12, заодно PR-3')].sort(), ['ND-12', 'PR-3', 'SO-4']);
  assert.deepEqual([...parseIdentifiers('')], []);
  assert.deepEqual([...parseIdentifiers('A-1 не задача')], [], 'однобуквенный префикс — не номер задачи');
});

test('isServiceTitle: дайджесты и чужие промпты задачу не получают', () => {
  assert.equal(isServiceTitle('Ты — Логик Спирали'), true);
  assert.equal(isServiceTitle('Ежедневный аудит порядка в GitHub'), true);
  assert.equal(isServiceTitle('Пульс портала: ежедневная проверка'), true);
  assert.equal(isServiceTitle(''), true);
  assert.equal(isServiceTitle('Планер: Stratum One 4'), false);
  assert.equal(isServiceTitle('Stratum · SO-5 Индикатор расхождений'), false);
});

test('activeSessions: архив, субагенты, закрытая цель и старое окно — мимо', () => {
  const now = 1_800_000_000_000;
  const snapshot = {
    archived: new Set(['archived']),
    sessions: [
      { id: 'live', title: 'SO-5', updatedAt: now - HOUR, subagent: false, goalPhase: 'active' },
      { id: 'archived', title: 'SO-6', updatedAt: now - HOUR, subagent: false, goalPhase: 'active' },
      { id: 'child', title: 'Логик', updatedAt: now - HOUR, subagent: true, goalPhase: '' },
      { id: 'done', title: 'SO-7', updatedAt: now - HOUR, subagent: false, goalPhase: 'complete' },
      { id: 'old', title: 'SO-8', updatedAt: now - 5 * 24 * HOUR, subagent: false, goalPhase: 'active' },
    ],
  };
  const ids = activeSessions(snapshot, { days: 2, now }).map((s) => s.id);
  assert.deepEqual(ids, ['live']);
});

test('pairNotes: пара по имени, лишние — заметками', () => {
  const dshWorkspaces = [
    { title: 'workspace', path: '/workspace' },
    { title: 'Crypto project', path: '/workspace/projects/crypto' },
  ];
  const { pairs, notes } = pairNotes({ dshWorkspaces, planeNames: ['workspace', 'Stratum'] });
  assert.deepEqual(pairs, [{ plane: 'workspace', dsh: 'workspace', path: '/workspace' }]);
  assert.equal(notes.length, 2);
  assert.ok(notes.some((n) => n.includes('Plane «Stratum»')));
  assert.ok(notes.some((n) => n.includes('Crypto project')));
});

test('findings: сессия с номером задачи не расхождение; задача в работе без сессии — да', () => {
  const tasks = [
    { id: 'SO-4', name: 'Движок', inWork: true },
    { id: 'SO-5', name: 'Индикатор', inWork: true },
    { id: 'SO-9', name: '3. Create and assign Work Items', inWork: true },
  ];
  const sessions = [
    { id: 's1', title: 'workspace · SO-4 Движок', goal: '' },
    { id: 's2', title: 'Свободная сессия', goal: '' },
    { id: 's3', title: 'Ты — Логик Спирали', goal: '' },
  ];
  const out = findings({ sessions, tasks });
  assert.deepEqual(out.sessionsWithoutTask.map((s) => s.id), ['s2']);
  assert.deepEqual(out.tasksWithoutSession.map((t) => t.id), ['SO-5'], 'задача-онбординг не считается');
});

test('alertText: считает строки и называет правило', () => {
  const text = alertText({
    sessionsWithoutTask: [{ title: 'Свободная сессия' }],
    tasksWithoutSession: [{ id: 'SO-5', name: 'Индикатор' }],
  }, { day: '2026-12-11' });
  assert.match(text, /Сверка Plane ↔ DSH 2026-12-11/);
  assert.match(text, /Сессии без задачи \(1\)/);
  assert.match(text, /Задачи «В работе» без сессии \(1\)/);
  assert.match(text, /одна сессия = одна задача/);
});
