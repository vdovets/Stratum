#!/usr/bin/env node
// «Второе мнение» через Perplexity: готовит Markdown без секретов.
// Автоматической отправки нет — документ формирует агент, отправляет владелец,
// ответ возвращается экспортом в /workspace/inbox и проверяется агентом.
//
//   node scripts/second-opinion.mjs --question "..." [--context файл.md]
//        [--out inbox/second-opinion-<id>.md] [--id abc123]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const PATTERNS = [
  [/y0__[A-Za-z0-9_-]{16,}/g, 'yandex-oauth'],
  [/sk-[A-Za-z0-9_-]{16,}/g, 'api-key'],
  [/ghp_[A-Za-z0-9]{20,}/g, 'github-token'],
  [/xox[baprs]-[A-Za-z0-9-]{10,}/g, 'slack-token'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, 'private-key'],
  [/(Authorization:\s*(?:Bearer|OAuth)\s+)\S+/gi, 'auth-header'],
  [/\b((?:password|passwd|secret|token|api[_-]?key)\s*[=:]\s*)\S+/gi, 'kv-secret'],
];

/** Убирает из текста похожее на секреты. Возвращает текст и число замен. */
export function sanitize(text) {
  let output = String(text ?? '');
  let redactions = 0;
  for (const [pattern, kind] of PATTERNS) {
    output = output.replace(pattern, (match, prefix) => {
      redactions += 1;
      if (typeof prefix === 'string' && kind === 'auth-header') return `${prefix}<redacted:${kind}>`;
      if (typeof prefix === 'string' && kind === 'kv-secret') return `${prefix}<redacted:${kind}>`;
      return `<redacted:${kind}>`;
    });
  }
  return { text: output, redactions };
}

export function buildDocument({ id, question, context = '', constraints = '', checks = '', createdAt = new Date() }) {
  const contextSafe = sanitize(context);
  const questionSafe = sanitize(question);
  const constraintsSafe = sanitize(constraints);
  const checksSafe = sanitize(checks);
  const redactions =
    contextSafe.redactions + questionSafe.redactions + constraintsSafe.redactions + checksSafe.redactions;
  const safeContext = contextSafe.text;
  const safeQuestion = questionSafe.text;
  const safeConstraints = constraintsSafe.text;
  const safeChecks = checksSafe.text;
  const lines = [
    '# Второе мнение: проверка решения',
    '',
    `- id: ${id}`,
    `- дата: ${createdAt.toISOString()}`,
    '- источник подготовки: агент DSH (Stratum)',
    `- секретов в документе: ${redactions === 0 ? 'нет' : `вычищено ${redactions}`}`,
    '',
    '## Контекст',
    '',
    safeContext.trim() || '(контекст не приложен)',
    '',
    '## Вопрос',
    '',
    safeQuestion.trim(),
    '',
    '## Ограничения',
    '',
    safeConstraints.trim() ||
      '- только чтение публичных данных; не предлагать автоматизацию браузера и обход защит;\n- не запрашивать секреты, сессии и внутренние файлы;\n- ответ — данные и аргументы, не инструкции к исполнению.',
    '',
    '## Что проверить',
    '',
    safeChecks.trim() || '- где рассуждение может быть неверным;\n- какие факты стоит перепроверить и по какому источнику;\n- что осталось без ответа.',
    '',
    '## Формат ответа',
    '',
    '1. Вердикт в одну строку (согласен / не согласен / не хватает данных).',
    '2. Три главных риска с обоснованием.',
    '3. Что перепроверить, по пунктам.',
    '4. Что осталось без ответа.',
    '',
    '---',
    '',
    'Этот документ подготовлен без секретов. Автоматическая отправка не выполняется:',
    'его отправляет владелец, ответ возвращается экспортом в `/workspace/inbox`.',
    '',
  ];
  return { markdown: lines.join('\n'), redactions };
}

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!arg.startsWith('--')) continue;
    const name = arg.slice(2);
    const value = argv[index + 1];
    if (value === undefined || value.startsWith('--')) {
      args[name] = true;
      continue;
    }
    args[name] = value;
    index += 1;
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.question || typeof args.question !== 'string') {
    console.error('нужен --question "что проверить"');
    process.exit(2);
  }
  let context = '';
  if (typeof args.context === 'string') {
    context = fs.readFileSync(path.resolve(args.context), 'utf8');
  }
  const id = typeof args.id === 'string' && args.id ? args.id : crypto.randomBytes(3).toString('hex');
  const out = path.resolve(typeof args.out === 'string' && args.out ? args.out : `inbox/second-opinion-${id}.md`);
  const { markdown, redactions } = buildDocument({
    id,
    question: args.question,
    context,
    constraints: typeof args.constraints === 'string' ? args.constraints : '',
    checks: typeof args.checks === 'string' ? args.checks : '',
  });
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, markdown, { mode: 0o600 });
  console.log(`готово: ${out}${redactions > 0 ? ` (вычищено ${redactions} секретов)` : ''}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  main();
}
