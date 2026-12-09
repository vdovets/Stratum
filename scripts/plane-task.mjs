#!/usr/bin/env node
/**
 * @file scripts/plane-task.mjs
 * @role Задачи Plane из терминала: список, создание, смена статуса, комментарий.
 * @exports — (CLI)
 * @uses scripts/lib/plane-api.mjs
 * @invariants Токен читается из secrets/plane.env и в вывод не попадает.
 *
 * Зачем: сценарий «со слов» — агент получает текст из Telegram, создаёт work item
 * и отвечает ссылкой. То же самое удобно руками, когда MCP недоступен.
 *
 * Использование:
 *   node scripts/plane-task.mjs projects
 *   node scripts/plane-task.mjs states|members [--project «Наши дела»]
 *   node scripts/plane-task.mjs list [--project P] [--state «В работе»] [--assignee «DSH Агент»] [--json]
 *   node scripts/plane-task.mjs create --title «…» [--desc «…»] [--due 2026-12-15]
 *        [--priority high] [--state «Бэклог»] [--assignee «DSH Агент»] [--checklist «шаг;шаг»] [--project P]
 *   node scripts/plane-task.mjs update «#12» [--state «Готово»] [--due …] [--priority …] [--assignee …] [--title …]
 *   node scripts/plane-task.mjs comment «#12» --text «…»
 *   node scripts/plane-task.mjs show «#12»
 */
import {
  planeConfig, planeFetch, planeListAll, resolveProject, resolveState,
  resolveMember, resolveIssue, issueUrl,
} from './lib/plane-api.mjs';

const argv = process.argv.slice(2);
const cmd = argv[0];
const has = (flag) => argv.includes(flag);
const opt = (name, def = '') => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : def;
};
const positional = argv.slice(1).filter((a, i, all) => !a.startsWith('--') && !(i > 0 && all[i - 1].startsWith('--')));
const PRIORITIES = new Set(['urgent', 'high', 'medium', 'low', 'none']);

/** Приоритет — одно из известных значений; иначе останавливаемся понятным текстом. */
function checkedPriority(value) {
  if (!PRIORITIES.has(value)) die(`приоритет: ${[...PRIORITIES].join('|')}`);
  return value;
}

function die(message) {
  console.error('plane-task:', message);
  process.exit(1);
}

/** Простой текст → description_html: абзацы + чек-лист (☐) для строк «- …». */
function toHtml(text, checklist) {
  const parts = [];
  const body = String(text || '').trim();
  if (body) {
    for (const chunk of body.split(/\n{2,}/)) {
      parts.push(`<p>${escapeHtml(chunk).replace(/\n/g, '<br>')}</p>`);
    }
  }
  const items = (Array.isArray(checklist) ? checklist : [])
    .map((s) => String(s).trim())
    .filter(Boolean);
  if (items.length) {
    parts.push(`<ul>${items.map((s) => `<li data-checked="false">☐ ${escapeHtml(s)}</li>`).join('')}</ul>`);
  }
  return parts.join('') || '<p></p>';
}

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

const stateName = new Map();
const memberName = new Map();

/** id участника → имя: в списках API отдаёт только id, а человеку нужно имя. */
async function membersOf(config) {
  if (!memberName.size) {
    const members = await planeListAll(config, '/members/');
    for (const m of members) memberName.set(m.id, m.display_name || m.email || m.id);
  }
  return memberName;
}

/** Имена исполнителей: принимает и объекты (expand), и голые id. */
function assigneeNames(issue, members) {
  return (issue.assignees || [])
    .map((a) => (typeof a === 'string' ? members.get(a) || a.slice(0, 8) : a.display_name))
    .filter(Boolean);
}
async function statesOf(config, projectId) {
  if (!stateName.has(projectId)) {
    const states = await planeListAll(config, `/projects/${projectId}/states/`);
    stateName.set(projectId, new Map(states.map((s) => [s.id, s])));
  }
  return stateName.get(projectId);
}

function fmtDate(value) {
  return value ? String(value).slice(0, 10) : '';
}

/**
 * Исполнитель новой задачи. Сказанный явно — обязателен (ошибка, если его нет),
 * иначе подставляется «DSH Агент»: сценарий «со слов» — это всегда про агента.
 * Если такого участника в проекте пока нет — создаём без исполнителя и говорим об этом.
 */
async function assigneeFor(config, projectId) {
  const wanted = opt('assignee');
  if (wanted) return resolveMember(config, projectId, wanted);
  const fallback = process.env.PLANE_ASSIGNEE || 'DSH Агент';
  try {
    return await resolveMember(config, projectId, fallback);
  } catch {
    console.error(`plane-task: исполнитель «${fallback}» в проекте не найден — задача без исполнителя`);
    return null;
  }
}


