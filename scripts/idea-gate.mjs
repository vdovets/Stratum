#!/usr/bin/env node
// R-28 «Экспертный шлюз хотелок»: детерминированный уровень риска и шаблон
// заключения. Агент может только повысить уровень, понизить — нельзя.
//
//   node scripts/idea-gate.mjs --wish "..." [--tier T1|T2|T3] [--write] [--slug name] [--dir docs/decisions]
//   node scripts/idea-gate.mjs --check-file docs/decisions/2026-12-18-example.md
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

export const TIERS = ['T1', 'T2', 'T3']

const rx = (stems) => new RegExp(String.raw`(?<![\p{L}\p{N}])(?:${stems})(?![\p{L}\p{N}])`, 'iu')
const T3_TRIGGERS = [
  ['прод/деплой/релиз', rx(String.raw`прод|продакш\p{L}*|production\p{L}*|prod|боев\p{L}*|деплой\p{L}*|выклад\p{L}*|релиз\p{L}*|deploy\p{L}*|release\p{L}*`)],
  ['сеть/прокси/DNS', rx(String.raw`сет\p{L}*|network\p{L}*|подсет\p{L}*|subnet\p{L}*|dns|ip|proxy|прокси|nginx|caddy|firewall|ufw|порт(?:ы|а|ов|у|ом|е|ами|ах)?|ports?|маршрут\p{L}*|gateway|шлюз|vpn|трафик\p{L}*`)],
  ['доступ/секреты/безопасность', rx(String.raw`секрет\p{L}*|secret\p{L}*|токен\p{L}*|token\p{L}*|парол\p{L}*|password\p{L}*|ключ(?:и|а|ей|ам|ами|ах|ом|у|е)?|key|auth\p{L}*|авториз\p{L}*|доступ(?:а|у|ом|е|ы|ов|ам|ами|ах)?|permission\p{L}*|прав[ао](?:м|ми|х)?|docker\.sock|privileged|cap_add|ssh|сертификат\p{L}*|cert\p{L}*|ssl|tls|шифр\p{L}*|firewall`)],
  ['данные/бэкап/необратимое', rx(String.raw`данн\p{L}*|data|том(?:а|у|ом|е|ы|ов|ам|ами|ах)?|volume\p{L}*|бэкап\p{L}*|backup\p{L}*|restore|восстанов\p{L}*|бд|database|postgres\p{L}*|redis|minio|миграц\p{L}*|migrat\p{L}*|удал\p{L}*|delete\p{L}*|drop|truncate|перезапис\p{L}*|overwrite\p{L}*`)],
  ['обновление/архитектура/правила/цена', rx(String.raw`обнов\p{L}*\s+(?:верси|образ|плагин|контейнер|стек|пакет|зависимост|правил|модел|систем|софт|докер|docker|баз|бд|данн)\p{L}*|обновлени\p{L}*\s+(?:верси|образ|плагин|контейнер|стек|пакет|зависимост|правил|модел|систем|софт|докер|docker|баз|бд|данн)\p{L}*|upgrade\p{L}*|update\p{L}*|верси\p{L}*|version\p{L}*|major|мажор\p{L}*|плагин\p{L}*|plugin\p{L}*|образ(?:ы|а|ов|ам|ами|ах|ом|у|е)?|image\p{L}*|контейнер\p{L}*|container\p{L}*|compose|стек(?:и|а|ов|ам|ами|ах|ом|у|е)?|stack\p{L}*|архитектур\p{L}*|architecture|глобальн\p{L}*|правил(?:о|а|у|ом|е|ам|ами|ах)?|rules?|agents|prompt\p{L}*|промпт\p{L}*|контекст\p{L}*|модел\p{L}*|model\p{L}*|квот\p{L}*|quota\p{L}*|бюджет\p{L}*|budget\p{L}*|оплат\p{L}*|payment\p{L}*|стоимост\p{L}*|cost\p{L}*`)],
  ['рестарт/откат/доступность', rx(String.raw`рестарт\p{L}*|restart\p{L}*|откат\p{L}*|rollback\p{L}*|останов\p{L}*|stop\p{L}*|убить|kill\p{L}*`)],
]

