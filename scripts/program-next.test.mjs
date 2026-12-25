/**
 * @file scripts/program-next.test.mjs
 * @role Карта программы: nextLine выбирает идущую работу, затем plan.next, затем первый открытый пункт.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { nextLine } from './program.mjs'

const item = (id, status, title = id) => ({ id, status, title, gate: 'g' })
const stage = (id, status, items) => ({ id, status, title: id, gate: 'g', items })

test('nextLine выбирает doing раньше todo и раньше порядка этапов', () => {
  const plan = {
    next: 'E4',
    stages: [
      stage('E3', 'todo', [item('E3.1', 'todo')]),
      stage('E4', 'doing', [item('E4.1', 'doing')]),
    ],
  }
  assert.equal(nextLine(plan), 'E4.1 · E4.1 · doing · g')
})

test('nextLine без doing идёт в этап plan.next, даже если раньше есть todo', () => {
  const plan = {
    next: 'E4',
    stages: [
      stage('E3', 'todo', [item('E3.1', 'todo')]),
      stage('E4', 'todo', [item('E4.1', 'done'), item('E4.2', 'todo')]),
    ],
  }
  assert.equal(nextLine(plan), 'E4.2 · E4.2 · todo · g')
})

test('nextLine не цепляется за blocked, если идёт doing', () => {
  const plan = {
    next: 'E6',
    stages: [
      stage('E6', 'doing', [item('E6.10', 'blocked'), item('E6.11', 'done')]),
      stage('E4', 'doing', [item('E4.1', 'doing')]),
    ],
  }
  assert.equal(nextLine(plan), 'E4.1 · E4.1 · doing · g')
})

test('nextLine возвращает этап, если его пункты закрыты или пунктов нет', () => {
  const plan = {
    next: 'E4',
    stages: [stage('E4', 'doing', [item('E4.1', 'done')])],
  }
  assert.equal(nextLine(plan), 'E4 · E4 · doing · g')
})

test('nextLine без открытых этапов пуст', () => {
  const plan = {
    next: 'E4',
    stages: [
      stage('E4', 'done', [item('E4.1', 'done')]),
      stage('E3', 'waived', [item('E3.1', 'todo')]),
    ],
  }
  assert.equal(nextLine(plan), '')
})

test('nextLine пропускает doing в закрытом этапе', () => {
  const plan = {
    next: 'E4',
    stages: [
      stage('E6', 'done', [item('E6.99', 'doing')]),
      stage('E4', 'todo', [item('E4.2', 'todo')]),
    ],
  }
  assert.equal(nextLine(plan), 'E4.2 · E4.2 · todo · g')
})
