#!/usr/bin/env node
// Итог сессии: ИИ и математика (0 ИИ для фактов). Собирает механические факты
// сессии (изменённые файлы, новые скрипты/доки, отчёты прогонов, токен-отчёт дня)
// и пишет каркас отчёта. Суждение (3–5 пунктов) агент дописывает в конце сессии.
// Файл уникален по сессии: <дата>-session-ai-review-<session>.md (без id — прежнее имя).
// Использование: node scripts/session-ai-review.mjs [--stdout] [--write] [--force] [--check] [--base origin/main]
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = process.env.SESSION_AI_REVIEW_ROOT ? path.resolve(process.env.SESSION_AI_REVIEW_ROOT) : DEFAULT_ROOT;
const args = process.argv.slice(2);
const write = args.includes('--write');
const force = args.includes('--force');
const check = args.includes('--check');
const stdout = args.includes('--stdout');
const baseArg = args.includes('--base') ? args[args.indexOf('--base') + 1] : '';
const base = baseArg || process.env.SESSION_AI_REVIEW_BASE || 'origin/main';
const sessionId = process.env.DSH_SESSION_ID || '';
const today = process.env.SESSION_AI_REVIEW_TODAY || new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow' }).format(new Date());

export function shortSession(sessionId) {
  return String(sessionId || '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 12);
}

export function reviewFileName(day, sessionId) {
  const short = shortSession(sessionId);
  return short ? `${day}-session-ai-review-${short}.md` : `${day}-session-ai-review.md`;
}

export function reviewFile(root, day, sessionId) {
  const override = process.env.SESSION_AI_REVIEW_FILE;
  if (override) return path.resolve(root, override);
  return path.join(root, 'docs', 'history', reviewFileName(day, sessionId));
}

export function judgmentFilled(text) {
  const part = String(text || '').split('## Суждение')[1]?.split('\n## ')[0] || '';
  const answers = {};
  let current = null;
  for (const line of part.split('\n')) {
    const m = line.match(/^([1-5])\.\s+(.*)$/);
    if (m) {
      current = m[1];
      const rest = m[2];
      const idx = rest.indexOf(':');
      answers[current] = idx >= 0 ? rest.slice(idx + 1).trim() : '';
      continue;
    }
    if (current && line.trim()) answers[current] = `${answers[current] || ''} ${line.trim()}`.trim();
  }
  return Object.values(answers).filter((v) => v.length > 0).length >= 3;
}

function sh(cmd, a, opt = {}) {
  try { return execFileSync(cmd, a, { cwd: ROOT, encoding: 'utf8', timeout: 60000, ...opt }).trim(); }
  catch { return ''; }
}

export function diffFromBase({ root = ROOT, base = 'origin/main', git = (a) => sh('git', a, { cwd: root }) } = {}) {
  const split = (s) => String(s || '').split('\n').map((x) => x.trim()).filter(Boolean);
  const committed = split(git(['diff', '--name-only', `${base}...HEAD`]));
  const working = split(git(['diff', '--name-only', 'HEAD']));
  const untracked = split(git(['ls-files', '--others', '--exclude-standard']));
  return { base, committed, working, untracked, all: [...new Set([...committed, ...working, ...untracked])].sort() };
}

function buildBody(root) {
  const diff = diffFromBase({ root, base });
  const paths = diff.all;
  const count = (re) => paths.filter((p) => re.test(p)).length;
  const reports = fs.existsSync(path.join(root, '.tmp/optimization'))
    ? fs.readdirSync(path.join(root, '.tmp/optimization')).filter((f) => f.endsWith('.json')).sort() : [];
  let tokenLine = '';
  try {
    const raw = sh(process.execPath, [path.join(root, 'scripts', 'token-report.mjs'), '--days', '1']);
    tokenLine = raw.split('\n').filter(Boolean).slice(0, 8).join('\n');
  } catch { /* token-report может быть недоступен */ }
  const scriptsNew = count(/^scripts\/.+\.mjs$/);
  const scriptsDocs = count(/^docs\//);
  const infra = count(/^infra\//);
  const waves = reports.filter((f) => /wave-|dispatcher|swap-reset/.test(f)).length;
  return `# Итог сессии: ИИ и математика — ${today}

Собрано без ИИ: \`node scripts/session-ai-review.mjs --write\` (факты — git/отчёты/token-report).
Сессия: \`${sessionId || '—'}\`.

## Без ИИ в каждом шаге (правило)
- В рабочем плане — пункт про анализ без ИИ (предпоследний «Итог сессии: ИИ/математика», перед «портал core»).
- В чате после каждого блока — строка «Без ИИ: …»: что и как сделано без ИИ и что можно было сделать скриптом.
- Повторяемое — в скрипт/правило/твик; R-26 и R-27 — в портале «Карта правил», инструмент — в «Инструменты».

## Факты (механика)
- Файлов от базы \`${base}\`: **${paths.length}** (коммиты: ${diff.committed.length}, рабочее дерево: ${diff.working.length}, untracked: ${diff.untracked.length}; scripts: ${scriptsNew}, docs: ${scriptsDocs}, infra: ${infra}).
- Отчётов прогонов в \`.tmp/optimization\`: **${reports.length}** (из них волн/диспетчера/swap: ${waves}; последние: ${reports.slice(-5).join(', ') || 'нет'}).
- Сессия DSH: \`${sessionId || '—'}\`.
- Токен-отчёт за последние сутки (общий по каталогу, не только эта сессия):
\`\`\`
${tokenLine || 'нет данных token-report'}
\`\`\`

## Суждение (3–5 пунктов; заполняет агент)
1. Что сделано скриптами/математикой (0 ИИ):
2. Где ИИ был нужен именно для суждения/кода/исследования:
3. Где можно было не включать ИИ и перевести в скрипт (и что внедрено/предложено):
4. Что переспрошено у владельца напрасно (и как это убрать правилом/скриптом):
5. Итог (что добавить в скрипты/правила на следующую сессию):

Простыми словами: в конце сессии считаем, что сделали скрипты, а что — модель, и переносим повторяемое в скрипты.
`;
}

function main() {
  const file = reviewFile(ROOT, today, sessionId);
  if (check) {
    if (!fs.existsSync(file)) { console.error('нет отчёта об итоге сессии: ' + path.relative(ROOT, file)); process.exit(1); }
    const text = fs.readFileSync(file, 'utf8');
    if (!judgmentFilled(text)) { console.error('итог сессии не заполнен: ' + path.relative(ROOT, file)); process.exit(1); }
    console.log('итог сессии заполнен: ' + path.relative(ROOT, file));
    process.exit(0);
  }
  const body = buildBody(ROOT);
  if (stdout || !write) {
    console.log(body);
    process.exit(0);
  }
  if (fs.existsSync(file) && !force) {
    console.log('отчёт уже есть: ' + path.relative(ROOT, file) + ' (--force для перезаписи)');
    process.exit(0);
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, body, 'utf8');
  console.log('записан: ' + path.relative(ROOT, file));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