const T1_SAFE = rx(String.raw`опечатк\p{L}*|typo\p{L}*|переимен\p{L}*|rename\p{L}*|текст(?:а|у|ом|е|ы|ов|ам|ами|ах)?|подпис(?:ь|и|ью|ей)|заголов\p{L}*|документац\p{L}*|readme|комментар\p{L}*|форматир\p{L}*|format\p{L}*|ссылк(?:а|у|и|ой|е|ам|ами|ах)?|link\p{L}*`)
const T2_WORK = rx(String.raw`код\p{L}*|code\p{L}*|логик\p{L}*|logic\p{L}*|api|endpoint\p{L}*|интерфейс\p{L}*|ui|функци\p{L}*|контекст\p{L}*|промпт\p{L}*|скрипт\p{L}*|script\p{L}*|сет\p{L}*|network\p{L}*|прод|prod|данн\p{L}*|data|бэкап\p{L}*|backup\p{L}*|контейнер\p{L}*|container\p{L}*|compose|docker|плагин\p{L}*|plugin\p{L}*|правил(?:о|а|у|ом|е|ам|ами|ах)?|rules?|агент\p{L}*|agent\p{L}*|prompt\p{L}*|модел\p{L}*|model\p{L}*|деплой\p{L}*|deploy\p{L}*|удал\p{L}*|delete\p{L}*|миграц\p{L}*|migrat\p{L}*|рестарт\p{L}*|restart\p{L}*|добав\p{L}*|add\p{L}*|сдела\p{L}*|make\p{L}*|измен\p{L}*|change\p{L}*|настро\p{L}*|config\p{L}*|внедр\p{L}*|implement\p{L}*|оптимиз\p{L}*|optimi[sz]\p{L}*`)

export function classifyWish(text, requested = null) {
  const wish = String(text ?? '').trim()
  const triggers = T3_TRIGGERS.filter(([, re]) => re.test(wish)).map(([name]) => name)
  let tier = triggers.length ? 'T3' : (T1_SAFE.test(wish) && !T2_WORK.test(wish) ? 'T1' : 'T2')
  if (requested) {
    if (!TIERS.includes(requested)) throw new Error(`неизвестный уровень ${requested}: допустимы T1, T2, T3`)
    if (TIERS.indexOf(requested) < TIERS.indexOf(tier)) {
      throw new Error(`нельзя понизить уровень ${tier} до ${requested}: агент может только повысить`)
    }
    tier = requested
  }
  return { wish, tier, triggers }
}

export function requirements(tier) {
  if (tier === 'T1') return ['Короткое экспертное мнение (1–3 строки): что меняем, риск, откат.']
  const base = [
    'Решение (принять / принять с условиями / отложить / отклонить), факты командами/скриптами, риски, альтернативы, откат и стоимость.',
  ]
  if (tier === 'T2') return [...base, 'Источники — если есть внешний факт/неизвестность.']
  return [...base, 'Интернет-исследование: 1–3 авторитетных источника с ссылками.', 'Второе мнение Perplexity: узкий sanitized-вопрос (≤600 слов), файл `inbox/second-opinion-*.md`, `verified:false` до проверки.', 'Запись решения в docs/decisions/ (ADR-lite); status: accepted|rejected|deferred.']
}

