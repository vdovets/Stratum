/**
 * @file infra/school/test/school.test.mjs
 * @role Проверки школы: сборка, хеши и версии, PWA, ссылки, содержание уроков,
 *       а также логика оценок/бейджей/экспорта прогресса без браузера.
 * @uses build.mjs, web/modules/progress.js
 * @run node --test infra/school/test/school.test.mjs
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { build, loadContent, renderPage } from '../build.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const VERSION = 'test-version'
const COMMIT = 'testcommit'

const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex')
const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'school-test-'))

try {
  build({ outDir, version: VERSION, commit: COMMIT })
} catch (error) {
  fs.rmSync(outDir, { recursive: true, force: true })
  throw error
}

test.after(() => fs.rmSync(outDir, { recursive: true, force: true }))

function read(url) {
  return fs.readFileSync(path.join(outDir, url.replace(/^\//, '')), 'utf8')
}

test('сборка: 3 урока, экзамен, главная, программа, версии', () => {
  for (const url of [
    '/index.html',
    '/program.html',
    '/lessons/lesson-01-command.html',
    '/lessons/lesson-02-streams.html',
    '/lessons/lesson-03-approval.html',
    '/exams/exam-block-1.html',
    '/versions.html',
  ]) {
    assert.ok(fs.existsSync(path.join(outDir, url.replace(/^\//, ''))), `нет ${url}`)
  }
  assert.equal(loadContent().lessons.size, 3)
  assert.equal(loadContent().exams.get('exam-block-1').questions.length, 10)
})

test('каждая страница имеет page-hash, и хеш сходится с содержимым', () => {
  for (const url of ['/index.html', '/program.html', '/lessons/lesson-01-command.html', '/exams/exam-block-1.html']) {
    const html = read(url)
    const hash = /<meta name="page-hash" content="([a-f0-9]{64})">/.exec(html)?.[1]
    assert.ok(hash, `нет page-hash у ${url}`)
    assert.ok(html.includes(`data-field="hash">${hash}<`), `хеш в подвале не совпал у ${url}`)
    const template = html.replaceAll(hash, '__HASH__').replaceAll(VERSION, '__VERSION__').replaceAll(COMMIT, '__COMMIT__')
    assert.equal(sha256(template), hash, `хеш не зависит от содержимого у ${url}`)
  }
})

test('версия и коммит не меняют хеш страницы', () => {
  const content = loadContent().content
  const body = '<p>проверка</p>'
  const a = renderPage({ title: 'Т', body, pageId: 't', active: 't', content, version: '1.0.0', commit: 'aaa' })
  const b = renderPage({ title: 'Т', body, pageId: 't', active: 't', content, version: '2.0.0', commit: 'bbb' })
  assert.equal(
    /<meta name="page-hash" content="([a-f0-9]+)">/.exec(a)[1],
    /<meta name="page-hash" content="([a-f0-9]+)">/.exec(b)[1],
  )
})

test('versions.html перечисляет все страницы с их хешами', () => {
  const versions = read('/versions.html')
  for (const url of ['/index.html', '/program.html', '/lessons/lesson-01-command.html', '/exams/exam-block-1.html']) {
    const html = read(url)
    const hash = /<meta name="page-hash" content="([a-f0-9]{64})">/.exec(html)[1]
    assert.ok(versions.includes(url), `в версиях нет ${url}`)
    assert.ok(versions.includes(hash), `в версиях нет хеша ${url}`)
  }
})

test('внутренние ссылки и ассеты существуют в сборке', () => {
  const files = [
    '/index.html', '/program.html', '/lessons/lesson-01-command.html',
    '/lessons/lesson-02-streams.html', '/lessons/lesson-03-approval.html',
    '/exams/exam-block-1.html', '/versions.html',
  ]
  const missing = []
  for (const file of files) {
    const html = read(file)
    for (const match of html.matchAll(/(?:href|src)="(\/[^"#?]+)"/g)) {
      const target = match[1]
      if (!fs.existsSync(path.join(outDir, target.replace(/^\//, '')))) missing.push(`${file} -> ${target}`)
    }
  }
  assert.deepEqual(missing, [])
})

test('PWA: манифест, service worker с версией и иконки', () => {
  const manifest = JSON.parse(read('/manifest.webmanifest'))
  assert.equal(manifest.lang, 'ru')
  assert.equal(manifest.display, 'standalone')
  assert.ok(manifest.icons.length >= 2)
  for (const icon of manifest.icons) {
    assert.ok(fs.existsSync(path.join(outDir, icon.src.replace(/^\//, ''))), `нет иконки ${icon.src}`)
  }
  const sw = read('/sw.js')
  assert.ok(sw.includes(`school-${VERSION}`), 'в sw.js нет версии кэша')
  assert.ok(sw.includes('/lessons/lesson-01-command.html'), 'в sw.js нет страниц для офлайна')
})

test('урок: вопросы, разбор и кнопка проверки; экзамен: 10 вопросов и практика', () => {
  const lesson = read('/lessons/lesson-01-command.html')
  assert.ok(lesson.includes('Проверь себя'))
  assert.ok(lesson.includes('sed -n'))
  assert.ok(lesson.includes('данные-result') || lesson.includes('data-result'))
  assert.equal((lesson.match(/data-question=/g) || []).length, 3)
  const exam = read('/exams/exam-block-1.html')
  assert.equal((exam.match(/data-question=/g) || []).length, 10)
  assert.ok(exam.includes('Практическое задание'))
  assert.ok(exam.includes('Показать образец ответа'))
})

test('главная: прогресс, бейджи, тетрадь ошибок, экспорт/импорт', () => {
  const html = read('/index.html')
  for (const id of ['progress-summary', 'progress-details', 'badges', 'errors', 'export-progress', 'import-progress']) {
    assert.ok(html.includes(`id="${id}"`), `нет #${id}`)
  }
  assert.ok(html.includes('localStorage'))
  assert.ok(html.includes('Экспорт прогресса'))
})

test('логика прогресса: оценки, бейджи, ошибки, экспорт/импорт', () => {
  const store = new Map()
  const fakeWindow = {
    localStorage: {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => store.set(key, String(value)),
    },
  }
  const source = fs.readFileSync(path.join(ROOT, 'web/modules/progress.js'), 'utf8')
  new Function('window', source)(fakeWindow)
  const P = fakeWindow.SchoolProgress

  assert.deepEqual(P.gradeOfLesson(59), { grade: 2, label: 'Повторить', passed: false })
  assert.deepEqual(P.gradeOfLesson(60), { grade: 3, label: 'Зачёт', passed: true })
  assert.deepEqual(P.gradeOfLesson(90), { grade: 5, label: 'Отлично', passed: true })
  assert.deepEqual(P.gradeOfExam(69), { grade: 2, label: 'Пересдать', passed: false })
  assert.deepEqual(P.gradeOfExam(70), { grade: 3, label: 'Зачёт', passed: true })

  const wrong = { key: 'lesson-01-command:q1', lessonId: 'lesson-01-command', question: 'Вопрос', chosen: 'A', answer: 1, correctText: 'B', explain: 'так' }
  P.recordLesson('lesson-01-command', 67, [wrong], [])
  let state = P.load()
  assert.equal(state.lessons['lesson-01-command'].passed, true)
  assert.equal(state.lessons['lesson-01-command'].grade, 3)
  assert.ok(state.badges['first-lesson'])
  assert.ok(state.errors['lesson-01-command:q1'])

  P.recordLesson('lesson-01-command', 100, [], ['lesson-01-command:q1'])
  state = P.load()
  assert.equal(state.lessons['lesson-01-command'].best, 100)
  assert.equal(state.lessons['lesson-01-command'].attempts, 2)
  assert.equal(state.errors['lesson-01-command:q1'], undefined)

  P.recordExam('exam-block-1', 'block-1', 70, 70, 'block-1', [], [])
  state = P.load()
  assert.equal(state.exams['exam-block-1'].passed, true)
  assert.ok(state.badges['block-1'])
  assert.equal(P.levelOf(state, 6).n, 1)

  const exported = P.exportJson()
  const restored = P.importJson(exported)
  assert.equal(restored.lessons['lesson-01-command'].best, 100)
  assert.throws(() => P.importJson('{"version":2}'), /версия 1/)
})
