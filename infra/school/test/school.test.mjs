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
    '/english.html',
    '/lessons/lesson-01-command.html',
    '/lessons/lesson-02-streams.html',
    '/lessons/lesson-03-approval.html',
    '/exams/exam-block-1.html',
    '/versions.html',
    '/glossary.html',
  ]) {
    assert.ok(fs.existsSync(path.join(outDir, url.replace(/^\//, ''))), `нет ${url}`)
  }
  const data = loadContent()
  assert.equal(data.lessons.size, 3)
  assert.equal(data.exams.get('exam-block-1').questions.length, 10)
  assert.equal(data.english.size, 3)
  assert.equal(new Set([...data.lessons.values()].map((lesson) => lesson.english)).size, data.lessons.size)
  assert.ok(data.areas.size >= 9)
  assert.ok(data.concepts.size >= 8)
  for (const lesson of data.lessons.values()) {
    assert.ok(data.areas.has(lesson.area), `${lesson.id}: область`)
    assert.ok(data.english.has(lesson.english), `${lesson.id}: английское слово`)
    assert.ok(lesson.concepts.length > 0, `${lesson.id}: понятия`)
    assert.ok(lesson.sources.length > 0, `${lesson.id}: источники`)
    assert.ok(lesson.security && lesson.security.rollback, `${lesson.id}: безопасность`)
  }
})

test('каждая страница имеет page-hash, и хеш сходится с содержимым', () => {
  for (const url of ['/index.html', '/program.html', '/english.html', '/lessons/lesson-01-command.html', '/exams/exam-block-1.html']) {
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
  for (const url of ['/index.html', '/program.html', '/english.html', '/lessons/lesson-01-command.html', '/exams/exam-block-1.html']) {
    const html = read(url)
    const hash = /<meta name="page-hash" content="([a-f0-9]{64})">/.exec(html)[1]
    assert.ok(versions.includes(url), `в версиях нет ${url}`)
    assert.ok(versions.includes(hash), `в версиях нет хеша ${url}`)
  }
})

test('внутренние ссылки и ассеты существуют в сборке', () => {
  const files = [
    '/index.html', '/program.html', '/english.html', '/lessons/lesson-01-command.html',
    '/lessons/lesson-02-streams.html', '/lessons/lesson-03-approval.html',
    '/exams/exam-block-1.html', '/versions.html', '/glossary.html',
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
  assert.ok(new RegExp(`school-${VERSION}-[a-f0-9]{8}`).test(sw), 'в sw.js нет версии и отпечатка ассетов')
  assert.ok(sw.includes('/lessons/lesson-01-command.html'), 'в sw.js нет страниц для офлайна')
  assert.ok(sw.includes('/english.html'), 'в sw.js нет страницы английского')
  assert.ok(sw.indexOf('fetch(event.request)') < sw.indexOf('caches.match(event.request)'), 'сеть должна быть раньше кэша')
})

test('глоссарий строится из общего словаря', () => {
  const html = read('/glossary.html')
  assert.match(html, /Глоссарий команд/)
  assert.match(html, /<code>sed<\/code>/)
  assert.match(html, /конвейер/)
  assert.match(read('/index.html'), /href="\/glossary\.html"/)
  assert.match(html, /id="cmd-sed"/)
  assert.match(read('/index.html'), /href="\/english\.html"/)
})

test('урок: вопросы, разбор и кнопка проверки; экзамен: 10 вопросов и практика', () => {
  const lesson = read('/lessons/lesson-01-command.html')
  assert.ok(lesson.includes('Проверь себя'))
  assert.ok(lesson.includes('sed -n'))
  assert.ok(lesson.includes('данные-result') || lesson.includes('data-result'))
  assert.equal((lesson.match(/data-question=/g) || []).length, 3)
  assert.ok(lesson.includes('class="fold english-fold"'))
  assert.ok(lesson.includes('EN · <span lang="en">execute</span> — выполнять, запускать'))
  assert.ok(lesson.includes('class="fold concepts-fold"'))
  assert.ok(lesson.includes('class="fold code-fold"'))
  assert.ok(lesson.includes('class="fold security-fold"'))
  assert.ok(lesson.includes('class="fold sources-fold"'))
  assert.ok(lesson.includes('/glossary.html#cmd-sed'))
  assert.ok(lesson.includes('data-persist="english-lesson-01-command"'))
  assert.ok(lesson.includes('data-persist="code-lesson-01-command-'))
  const exam = read('/exams/exam-block-1.html')
  assert.equal((exam.match(/data-question=/g) || []).length, 10)
  assert.ok(exam.includes('Практическое задание'))
  assert.ok(exam.includes('Показать образец ответа'))
})

test('английский и области: страница слов, подписи и программа', () => {
  const english = read('/english.html')
  assert.match(english, /Английский для кода/)
  assert.match(english, /execute/)
  assert.match(english, /execute the command/)
  assert.match(english, /выполнить команду/)
  assert.match(english, /href="\/lessons\/lesson-01-command\.html"/)
  const program = read('/program.html')
  const data = loadContent()
  const totalBlocks = data.content.blocks.length + (data.content.planned || []).length
  for (const text of ['Области', 'Терминал и ОС', 'Программирование и синтаксис', 'Сквозные слои', 'Безопасность', `1 из ${totalBlocks}`]) {
    assert.ok(program.includes(text), `в программе нет «${text}»`)
  }
  const lesson = read('/lessons/lesson-02-streams.html')
  assert.ok(lesson.includes('EN · <span lang="en">redirect</span> — перенаправлять'))
  assert.ok(lesson.includes('Синтаксис · Конвейер — цепочка команд, Перенаправление — замена адреса потока'))
  for (const id of ['lesson-01-command', 'lesson-02-streams', 'lesson-03-approval']) {
    const page = read(`/lessons/${id}.html`)
    assert.ok(page.includes('class="fold code-fold"'), `${id}: свёрнутый код`)
    assert.ok(page.includes('lang="en"'), `${id}: язык английского`)
  }
  const firstLesson = read('/lessons/lesson-01-command.html')
  assert.ok(firstLesson.includes('class="skip-link"'))
  assert.ok(firstLesson.includes('aria-label="Основная навигация"'))
  assert.ok(firstLesson.includes('aria-label="Хлебные крошки"'))
  const app = read('/assets/app.js')
  assert.ok(app.includes('initFolds'))
  assert.ok(app.includes('details[data-persist]'))
  assert.ok(app.includes('stratum-school-fold-v1:'))
})

test('сборка отклоняет битые правила содержания', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'school-bad-'))
  try {
    const cases = [
      ['неизвестная область', (lesson) => { delete lesson.area }, /неизвестная область/],
      ['унаследованная команда', (lesson) => { lesson.commands = ['constructor'] }, /команды constructor нет/],
      ['повтор английского слова', (lesson) => { lesson.english = 'redirect' }, /уже используется/],
      ['источник вне репозитория', (lesson) => { lesson.sources = [{ kind: 'repo', path: '../outside.txt' }] }, /выходит за репозиторий/],
    ]
    for (const [name, mutate, pattern] of cases) {
      const tmp = fs.mkdtempSync(path.join(base, 'case-'))
      const school = path.join(tmp, 'infra/school')
      fs.mkdirSync(path.join(school, 'content'), { recursive: true })
      fs.cpSync(path.join(ROOT, 'content'), path.join(school, 'content'), { recursive: true })
      fs.mkdirSync(path.join(tmp, 'infra/command-dictionary'), { recursive: true })
      fs.copyFileSync(path.join(ROOT, '../command-dictionary/dictionary.json'), path.join(tmp, 'infra/command-dictionary/dictionary.json'))
      fs.mkdirSync(path.join(tmp, 'infra/dsh-control/docs'), { recursive: true })
      fs.writeFileSync(path.join(tmp, 'infra/dsh-control/docs/DETAIL.md'), '')
      fs.mkdirSync(path.join(tmp, 'docs'), { recursive: true })
      fs.writeFileSync(path.join(tmp, 'docs/school-schedule.md'), '')
      const file = path.join(school, 'content/lessons/lesson-01-command.json')
      const lesson = JSON.parse(fs.readFileSync(file, 'utf8'))
      mutate(lesson)
      fs.writeFileSync(file, JSON.stringify(lesson))
      assert.throws(() => loadContent(school), pattern, name)
    }
  } finally {
    fs.rmSync(base, { recursive: true, force: true })
  }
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

test('прогресс: лучшая оценка, пересдача и интервалы повторения', () => {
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
  const wrong = { key: 'l1:q1', lessonId: 'l1', question: 'Вопрос', chosen: 'A', answer: 1, correctText: 'B', explain: 'так' }

  P.recordLesson('l1', 67, [wrong], [])
  let state = P.load()
  assert.equal(state.errors['l1:q1'].stage, 0)
  const dueIn = new Date(state.errors['l1:q1'].reviewAt).getTime() - Date.now()
  assert.ok(dueIn > 20 * 3600 * 1000 && dueIn <= 25 * 3600 * 1000, 'первое повторение — через сутки')

  const low = P.recordLesson('l1', 0, [wrong], [])
  assert.equal(low.grade.grade, 2, 'текущая попытка получает свою оценку')
  state = P.load()
  assert.equal(state.lessons.l1.best, 67)
  assert.equal(state.lessons.l1.grade, 3, 'в прогрессе хранится оценка за лучший результат')
  assert.equal(state.lessons.l1.passed, true)
  assert.equal(state.errors['l1:q1'].stage, 1, 'повторная ошибка откладывает повтор на 3 дня')

  P.recordLesson('l1', 100, [], ['l1:q1'])
  state = P.load()
  assert.equal(state.lessons.l1.best, 100)
  assert.equal(state.lessons.l1.grade, 5)
  assert.equal(state.lessons.l1.attempts, 3)
  assert.equal(state.errors['l1:q1'], undefined)

  P.recordExam('e1', 'b1', 70, 70, 'b1', [], [])
  const fail = P.recordExam('e1', 'b1', 0, 70, 'b1', [], [])
  assert.equal(fail.passed, false)
  assert.equal(fail.bestPassed, true)
  state = P.load()
  assert.equal(state.exams.e1.best, 70)
  assert.equal(state.exams.e1.grade, 3)
  assert.equal(state.exams.e1.passed, true)
  assert.ok(state.badges.b1)
})