function today() { return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Moscow" }).format(new Date()) }

function template({ wish, tier, triggers, date = today() }) {
  const head = [
    '---',
    `wish: ${JSON.stringify(wish)}`,
    `tier: ${tier}`,
    `triggers: ${JSON.stringify(triggers)}`,
    `date: ${date}`,
    'status: draft',
    '---',
    '',
    `# Хотелка: ${wish}`,
    '',
    `Уровень: **${tier}**${triggers.length ? ` (триггеры: ${triggers.join(', ')})` : ''}.`,
    '',
  ]
  if (tier === 'T1') {
    return [...head, '## Решение', '', '- <заполнить: что меняем, риск, откат>', ''].join('\n')
  }
  const second = tier === 'T3'
    ? '- <заполнить: inbox/second-opinion-*.md; verified:false; что подтвердилось/опровергнуто>'
    : '- не требуется (T2 без триггера)'
  const sources = tier === 'T3'
    ? '- <заполнить: 1–3 ссылки http(s) + вывод>'
    : '- не требуется (если нет внешнего факта/неизвестности)'
  return [
    ...head,
    '## Факты', '', '- <заполнить: команды/скрипты и проверенный вывод>', '',
    '## Источники', '', sources, '',
    '## Второе мнение', '', second, '',
    '## Решение', '', '- <заполнить: принять / принять с условиями / отложить / отклонить>', '',
    '## Почему хотелка не очень', '', '- <заполнить: чем плоха идея или что в ней не так>', '',
    '## Что может быть (риски)', '', '- <заполнить: что сломается/что потеряем/что может пойти не так>', '',
    '## Альтернативы', '', '- <заполнить: что можно сделать лучше/дешевле/безопаснее>', '',
    '## Откат', '', '- <заполнить: как вернуть, если не сработает>', '',
    '## Стоимость', '', '- <заполнить: токены/поиски/время, что сделано скриптами без ИИ>', '',
  ].join('\n')
}

function frontmatter(text) {
  const m = /^---\s*\n([\s\S]*?)\n---\s*(?:\n|$)/.exec(text)
  return m ? m[1] : null
}

function fmField(fm, key) {
  const m = new RegExp(`^${key}:\\s*(.+)$`, 'm').exec(fm)
  return m ? m[1].trim() : ''
}

function payload(text) {
  const fm = frontmatter(text)
  if (fm === null) return { error: 'нет frontmatter' }
  const tierM = /^tier:\s*(T[123])\s*$/m.exec(fm)
  if (!tierM) return { error: 'нет поля tier: T1|T2|T3 во frontmatter' }
  return { fm, tier: tierM[1] }
}

export function validateDecision(markdown) {
  const text = String(markdown ?? '')
  const parsed = payload(text)
  if (parsed.error) return [parsed.error]
  const { fm, tier } = parsed
  const errors = []
  let wishRaw = fmField(fm, 'wish')
  let wish = ''
  if (!wishRaw) errors.push('нет поля wish во frontmatter')
  else {
    try { wish = wishRaw.startsWith('"') ? JSON.parse(wishRaw) : wishRaw.replace(/^['"]|['"]$/g, '') } catch { wish = wishRaw.replace(/^['"]|['"]$/g, '') }
    try {
      const computed = classifyWish(wish)
      if (TIERS.indexOf(tier) < TIERS.indexOf(computed.tier)) {
        errors.push(`нельзя понизить уровень ${computed.tier} до ${tier} для хотелки «${wish}»`)
      }
    } catch (e) { errors.push('wish: ' + e.message) }
  }
  const status = fmField(fm, 'status')
  if (!/^(accepted|rejected|deferred)$/.test(status)) errors.push('status должен быть accepted|rejected|deferred (не draft/pending)')
  const body = text.slice(fm.length)
  const sections = new Map()
  const headingRe = /^## (.+?)\s*$/gm
  let m
  const matches = []
  while ((m = headingRe.exec(body)) !== null) matches.push({ name: m[1].trim(), start: m.index, contentStart: m.index + m[0].length })
  for (let i = 0; i < matches.length; i += 1) {
    const end = i + 1 < matches.length ? matches[i + 1].start : body.length
    const content = body.slice(matches[i].contentStart, end).trim()
    sections.set(matches[i].name, content)
    if (/<заполнить|TODO|заполнить:/i.test(content)) errors.push(`раздел «${matches[i].name}» содержит заготовку`)
  }
  const required = tier === 'T1'
    ? ['Решение']
    : ['Факты', 'Решение', 'Почему хотелка не очень', 'Что может быть (риски)', 'Альтернативы', 'Откат', 'Стоимость']
  if (tier === 'T3') required.push('Источники', 'Второе мнение')
  for (const name of required) {
    const content = sections.get(name)
    if (content === undefined) { errors.push(`нет раздела «## ${name}»`); continue }
    if (!content) errors.push(`раздел «${name}» пуст`)
  }
  const decision = sections.get('Решение') || ''
  if (tier !== "T1" && decision && !/(принять|принято|отклонить|отклонено|отложить|отложено)/i.test(decision)) {
    errors.push('Решение должно содержать: принять / принять с условиями / отложить / отклонить')
  }
  if (tier === 'T1' && decision && !/риск/i.test(decision)) errors.push('Решение T1 должно содержать риск')
  if (tier === 'T1' && decision && !/откат/i.test(decision)) errors.push('Решение T1 должно содержать откат')
  if (tier === 'T3') {
    const src = sections.get('Источники') || ''
    if (!/https?:\/\//i.test(src) || /^(?:нет|не требуется)\b/im.test(src)) errors.push('T3: в «Источники» нужна хотя бы одна ссылка http(s), не «нет/не требуется»')
    const so = sections.get('Второе мнение') || ''
    if (!/verified:\s*false/i.test(so)) errors.push('T3: во «Второе мнение» нужен маркер verified:false')
    if (!/second-opinion-[^\s`]+\.md/i.test(so)) errors.push('T3: во «Второе мнение» нужен файл inbox/second-opinion-*.md')
  }
  return errors
}

function makeSlug(wish) {
  const translit = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya' }
  const base = String(wish).toLowerCase().split('').map((c) => translit[c] ?? c).join('')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48)
  return base || 'wish-' + crypto.createHash('sha1').update(String(wish)).digest('hex').slice(0, 8)
}

function parseArgs(argv) {
  const args = {}
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    if (!a.startsWith('--')) throw new Error(`лишний аргумент: ${a}`)
    const key = a.slice(2)
    if (key === 'write') { args.write = true; continue }
    const val = argv[i + 1]
    if (val === undefined || val.startsWith('--')) throw new Error(`нужно значение для --${key}`)
    args[key] = val; i += 1
  }
  return args
}

function main() {
  let args
  try { args = parseArgs(process.argv.slice(2)) } catch (e) { console.error(`idea-gate: ${e.message}`); process.exit(2) }
  if (args.root) process.chdir(args.root)
  if (args['check-file']) {
    const file = path.resolve(args['check-file'])
    if (!fs.existsSync(file)) { console.error(`idea-gate: нет файла ${file}`); process.exit(2) }
    const errs = validateDecision(fs.readFileSync(file, 'utf8'))
    if (errs.length) { for (const e of errs) console.error('✗ ' + e); process.exit(1) }
    console.log(`идея-гейт: ок — ${file}`); return
  }
  if (!args.wish) { console.error('нужен --wish "..." или --check-file <файл>'); process.exit(2) }
  let result
  try { result = classifyWish(args.wish, args.tier || null) } catch (e) { console.error(`идея-гейт: ${e.message}`); process.exit(2) }
  console.log(`Уровень: ${result.tier}${result.triggers.length ? ' — триггеры: ' + result.triggers.join(', ') : ''}`)
  console.log('Обязательно:')
  for (const r of requirements(result.tier)) console.log(`- ${r}`)
  console.log('Правило: без заключения не начинать; владелец может override — риски и откат записать.')
  if (args.write) {
    const dir = args.dir || 'docs/decisions'
    fs.mkdirSync(dir, { recursive: true })
    const slug = args.slug ? String(args.slug).replace(/[^a-zA-Z0-9._-]+/g, '-') : makeSlug(args.wish)
    const date = today()
    const file = path.join(dir, `${date}-${slug}.md`)
    if (fs.existsSync(file)) { console.error(`идея-гейт: файл уже есть — ${file}`); process.exit(2) }
    fs.writeFileSync(file, template({ ...result, date }))
    console.log(`шаблон: ${file}`)
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) main()
