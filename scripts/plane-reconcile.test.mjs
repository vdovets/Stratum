// Тесты чистой части индикатора расхождений: разбор номеров, служебные
// названия, окно активных сессий, пары пространств и текст алерта.
// Сеть не трогаем — так тест идёт в CI без секретов Plane и DSH.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseIdentifiers, isServiceTitle, activeSessions, pairNotes, findings, alertText, reportText,
} from './plane-reconcile.mjs';

const HOUR = 60 * 60 * 1000;

test('reportText: строка с вычетом совпавших по названию (L306)', () => {
  const text = reportText({
    day: '2026-12-24', pairs: [{ plane: 'SES', dsh: 'SES', path: 'p' }], notes: [],
    activeCount: 3, days: 2, inWorkCount: 2,
    sessionsWithoutTask: [{ title: 'SES-1 Задача' }, { title: 'без имени' }],
    tasksWithoutSession: [{ id: 'SES-1', name: 'SES-1 Задача' }, { id: 'SES-2', name: 'Другая' }],
  })
  assert.match(text, /Расхождений: 3 \(сессии без задачи 2 \+ задачи без сессии 2 − совпали по названию 1\)/)
})

test('alertText: имя сессии по действующей формуле §3.7, не устаревшей WorkSpace', () => {
  const text = alertText({ sessionsWithoutTask: [], tasksWithoutSession: [], notes: [] }, { day: '2026-12-24' })
  assert.match(text, /<Тема> · <код задачи> <короткое имя>/)
  assert.match(text, /§3\.7/)
  assert.ok(!/WorkSpace> · <задача>/.test(text))
})

test('parseIdentifiers: номера задач из названия и цели', () => {
  assert.deepEqual([...parseIdentifiers('Stratum One · SO-4 Движок')], ['SO-4']);
  assert.deepEqual([...parseIdentifiers('SO-4 и ND-12, заодно PR-3')].sort(), ['ND-12', 'PR-3', 'SO-4']);
  assert.deepEqual([...parseIdentifiers('')], []);
  assert.deepEqual([...parseIdentifiers('A-1 не задача')], [], 'однобуквенный префикс — не номер задачи');
});

test('isServiceTitle: дайджесты задачу не получают, а чужие промпты — получают', () => {
  assert.equal(isServiceTitle('Ты — Логик Спирали'), false, 'главная сессия с промптом роли — рабочая, не служебная (субагенты отсеиваются отдельно)');
  assert.equal(isServiceTitle('Ежедневный аудит порядка в GitHub'), true);
  assert.equal(isServiceTitle('Пульс портала: ежедневная проверка'), true);
  assert.equal(isServiceTitle(''), true);
  assert.equal(isServiceTitle('Планер: Stratum One 4'), false);
  assert.equal(isServiceTitle('Stratum · SO-5 Индикатор расхождений'), false);
  assert.equal(isServiceTitle('Сверка Plane ↔ DSH в тему «Планер · алерты»'), true, '12.12: собственный регламентный прогон — служебный, а не нарушитель');
  assert.equal(isServiceTitle('регламент: утренняя сводка'), true);
  assert.equal(isServiceTitle('Ночной пульс хоста в тему «Хост» · 2026-12-14'), true, 'ночной пульс — служебный прогон, а не рабочая сессия');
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
    { id: 's3', title: 'Ежедневный аудит порядка', goal: '' }, // служебная — задачи не требует
  ];
  const out = findings({ sessions, tasks });
  assert.deepEqual(out.sessionsWithoutTask.map((s) => s.id), ['s2']);
  assert.deepEqual(out.tasksWithoutSession.map((t) => t.id), ['SO-5'], 'задача-онбординг не считается');
});

test('findings: номер в любой живой сессии закрывает задачу, два номера в имени — оба', () => {
  const tasks = [
    { id: 'SO-4', name: 'Движок', inWork: true },
    { id: 'SO-5', name: 'Индикатор', inWork: true },
    { id: 'ND-5', name: 'Письма Muun', inWork: true },
  ];
  const sessions = [
    { id: 'main', title: 'workspace · SO-4+SO-5 Планер 4', goal: '' },
  ];
  // Привязка ND-5 живёт в форке (субагентской сессии) — задача всё равно не сирота.
  const linked = [
    { id: 'main', title: 'workspace · SO-4+SO-5 Планер 4', goal: '' },
    { id: 'fork', title: 'workspace · ND-5 Письма Muun', goal: '' },
  ];
  const out = findings({ sessions, tasks, linked });
  assert.deepEqual(out.sessionsWithoutTask, []);
  assert.deepEqual(out.tasksWithoutSession, []);
});

test('alertText: считает строки и называет правило', () => {
  const text = alertText({
    sessionsWithoutTask: [{ title: 'Свободная сессия' }],
    tasksWithoutSession: [{ id: 'SO-5', name: 'Индикатор' }],
    notes: ['Plane «Stratum» — в DSH нет рабочего пространства с таким именем'],
  }, { day: '2026-12-11' });
  assert.match(text, /Сверка Plane ↔ DSH 2026-12-11/);
  assert.match(text, /Сессии без задачи \(1\)/);
  assert.match(text, /Задачи «В работе» без сессии \(1\)/);
  assert.match(text, /Пространства без пары \(1\)/);
  assert.match(text, /одна сессия = одна задача/);
});

test('alertText: пересечение по названию (с темой и датой) не удваивает число расхождений', () => {
  const text = alertText({
    sessionsWithoutTask: [
      { title: 'Планер · Свободная сессия' },
      { title: 'Ночной пульс хоста · 2026-12-14 07:30' },
    ],
    tasksWithoutSession: [
      { id: 'SO-5', name: 'Свободная сессия' },
      { id: 'SO-6', name: 'Ночной пульс хоста' },
      { id: 'SO-7', name: 'Другая задача' },
    ],
  }, { day: '2026-12-14' });
  assert.match(text, /Расхождений: 3 \(сессии без задачи 2 \+ задачи без сессии 3 − совпали по названию 2\)/);
});

test('alertText: после восьми строк печатает …и ещё N в обоих списках', () => {
  const sessions = Array.from({ length: 10 }, (_, i) => ({ title: `Сессия ${i + 1}` }));
  const tasks = Array.from({ length: 11 }, (_, i) => ({ id: `SO-${i + 1}`, name: `Задача ${i + 1}` }));
  const text = alertText({ sessionsWithoutTask: sessions, tasksWithoutSession: tasks }, { day: '2026-12-14' });
  assert.match(text, /…и ещё 2/);
  assert.match(text, /…и ещё 3/);
  assert.match(text, /Расхождений: 21 \(сессии без задачи 10 \+ задачи без сессии 11 − совпали по названию 0\)/);
});
