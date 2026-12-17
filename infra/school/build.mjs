#!/usr/bin/env node
/**
 * @file infra/school/build.mjs
 * @role Сборка «Школы ИТ Stratum» в статический сайт: уроки, экзамены, прогресс
 *       в браузере, PWA-манифест, service worker, хеши страниц и /versions.html.
 * @uses node:fs, node:path, node:crypto
 * @invariants Каждая страница получает <meta name="page-hash"> и хеш в подвале;
 *             хеш не зависит от версии, коммита и времени. Источник правды — content/.
 * @run SCHOOL_OUT=infra/school/html node infra/school/build.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const ROOT = path.dirname(fileURLToPath(import.meta.url))
const REPO = path.resolve(ROOT, '../..')
export const VERSION = '0.2.0'
const OUT = process.env.SCHOOL_OUT ? path.resolve(process.env.SCHOOL_OUT) : path.join(ROOT, 'html')
const COMMIT = process.env.SCHOOL_COMMIT || 'dev'
const PWA_ASSETS = path.join(REPO, 'infra/pwa/assets')

const PAGES = {
  index: '/index.html',
  program: '/program.html',
  english: '/english.html',
  glossary: '/glossary.html',
  versions: '/versions.html',
}

/** Экранирование HTML. */
function esc(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

/** Безопасно положить JSON внутрь <script type="application/json">. */
function jsonForHtml(value) {
  return JSON.stringify(value).replaceAll('<', '\\u003c')
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}

function validateSource(source, repoRoot, file) {
  if (!source || typeof source !== 'object') throw new Error(`${file}: источник должен быть объектом`)
  if (source.kind === 'repo') {
    if (typeof source.path !== 'string' || source.path.trim() === '' || path.isAbsolute(source.path)) {
      throw new Error(`${file}: repo-источник должен иметь относительный path`)
    }
    const resolved = path.resolve(repoRoot, source.path)
    if (resolved !== repoRoot && !resolved.startsWith(repoRoot + path.sep)) {
      throw new Error(`${file}: путь источника выходит за репозиторий: ${source.path}`)
    }
    let realRepo
    let realFile
    try {
      realRepo = fs.realpathSync(repoRoot)
      realFile = fs.realpathSync(resolved)
    } catch {
      throw new Error(`${file}: файл источника не найден: ${source.path}`)
    }
    if (realFile !== realRepo && !realFile.startsWith(realRepo + path.sep)) {
      throw new Error(`${file}: путь источника выходит за репозиторий: ${source.path}`)
    }
    if (!fs.statSync(realFile).isFile()) throw new Error(`${file}: источник не файл: ${source.path}`)
    return
  }
  if (source.kind === 'external') {
    if (typeof source.title !== 'string' || source.title.trim() === '') throw new Error(`${file}: у внешнего источника нужен title`)
    if (typeof source.url !== 'string' || !/^https:\/\//.test(source.url)) throw new Error(`${file}: внешний источник должен быть https-ссылкой`)
    if (typeof source.license !== 'string' || source.license.trim() === '') throw new Error(`${file}: у внешнего источника нужна лицензия`)
    if (typeof source.checked !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(source.checked)) {
      throw new Error(`${file}: у внешнего источника нужна дата checked в виде YYYY-MM-DD`)
    }
    return
  }
  throw new Error(`${file}: неизвестный вид источника ${source.kind}`)
}

/** Загрузить и проверить содержание курса. */
export function loadContent(root = ROOT) {
  const content = readJson(path.join(root, 'content/blocks.json'))
  if (!content.course || !Array.isArray(content.blocks)) {
    throw new Error('content/blocks.json: нужны course и blocks')
  }
  const repoRoot = path.resolve(root, '../..')
  const dictionary = readJson(path.join(repoRoot, 'infra/command-dictionary/dictionary.json'))
  const commandNames = dictionary.commands || {}

  const areasDoc = readJson(path.join(root, 'content/areas.json'))
  if (!Array.isArray(areasDoc.areas) || areasDoc.areas.length === 0) {
    throw new Error('content/areas.json: нужен непустой список areas')
  }
  const areas = new Map()
  for (const area of areasDoc.areas) {
    if (!area.id || !area.title || !area.description) throw new Error('areas: у области нужны id, title и description')
    if (areas.has(area.id)) throw new Error(`areas: повторяется id ${area.id}`)
    if (area.kind !== undefined && area.kind !== 'layer') throw new Error(`areas: неизвестный kind ${area.kind}`)
    areas.set(area.id, area)
  }

  const englishDoc = readJson(path.join(root, 'content/english.json'))
  if (!Array.isArray(englishDoc.words) || englishDoc.words.length === 0) {
    throw new Error('content/english.json: нужен непустой список words')
  }
  const english = new Map()
  for (const word of englishDoc.words) {
    for (const field of ['id', 'word', 'translation', 'phrase', 'phraseTranslation']) {
      if (typeof word[field] !== 'string' || word[field].trim() === '') {
        throw new Error(`english: у слова ${word.id || '?'} пустое поле ${field}`)
      }
    }
    if (english.has(word.id)) throw new Error(`english: повторяется id ${word.id}`)
    english.set(word.id, word)
  }

  const conceptsDoc = readJson(path.join(root, 'content/concepts.json'))
  if (!Array.isArray(conceptsDoc.concepts) || conceptsDoc.concepts.length === 0) {
    throw new Error('content/concepts.json: нужен непустой список concepts')
  }
  const concepts = new Map()
  for (const concept of conceptsDoc.concepts) {
    for (const field of ['id', 'term', 'plain']) {
      if (typeof concept[field] !== 'string' || concept[field].trim() === '') {
        throw new Error(`concepts: у понятия ${concept.id || '?'} пустое поле ${field}`)
      }
    }
    if (concepts.has(concept.id)) throw new Error(`concepts: повторяется id ${concept.id}`)
    concepts.set(concept.id, concept)
  }

  const lessons = new Map()
  const exams = new Map()
  const usedEnglish = new Map()
  const lessonDir = path.join(root, 'content/lessons')
  for (const file of fs.readdirSync(lessonDir).filter((name) => name.endsWith('.json')).sort()) {
    const lesson = readJson(path.join(lessonDir, file))
    if (!lesson.id || !lesson.title || !Array.isArray(lesson.quiz) || lesson.quiz.length === 0) {
      throw new Error(`${file}: у урока нужны id, title и непустой quiz`)
    }
    if (lessons.has(lesson.id)) throw new Error(`${file}: повторяется id урока ${lesson.id}`)
    if (!lesson.area || !areas.has(lesson.area)) throw new Error(`${file}: неизвестная область ${lesson.area}`)
    if (areas.get(lesson.area).kind === 'layer') throw new Error(`${file}: область ${lesson.area} — слой, а не область урока`)
    if (!lesson.english || !english.has(lesson.english)) throw new Error(`${file}: нет english-слова ${lesson.english}`)
    if (usedEnglish.has(lesson.english)) throw new Error(`${file}: слово ${lesson.english} уже используется в уроке ${usedEnglish.get(lesson.english)}`)
    usedEnglish.set(lesson.english, lesson.id)
    if (!Array.isArray(lesson.concepts) || lesson.concepts.length === 0) throw new Error(`${file}: нужен непустой concepts`)
    if (new Set(lesson.concepts).size !== lesson.concepts.length) throw new Error(`${file}: concepts повторяются`)
    for (const conceptId of lesson.concepts) {
      if (!concepts.has(conceptId)) throw new Error(`${file}: неизвестное понятие ${conceptId}`)
    }
    for (const field of ['what', 'risk', 'check', 'rollback']) {
      if (!lesson.security || typeof lesson.security[field] !== 'string' || lesson.security[field].trim() === '') {
        throw new Error(`${file}: в security пустое поле ${field}`)
      }
    }
    if (!Array.isArray(lesson.sources) || lesson.sources.length === 0) throw new Error(`${file}: нужен непустой sources`)
    for (const source of lesson.sources) validateSource(source, repoRoot, file)
    if (lesson.commands !== undefined) {
      if (!Array.isArray(lesson.commands)) throw new Error(`${file}: commands должен быть массивом`)
      for (const command of lesson.commands) {
        if (!Object.prototype.hasOwnProperty.call(commandNames, command)) throw new Error(`${file}: команды ${command} нет в общем словаре`)
      }
    }
    for (const question of lesson.quiz) {
      if (!question.id || !question.question || !Array.isArray(question.options) || question.options.length < 2) {
        throw new Error(`${lesson.id}/${question.id}: вопрос должен иметь id, текст и минимум 2 варианта`)
      }
      if (!Number.isInteger(question.answer) || question.answer < 0 || question.answer >= question.options.length) {
        throw new Error(`${lesson.id}/${question.id}: answer вне списка вариантов`)
      }
    }
    lessons.set(lesson.id, lesson)
  }

  for (const block of content.blocks) {
    if (!block.id || !block.title || !Array.isArray(block.lessons)) {
      throw new Error('блок должен иметь id, title и lessons')
    }
    if (!block.area || !areas.has(block.area)) throw new Error(`${block.id}: неизвестная область ${block.area}`)
    if (block.lessons.length < 2 || block.lessons.length > 3) {
      throw new Error(`${block.id}: в блоке должно быть 2–3 урока, сейчас ${block.lessons.length}`)
    }
    for (const lessonId of block.lessons) {
      if (!lessons.has(lessonId)) throw new Error(`${block.id}: урок ${lessonId} не найден`)
      if (lessons.get(lessonId).block !== block.id) {
        throw new Error(`${lessonId}: поле block не совпадает с блоком ${block.id}`)
      }
    }
    if (!block.exam) throw new Error(`${block.id}: не указан экзамен`)
    const examFile = path.join(root, 'content/exams', `${block.exam}.json`)
    if (!fs.existsSync(examFile)) throw new Error(`${block.id}: файл экзамена ${block.exam}.json не найден`)
    const exam = readJson(examFile)
    if (!exam.id || !exam.title || !Array.isArray(exam.questions) || exam.questions.length < 2) {
      throw new Error(`${block.exam}: экзамен должен иметь id, title и вопросы`)
    }
    if (exam.block !== block.id) throw new Error(`${exam.id}: block не совпадает с ${block.id}`)
    for (const question of exam.questions) {
      if (!question.id || !question.question || !Array.isArray(question.options) || question.options.length < 2) {
        throw new Error(`${exam.id}/${question.id}: некорректный вопрос`)
      }
      if (!Number.isInteger(question.answer) || question.answer < 0 || question.answer >= question.options.length) {
        throw new Error(`${exam.id}/${question.id}: answer вне списка вариантов`)
      }
    }
    if (exams.has(exam.id)) throw new Error(`${block.id}: повторяется id экзамена ${exam.id}`)
    exams.set(exam.id, exam)
  }
  for (const item of content.planned || []) {
    if (item.area && !areas.has(item.area)) throw new Error(`planned/${item.number}: неизвестная область ${item.area}`)
  }

  return { content, lessons, exams, areas, english, concepts }
}

function pageHash(html) {
  return crypto.createHash('sha256').update(html).digest('hex')
}

function navLink(href, label, active, pageId) {
  return `<a href="${href}"${active === pageId ? ' aria-current="page"' : ''}>${esc(label)}</a>`
}

/** Общий каркас страницы; хеш считается до подстановки версии/коммита. */
export function renderPage({ title, body, pageId, active, content, version = VERSION, commit = COMMIT }) {
  const template = `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} — ${esc(content.course.title)}</title>
<meta name="page-hash" content="__HASH__">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/assets/styles.css">
</head>
<body data-page="${esc(pageId)}">
<a class="skip-link" href="#main">К содержимому</a>
<header class="site-header"><div class="wrap">
<a class="brand" href="${PAGES.index}">${esc(content.course.title)}</a>
<nav class="nav" aria-label="Основная навигация">
${navLink(PAGES.index, 'Главная', active, 'index')}
${navLink(PAGES.program, 'Программа', active, 'program')}
${navLink(PAGES.english, 'Английский', active, 'english')}
${navLink(PAGES.glossary, 'Глоссарий', active, 'glossary')}
${navLink(PAGES.versions, 'Версии', active, 'versions')}
</nav>
</div></header>
<main class="page" id="main">
${body}
</main>
<footer class="site-footer"><div class="wrap">
Школа ИТ · версия <span data-field="version">__VERSION__</span> · коммит <span data-field="commit">__COMMIT__</span> · хеш <span data-field="hash">__HASH__</span> · <a href="${PAGES.versions}">версии страниц</a>
</div></footer>
<script src="/assets/school-data.js" defer></script>
<script src="/assets/progress.js" defer></script>
<script src="/assets/quiz.js" defer></script>
<script src="/assets/exam.js" defer></script>
<script src="/assets/app.js" defer></script>
</body>
</html>`
  const hash = pageHash(template)
  return template
    .replaceAll('__HASH__', hash)
    .replaceAll('__VERSION__', esc(version))
    .replaceAll('__COMMIT__', esc(commit))
}

function totalBlockCount(content) {
  return content.blocks.length + (content.planned || []).length
}

function preview(value, max = 76) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim()
  return text.length > max ? text.slice(0, max - 1) + '…' : text
}

function renderSections(lesson) {
  const parts = []
  ;(lesson.sections || []).forEach((section, index) => {
    parts.push(`<section><h2>${esc(section.heading)}</h2>`)
    for (const paragraph of section.paragraphs || []) parts.push(`<p>${esc(paragraph)}</p>`)
    if (Array.isArray(section.bullets) && section.bullets.length > 0) {
      parts.push('<ul>' + section.bullets.map((item) => `<li>${esc(item)}</li>`).join('') + '</ul>')
    }
    if (section.code) {
      const code = String(section.code)
      const firstLine = code.split('\n')[0]
      const more = code.includes('\n') ? ' …' : ''
      parts.push(`<details class="fold code-fold" data-persist="code-${esc(lesson.id)}-${index}"><summary>Код · ${esc(preview(firstLine + more))}</summary><pre><code>${esc(code)}</code></pre></details>`)
    }
    if (section.note) parts.push(`<p class="note">${esc(section.note)}</p>`)
    parts.push('</section>')
  })
  return parts.join('\n')
}

function renderEnglishFold(word, lessonId) {
  return `<details class="fold english-fold" data-persist="english-${esc(lessonId)}">
<summary>EN · <span lang="en">${esc(word.word)}</span> — ${esc(word.translation)}</summary>
<div class="fold-body">
<p><strong lang="en">${esc(word.word)}</strong> — ${esc(word.translation)}</p>
<p><em lang="en">${esc(word.phrase)}</em> — ${esc(word.phraseTranslation)}</p>
${word.note ? `<p class="meta">${esc(word.note)}</p>` : ''}
</div>
</details>`
}

function renderConceptsFold(concepts, lessonId) {
  const items = concepts.map((concept) => `<div class="concept">
<p class="concept-term"><strong>${esc(concept.term)}</strong></p>
<p>${esc(concept.plain)}</p>
${concept.example ? `<p class="meta">${esc(concept.example)}</p>` : ''}
${concept.code ? `<pre><code>${esc(concept.code)}</code></pre>` : ''}
</div>`).join('\n')
  return `<details class="fold concepts-fold" data-persist="concepts-${esc(lessonId)}">
<summary>Синтаксис · ${esc(preview(concepts.map((concept) => concept.term).join(', ')))}</summary>
<div class="fold-body">${items}</div>
</details>`
}

function renderSecurityFold(security, lessonId) {
  return `<details class="fold security-fold" data-persist="security-${esc(lessonId)}">
<summary>Безопасность · что я меняю</summary>
<div class="fold-body">
<ul class="facts">
<li><strong>Что меняю:</strong> ${esc(security.what)}</li>
<li><strong>Риск:</strong> ${esc(security.risk)}</li>
<li><strong>Проверка:</strong> ${esc(security.check)}</li>
<li><strong>Откат:</strong> ${esc(security.rollback)}</li>
</ul>
</div>
</details>`
}

function renderSourcesFold(sources, lessonId) {
  const items = sources.map((source) => {
    if (source.kind === 'repo') {
      const lines = source.lines ? ` (строки ${esc(source.lines)})` : ''
      return `<li><code>${esc(source.path)}</code>${lines}${source.note ? ` — ${esc(source.note)}` : ''}</li>`
    }
    return `<li><a href="${esc(source.url)}" target="_blank" rel="noopener noreferrer">${esc(source.title)}</a> <span class="meta">${esc(source.license)} · проверено ${esc(source.checked)}</span>${source.note ? `<br><span class="meta">${esc(source.note)}</span>` : ''}</li>`
  }).join('\n')
  return `<details class="fold sources-fold" data-persist="sources-${esc(lessonId)}">
<summary>Источники · ${sources.length}</summary>
<div class="fold-body"><ul>${items}</ul></div>
</details>`
}

function renderCommandsFold(commands, lessonId) {
  const links = commands.map((name) => `<a href="/glossary.html#cmd-${esc(name)}"><code>${esc(name)}</code></a>`).join(', ')
  return `<details class="fold commands-fold" data-persist="commands-${esc(lessonId)}">
<summary>Команды · ${esc(preview(commands.join(', ')))}</summary>
<div class="fold-body"><p>${links}</p><p class="meta">Пояснения — в общем глоссарии; здесь только ссылки, без дублирования текста.</p></div>
</details>`
}

function renderQuiz(lesson) {
  const questions = lesson.quiz.map((question, index) => `<li data-question="${esc(question.id)}">
<p><strong>${index + 1}.</strong> ${esc(question.question)}</p>
${question.options.map((option, optionIndex) => `<label><input type="radio" name="${esc(question.id)}" value="${optionIndex}"> ${esc(option)}</label>`).join('\n')}
</li>`).join('\n')
  return `<form class="quiz stack" data-quiz data-lesson-id="${esc(lesson.id)}">
<h2>Проверь себя</h2>
<ol class="questions">
${questions}
</ol>
<div class="row">
<button type="submit" class="btn">Проверить ответы</button>
<button type="button" class="btn secondary" data-retry hidden>Пройти ещё раз</button>
</div>
<div class="quiz-result" data-result hidden></div>
</form>
<script type="application/json" id="quiz-data">${jsonForHtml({ id: lesson.id, quiz: lesson.quiz })}</script>`
}

function renderLessonPage(lesson, block, next, content) {
  const source = `infra/school/content/lessons/${lesson.id}.json`
  const area = content.areas.get(lesson.area)
  const word = content.english.get(lesson.english)
  const concepts = lesson.concepts.map((id) => content.concepts.get(id))
  const commands = lesson.commands && lesson.commands.length > 0 ? renderCommandsFold(lesson.commands, lesson.id) : ''
  const body = `<nav class="meta" aria-label="Хлебные крошки"><a href="${PAGES.program}">Программа</a> / Блок ${block.number}: ${esc(block.title)} / Урок ${lesson.order ?? ''}</nav>
<article class="card lesson">
<h1>${esc(lesson.title)}</h1>
<p class="meta">Блок ${block.number} · Область: ${esc(area ? area.title : lesson.area)} · ${esc(lesson.minutes ? lesson.minutes + ' минут' : 'урок')}</p>
<p class="lead">${esc(lesson.summary)}</p>
${renderEnglishFold(word, lesson.id)}
${renderConceptsFold(concepts, lesson.id)}
${renderSections(lesson)}
${commands}
${renderSecurityFold(lesson.security, lesson.id)}
${renderSourcesFold(lesson.sources, lesson.id)}
${renderQuiz(lesson)}
<div class="row" style="margin-top:16px">
${next ? `<a class="btn" href="${esc(next.href)}">Далее: ${esc(next.title)}</a>` : ''}
<a class="btn secondary" href="${PAGES.program}">К программе</a>
</div>
</article>`
  return {
    url: `/lessons/${lesson.id}.html`,
    title: lesson.title,
    source,
    pageId: 'lesson',
    active: '',
    body,
  }
}

function renderExamPage(exam, block, content) {
  const questions = exam.questions.map((question, index) => `<li data-question="${esc(question.id)}">
<p><strong>${index + 1}.</strong> ${esc(question.question)}</p>
${question.options.map((option, optionIndex) => `<label><input type="radio" name="${esc(question.id)}" value="${optionIndex}"> ${esc(option)}</label>`).join('\n')}
</li>`).join('\n')
  const practical = exam.practical
    ? `<div class="exam-practical">
<h2>Практическое задание</h2>
<p>${esc(exam.practical.task)}</p>
<details><summary>Показать образец ответа</summary><p>${esc(exam.practical.answer)}</p></details>
</div>`
    : ''
  const body = `<nav class="meta" aria-label="Хлебные крошки"><a href="${PAGES.program}">Программа</a> / Блок ${block.number}: ${esc(block.title)} / Экзамен</nav>
<article class="card lesson">
<h1>${esc(exam.title)}</h1>
<p class="meta">Порог сдачи: ${esc(exam.passPercent || 70)}%. Лучший результат сохраняется; пересдача разрешена.</p>
${practical}
<form class="exam stack" data-exam data-exam-id="${esc(exam.id)}">
<h2>Вопросы</h2>
<ol class="questions">
${questions}
</ol>
<div class="row">
<button type="submit" class="btn">Сдать экзамен</button>
<button type="button" class="btn secondary" data-retry hidden>Пересдать</button>
</div>
<div class="quiz-result" data-result hidden></div>
</form>
<div class="row" style="margin-top:16px"><a class="btn secondary" href="${PAGES.program}">К программе</a></div>
</article>
<script type="application/json" id="exam-data">${jsonForHtml({
    id: exam.id,
    block: exam.block,
    passPercent: exam.passPercent || 70,
    badge: exam.badge,
    questions: exam.questions,
  })}</script>`
  return {
    url: `/exams/${exam.id}.html`,
    title: exam.title,
    source: `infra/school/content/exams/${exam.id}.json`,
    pageId: 'exam',
    active: '',
    body,
  }
}

function renderProgramPage(content) {
  const areaName = (id) => (content.areas.get(id) ? content.areas.get(id).title : id)
  const blockCards = content.blocks.map((block) => {
    const lessons = block.lessons.map((lessonId, index) => {
      const lesson = content.lessons.get(lessonId)
      return `<li><a href="/lessons/${esc(lessonId)}.html">Урок ${index + 1}: ${esc(lesson.title)}</a> <span class="meta">${esc(lesson.minutes || '')} мин</span></li>`
    }).join('\n')
    return `<div class="card">
<h2>Блок ${block.number}: ${esc(block.title)}</h2>
<p class="meta">Область: ${esc(areaName(block.area))}</p>
<p>${esc(block.goal || '')}</p>
<ul>${lessons}</ul>
<p><a class="btn small" href="/exams/${esc(block.exam)}.html">Экзамен блока ${block.number}</a> <span class="meta">бейдж: ${esc(block.badge ? block.badge.title : '—')}</span></p>
</div>`
  }).join('\n')
  const planned = (content.planned || []).map((item) => `<li>Блок ${esc(item.number)}: ${esc(item.title)} <span class="meta">— ${esc(item.status)}${item.area ? ` · область: ${esc(areaName(item.area))}` : ''}</span></li>`).join('\n')
  const areas = [...content.areas.values()]
  const areaRows = areas.filter((area) => area.kind !== 'layer').map((area) => {
    const lessons = [...content.lessons.values()].filter((lesson) => lesson.area === area.id).sort((a, b) => (a.order || 0) - (b.order || 0))
    const lessonText = lessons.length
      ? 'уроки: ' + lessons.map((lesson) => `<a href="/lessons/${esc(lesson.id)}.html">${esc(lesson.title)}</a>`).join(', ')
      : 'уроки появятся позже'
    return `<li><strong>${esc(area.title)}</strong> — ${esc(area.description)}<br><span class="meta">${lessonText}</span></li>`
  }).join('\n')
  const layerRows = areas.filter((area) => area.kind === 'layer').map((area) => `<li><strong>${esc(area.title)}</strong> — ${esc(area.description)}</li>`).join('\n')
  const totalBlocks = totalBlockCount(content)
  const body = `<h1>Программа обучения</h1>
<p class="lead">${esc(content.course.subtitle || '')}</p>
<div class="stack">
<div class="card">
<h2>Области</h2>
<p class="note">Области помогают находить темы и видеть, куда движется курс. Сквозные слои есть в каждой карточке.</p>
<ul class="areas">${areaRows}</ul>
<h3>Сквозные слои</h3>
<ul>${layerRows}</ul>
</div>
${blockCards}
<div class="card">
<h2>Дальше по курсу</h2>
<ul>${planned}</ul>
</div>
<div class="card">
<h2>Как ставится оценка</h2>
<table>
<tr><th>Оценка</th><th>Урок</th><th>Экзамен</th></tr>
<tr><td>5 «Отлично»</td><td>90–100%</td><td>90–100%</td></tr>
<tr><td>4 «Хорошо»</td><td>75–89%</td><td>75–89%</td></tr>
<tr><td>3 «Зачёт»</td><td>60–74% (порог урока — 60%)</td><td>70–74% (порог экзамена — 70%)</td></tr>
<tr><td>2 «Повторить»</td><td>&lt;60%</td><td>&lt;70% («Пересдать»)</td></tr>
</table>
<p class="note">Урок засчитывается с 60%, экзамен блока — с 70%. Пересдача разрешена, лучший результат сохраняется. Бейдж блока выдаётся после сдачи экзамена.</p>
</div>
<div class="card">
<h2>Уровни и сертификат</h2>
<ul>
<li>0 «Новичок» — пока нет сданных экзаменов.</li>
<li>1 «Ученик» — сдан 1 экзамен блока.</li>
<li>2 «Практик» — сдано 3 блока.</li>
<li>3 «Инженер» — сдано 5 блоков.</li>
<li>4 «Наставник» — все блоки и итоговый экзамен.</li>
</ul>
<p class="note">Сейчас в школе ${content.blocks.length} из ${totalBlocks} блоков. Итоговый экзамен и сертификат появятся после блоков 2–${totalBlocks}; это будет самоаттестация, а не государственный документ.</p>
</div>
</div>`
  return {
    url: PAGES.program,
    title: 'Программа обучения',
    source: 'infra/school/content/blocks.json',
    pageId: 'program',
    active: 'program',
    body,
  }
}

function renderIndexPage(content) {
  const totalBlocks = totalBlockCount(content)
  const body = `<article class="card stack">
<h1>${esc(content.course.title)}</h1>
<p class="lead">${esc(content.course.subtitle || '')}</p>
<p>Школа для себя: уроки, вопросы, оценки, бейджи и прогресс — без ИИ. Учимся на реальных командах из нашего проекта; в каждой карточке есть английское слово и мини-блок синтаксиса. Итоговый экзамен и сертификат — после блоков 2–${totalBlocks}.</p>
<div id="progress-summary"></div>
<div class="row">
<a id="continue-link" class="btn" href="/lessons/${esc(content.blocks[0].lessons[0])}.html">Начать</a>
<a class="btn secondary" href="${PAGES.program}">Программа</a>
</div>
</article>
<article class="card stack">
<h2>Мой прогресс</h2>
<div id="progress-details"></div>
<h2>Бейджи</h2>
<div id="badges" class="badge-grid"></div>
<div class="row" style="margin-top:12px">
<button id="export-progress" type="button" class="btn secondary small">Экспорт прогресса</button>
<label class="btn secondary small">Импорт прогресса<input id="import-progress" type="file" accept="application/json" hidden></label>
</div>
<p id="import-message" class="meta" role="status"></p>
<p class="note">Прогресс хранится только в этом браузере (localStorage). Чтобы не потерять его при очистке браузера или перенести на другое устройство — сохрани экспорт и импортируй файл.</p>
</article>
<article class="card">
<h2>Тетрадь ошибок</h2>
<p class="meta">Неверные ответы собираются сюда, а правильные — убираются после пересдачи.</p>
<div id="errors"></div>
</article>`
  return {
    url: PAGES.index,
    title: 'Главная',
    source: 'infra/school/build.mjs',
    pageId: 'index',
    active: 'index',
    body,
  }
}

function renderGlossaryPage(content) {
  const dictionary = JSON.parse(fs.readFileSync(path.join(ROOT, '../command-dictionary/dictionary.json'), 'utf8'))
  const operators = Object.entries(dictionary.operators || {}).map(([op, info]) => `<li><code>${esc(op)}</code> — <strong>${esc(info.title)}</strong>: ${esc(info.text)}</li>`).join('\n')
  const commands = Object.entries(dictionary.commands || {}).sort(([a], [b]) => a.localeCompare(b)).map(([name, info]) => {
    const flags = Object.entries(info.flags || {}).map(([flag, flagText]) => `<li><code>${esc(flag)}</code> — ${esc(flagText)}</li>`).join('\n')
    return `<div class="card" id="cmd-${esc(name)}"><h2><code>${esc(name)}</code> — ${esc(info.title)}</h2><p>${esc(info.text)}</p>${flags ? `<ul>${flags}</ul>` : ''}</div>`
  }).join('\n')
  const body = `<h1>Глоссарий команд</h1>
<p class="lead">Тот же словарь, что объясняет команды в окне одобрения: ${Object.keys(dictionary.commands || {}).length} команд и ${Object.keys(dictionary.operators || {}).length} операторов.</p>
<div class="card"><h2>Операторы</h2><ul>${operators}</ul></div>
${commands}
<p class="note">Словарь — эвристика: он помогает читать команды, но не заменяет проверку. Исходник — <code>infra/command-dictionary/dictionary.json</code>; окно одобрения использует его через <code>@stratum/control</code>.</p>`
  return { url: PAGES.glossary, title: 'Глоссарий команд', source: 'infra/command-dictionary/dictionary.json', pageId: 'glossary', active: 'glossary', body }
}

function renderEnglishPage(content) {
  const words = [...content.english.values()].sort((a, b) => a.word.localeCompare(b.word))
  const cards = words.map((word) => {
    const lessons = [...content.lessons.values()]
      .filter((lesson) => lesson.english === word.id)
      .sort((a, b) => (a.order || 0) - (b.order || 0))
    const used = lessons.length
      ? lessons.map((lesson) => `<a href="/lessons/${esc(lesson.id)}.html">${esc(lesson.title)}</a>`).join(', ')
      : 'пока не встречается в уроках'
    return `<div class="card english-card" id="en-${esc(word.id)}">
<h2><code lang="en">${esc(word.word)}</code> — ${esc(word.translation)}</h2>
<p><em lang="en">${esc(word.phrase)}</em> — ${esc(word.phraseTranslation)}</p>
${word.note ? `<p class="meta">${esc(word.note)}</p>` : ''}
<p class="meta">Встречается: ${used}</p>
</div>`
  }).join('\n')
  const body = `<h1>Английский для кода</h1>
<p class="lead">Одно слово и одна фраза с переводом в каждой карточке. Это английский для чтения кода и документации: слова подобраны по темам уроков.</p>
${cards}
<p class="note">Банк слов — <code>infra/school/content/english.json</code>. В уроке указывается ссылка на слово; перевод и фраза не дублируются в тексте урока. Свёрнутые блоки в карточках запоминают открытое состояние в этом браузере.</p>`
  return {
    url: PAGES.english,
    title: 'Английский',
    source: 'infra/school/content/english.json',
    pageId: 'english',
    active: 'english',
    body,
  }
}

function renderVersionsPage(content, entries) {
  const rows = entries.map((page) => `<tr>
<td><a href="${esc(page.url)}">${esc(page.title)}</a></td>
<td>${esc(page.version)}</td>
<td><code>${esc(page.commit)}</code></td>
<td><code>${esc(page.hash)}</code></td>
<td>${esc(page.source)}</td>
</tr>`).join('\n')
  const body = `<h1>Версии страниц</h1>
<p class="meta">Хеш считается от содержимого страницы; версия и коммит в расчёт не входят. Страница «Версии» себя в список не включает.</p>
<div class="card">
<table>
<thead><tr><th>Страница</th><th>Версия</th><th>Коммит</th><th>Хеш</th><th>Источник</th></tr></thead>
<tbody>
${rows}
</tbody>
</table>
</div>`
  return {
    url: PAGES.versions,
    title: 'Версии',
    source: 'infra/school/build.mjs',
    pageId: 'versions',
    active: 'versions',
    body,
  }
}

function buildSchoolData(content) {
  const blocks = content.blocks.map((block) => ({
    id: block.id,
    number: block.number,
    title: block.title,
    goal: block.goal,
    badge: block.badge,
    lessons: block.lessons.map((lessonId) => {
      const lesson = content.lessons.get(lessonId)
      return {
        id: lesson.id,
        title: lesson.title,
        minutes: lesson.minutes,
        href: `/lessons/${lesson.id}.html`,
      }
    }),
    exam: {
      id: block.exam,
      title: content.exams.get(block.exam).title,
      href: `/exams/${block.exam}.html`,
      passPercent: content.exams.get(block.exam).passPercent || 70,
    },
  }))
  return {
    course: content.course,
    blocks,
    totalBlocks: blocks.length + (content.planned || []).length,
    planned: content.planned || [],
    badges: content.badges || [],
  }
}

function buildServiceWorker(assetUrls, version, cacheTag) {
  return `/* Сгенерировано infra/school/build.mjs; версия и отпечаток ассетов в имени кэша. */
const CACHE = 'school-${version}-${cacheTag}';
const ASSETS = ${JSON.stringify(assetUrls, null, 2)};

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== location.origin) return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(() => caches.match(event.request).then((cached) => {
        if (cached) return cached;
        return event.request.mode === 'navigate' ? caches.match('/index.html') : undefined;
      })),
  );
});
`
}

/** Собрать сайт в OUT; вернуть список страниц для проверок. */
export function build({ outDir = OUT, version = VERSION, commit = COMMIT } = {}) {
  const content = loadContent()
  const course = { ...content.content, lessons: content.lessons, exams: content.exams, areas: content.areas, english: content.english, concepts: content.concepts }
  fs.rmSync(outDir, { recursive: true, force: true })
  fs.mkdirSync(path.join(outDir, 'assets'), { recursive: true })
  fs.mkdirSync(path.join(outDir, 'lessons'), { recursive: true })
  fs.mkdirSync(path.join(outDir, 'exams'), { recursive: true })

  const defs = []
  defs.push(renderIndexPage(course))
  defs.push(renderProgramPage(course))
  defs.push(renderEnglishPage(course))
  defs.push(renderGlossaryPage(course))
  for (const block of content.content.blocks) {
    for (let i = 0; i < block.lessons.length; i++) {
      const lessonId = block.lessons[i]
      const lesson = content.lessons.get(lessonId)
      let next = null
      if (i + 1 < block.lessons.length) {
        const nextLesson = content.lessons.get(block.lessons[i + 1])
        next = { href: `/lessons/${nextLesson.id}.html`, title: nextLesson.title }
      } else {
        const exam = content.exams.get(block.exam)
        next = { href: `/exams/${exam.id}.html`, title: exam.title }
      }
      defs.push(renderLessonPage(lesson, block, next, course))
    }
    const exam = content.exams.get(block.exam)
    defs.push(renderExamPage(exam, block, course))
  }

  const pages = []
  const writePage = (def) => {
    const html = renderPage({
      title: def.title,
      body: def.body,
      pageId: def.pageId,
      active: def.active,
      content: course,
      version,
      commit,
    })
    const file = path.join(outDir, def.url)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, html)
    const hash = /<meta name="page-hash" content="([^"]+)">/.exec(html)?.[1]
    if (!hash) throw new Error(`нет page-hash у ${def.url}`)
    pages.push({ url: def.url, title: def.title, source: def.source, version, commit, hash })
  }
  for (const def of defs) writePage(def)

  // Ассеты.
  fs.copyFileSync(path.join(ROOT, 'web/styles.css'), path.join(outDir, 'assets/styles.css'))
  for (const file of ['progress.js', 'quiz.js', 'exam.js', 'app.js']) {
    fs.copyFileSync(path.join(ROOT, 'web/modules', file), path.join(outDir, 'assets', file))
  }
  fs.writeFileSync(path.join(outDir, 'assets/school-data.js'), `window.SCHOOL = ${JSON.stringify(buildSchoolData(course), null, 2)};\n`)

  const iconSources = ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'favicon.svg']
  for (const icon of iconSources) {
    const source = path.join(PWA_ASSETS, icon)
    if (fs.existsSync(source)) fs.copyFileSync(source, path.join(outDir, 'assets', icon))
  }
  fs.writeFileSync(path.join(outDir, 'manifest.webmanifest'), JSON.stringify({
    name: content.content.course.title,
    short_name: 'Школа ИТ',
    description: content.content.course.subtitle,
    lang: 'ru',
    start_url: '/index.html',
    scope: '/',
    display: 'standalone',
    background_color: '#f6f7f9',
    theme_color: '#0f766e',
    icons: [
      { src: '/assets/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/assets/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/assets/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }, null, 2) + '\n')

  const versions = renderVersionsPage(course, pages)
  const versionsHtml = renderPage({
    title: versions.title, body: versions.body, pageId: 'versions', active: 'versions', content: course, version, commit,
  })
  fs.writeFileSync(path.join(outDir, versions.url), versionsHtml)
  const versionsHash = /<meta name="page-hash" content="([^"]+)">/.exec(versionsHtml)?.[1]

  const assetUrls = [
    ...pages.map((page) => page.url),
    versions.url,
    '/assets/styles.css',
    '/assets/school-data.js',
    '/assets/progress.js',
    '/assets/quiz.js',
    '/assets/exam.js',
    '/assets/app.js',
    '/assets/icon-192.png',
    '/assets/icon-512.png',
    '/assets/icon-maskable-512.png',
    '/assets/favicon.svg',
    '/manifest.webmanifest',
  ]
  const assetDigest = crypto.createHash('sha256')
  for (const file of ['assets/styles.css', 'assets/school-data.js', 'assets/progress.js', 'assets/quiz.js', 'assets/exam.js', 'assets/app.js']) {
    assetDigest.update(fs.readFileSync(path.join(outDir, file)))
  }
  const cacheTag = assetDigest.digest('hex').slice(0, 8)
  fs.writeFileSync(path.join(outDir, 'sw.js'), buildServiceWorker(assetUrls, version, cacheTag))

  return { pages, versionsHash, outDir }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isMain) {
  const result = build({ outDir: OUT, version: VERSION, commit: COMMIT })
  console.log(`школа собрана: ${result.pages.length} страниц + версии в ${path.relative(process.cwd(), result.outDir)}`)
  console.log(`версия ${VERSION}, коммит ${COMMIT}, хеш версий ${result.versionsHash.slice(0, 12)}…`)
}