async function main() {
  const config = planeConfig();

  if (!cmd || cmd === 'help') {
    die('команды: projects | states | members | list | create | update | comment | show');
  }

  if (cmd === 'projects') {
    const list = await planeListAll(config, '/projects/');
    for (const p of list) console.log(`${p.identifier}\t${p.name}\t${p.id}`);
    return;
  }

  const project = await resolveProject(config, opt('project', process.env.PLANE_PROJECT || ''));

  if (cmd === 'states') {
    for (const s of (await statesOf(config, project.id)).values()) console.log(`${s.name}\t${s.group}\t${s.id}`);
    return;
  }

  if (cmd === 'members') {
    const members = await planeListAll(config, `/projects/${project.id}/members/`);
    for (const m of members) console.log(`${m.display_name}\t${m.email || ''}\t${m.id}`);
    return;
  }

  if (cmd === 'list') {
    const issues = await planeListAll(config, `/projects/${project.id}/issues/`);
    const states = await statesOf(config, project.id);
    const wantState = opt('state');
    const members = await membersOf(config);
    const wantAssignee = opt('assignee');
    const rows = [];
    for (const issue of issues) {
      const st = states.get(issue.state_id) || states.get(issue.state);
      if (wantState && String((st && st.name) || '').toLowerCase() !== wantState.toLowerCase()) continue;
      if (wantAssignee) {
        const names = (issue.assignees || []).map((a) => String(a.display_name || '').toLowerCase());
        if (!names.some((n) => n.includes(wantAssignee.toLowerCase()))) continue;
      }
      rows.push({ issue, st });
    }
    if (has('--json')) {
      console.log(JSON.stringify(rows.map(({ issue, st }) => ({
        id: issue.id, seq: issue.sequence_id, name: issue.name,
        state: st && st.name, group: st && st.group,
        due: fmtDate(issue.target_date),
        assignees: assigneeNames(issue, members),
        url: issueUrl(config, issue),
      })), null, 2));
      return;
    }
    if (!rows.length) {
      console.log('задач нет');
      return;
    }
    for (const { issue, st } of rows) {
      const due = fmtDate(issue.target_date);
      const who = (issue.assignees || []).map((a) => a.display_name).join(', ');
      console.log(
        `#${issue.sequence_id}\t${(st && st.name) || '—'}\t${issue.name}`
        + `${due ? `\tдо ${due}` : ''}${who ? `\t${who}` : ''}`,
      );
    }
    return;
  }

  if (cmd === 'create') {
    const title = opt('title');
    if (!title) die('нужен --title');
    const state = opt('state') ? await resolveState(config, project.id, opt('state')) : null;
    const member = await assigneeFor(config, project.id);
    const priority = checkedPriority(opt('priority', 'none'));
    const checklist = opt('checklist') ? opt('checklist').split(';') : [];
    const body = {
      name: title,
      description_html: toHtml(opt('desc') || opt('description'), checklist),
      priority,
    };
    if (state) body.state = state.id;
    if (member) body.assignees = [member.id];
    if (opt('due')) body.target_date = opt('due');
    const created = await planeFetch(config, `/projects/${project.id}/issues/`, { method: 'POST', body });
    console.log(`создана #${created.sequence_id}: ${created.name}`);
    console.log(issueUrl(config, created));
    return;
  }

  if (!positional.length) die(`нужна ссылка на задачу (#12), команда: ${cmd}`);
  const issue = await resolveIssue(config, project.id, positional[0]);

  if (cmd === 'show') {
    const full = await planeFetch(config, `/projects/${project.id}/issues/${issue.id}/`);
    const states = await statesOf(config, project.id);
    const st = states.get(full.state);
    console.log(`#${full.sequence_id} ${full.name}`);
    console.log(`статус: ${(st && st.name) || '—'}${st ? ` (${st.group})` : ''}`);
    console.log(`срок: ${fmtDate(full.target_date) || '—'} · приоритет: ${full.priority || 'none'}`);
    console.log(`исполнители: ${assigneeNames(full, await membersOf(config)).join(', ') || '—'}`);
    console.log(issueUrl(config, full));
    return;
  }

  if (cmd === 'update') {
    const body = {};
    if (opt('title')) body.name = opt('title');
    if (opt('due')) body.target_date = opt('due');
    if (opt('priority')) {
      body.priority = checkedPriority(opt('priority'));
    }
    if (opt('state')) {
      const st = await resolveState(config, project.id, opt('state'));
      body.state = st.id;
    }
    if (opt('assignee')) {
      const m = await resolveMember(config, project.id, opt('assignee'));
      body.assignees = [m.id];
    }
    if (!Object.keys(body).length) die('нечего менять: --title/--due/--priority/--state/--assignee');
    const updated = await planeFetch(config, `/projects/${project.id}/issues/${issue.id}/`, { method: 'PATCH', body });
    console.log(`обновлена #${updated.sequence_id}: ${updated.name}`);
    console.log(issueUrl(config, updated));
    return;
  }

  if (cmd === 'comment') {
    const text = opt('text') || opt('comment');
    if (!text) die('нужен --text');
    await planeFetch(config, `/projects/${project.id}/issues/${issue.id}/comments/`, {
      method: 'POST',
      body: { comment_html: `<p>${escapeHtml(text).replace(/\n/g, '<br>')}</p>` },
    });
    console.log(`комментарий добавлен: ${issueUrl(config, { ...issue, project: project.id })}`);
    return;
  }

  die(`неизвестная команда: ${cmd}`);
}

main().catch((e) => die(e.message));
