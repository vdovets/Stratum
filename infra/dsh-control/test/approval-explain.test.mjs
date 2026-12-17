/**
 * @file test/approval-explain.test.mjs
 * @role Проверка разбора команд в окне одобрения `@stratum/control`:
 *       читает/меняет/сеть, риск, построчные комментарии, три вопроса, откат и совет.
 * @uses client.js (клиентская половина бандла), infra/command-dictionary
 * @run node --test infra/dsh-control/test/*.test.mjs
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const SLOT = 'conversation.approval.detail'

let loadSeq = 0

async function loadComponent() {
  const loads = []
  globalThis.window = { __ModuleLoader__: { load: (definition) => loads.push(definition) } }
  await import('../client.js?v=' + (++loadSeq))
  assert.equal(loads.length, 1)

  let hookCalls = 0
  const fakeReact = {
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
    useState: (initial) => {
      hookCalls += 1
      const value = typeof initial === 'function' ? initial() : initial
      return [value, () => {}]
    },
    useEffect: () => {},
    useMemo: (fn) => fn(),
    useRef: (value) => ({ current: value }),
  }
  const plugin = loads[0].factory((id) => {
    if (id === 'react') return fakeReact
    if (id === 'react-dom') return { createPortal: (node) => node }
    throw new Error('неожиданный require: ' + id)
  })
  let component = null
  plugin.apply({
    slots: {
      inject: (_name, register) => register(),
      register: (options, registered) => {
        if (options.name === SLOT) component = registered
        return () => {}
      },
    },
    inject: () => {},
  })
  assert.equal(typeof component, 'function', 'компонент разбора не зарегистрирован')
  component.hookCalls = () => hookCalls
  return component
}

function render(component, name, args) {
  const snapshot = {
    nodes: new Map([['node-1', {
      kind: 'tool-call',
      data: { root: { callId: 'call-1', name, phase: 'start', argsRaw: JSON.stringify(args) } },
    }]]),
  }
  return component({
    callId: 'call-1',
    useChat: (selector) => selector(snapshot),
  })
}

function textOf(node) {
  if (node === null || node === undefined || node === false) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('\n')
  return textOf(node.children)
}

function findNode(node, type) {
  if (!node || typeof node !== 'object') return null
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findNode(item, type)
      if (found) return found
    }
    return null
  }
  if (node.type === type) return node
  return findNode(node.children, type)
}

test('sed ... | head: только чтение вне рабочей папки, с комментариями', async () => {
  const component = await loadComponent()
  const command = "sed -n '327,420p' /root/.dsh/profiles/web/cordis.patch.yml 2>/dev/null | head -100"
  const tree = render(component, 'bash', { command })
  const text = textOf(tree)

  assert.match(text, /только читает \(вне рабочей папки\)/)
  assert.match(text, /Прочитает данные и ничего не изменит/)
  assert.match(text, /Не печатать все строки по умолчанию/)
  assert.match(text, /Вывести строки: p = print/)
  assert.match(text, /отбрасываются/)
  assert.match(text, /Передаёт вывод левой команды на вход правой/)
  assert.match(text, /первые N строк|первые 100 строк/)
  assert.match(text, /Откат не нужен/)
  assert.match(text, /Разбор команды с комментариями/)
  assert.match(text, /Читаю/)
  assert.match(text, /\/root\/\.dsh\/profiles\/web\/cordis\.patch\.yml/)
  assert.doesNotMatch(text, /может изменить данные/)
  assert.ok(findNode(tree, 'details'), 'должен быть раскрываемый блок')
})

test('rm -rf /etc: высокий риск, изменение, откат и совет', async () => {
  const component = await loadComponent()
  const tree = render(component, 'bash', { command: 'rm -rf /etc' })
  const text = textOf(tree)

  assert.match(text, /риск высокий/)
  assert.match(text, /меняет файлы\/данные/)
  assert.match(text, /удаление системных файлов/)
  assert.match(text, /Сначала посмотрите, что удаляете/)
  assert.match(text, /Откат: верните файлы из git или бэкапа/)
  assert.match(text, /НЕОБРАТИМО/)
})

test('git status и docker compose logs — только чтение', async () => {
  const component = await loadComponent()
  const git = textOf(render(component, 'bash', { command: 'git status' }))
  assert.match(git, /только читает/)
  assert.match(git, /Показывает изменённые файлы/)

  const docker = textOf(render(component, 'bash', { command: 'docker compose logs web' }))
  assert.match(docker, /только читает/)
  assert.match(docker, /Показывает логи/)
})

test('sed -i — изменение файла, совет сначала посмотреть без -i', async () => {
  const component = await loadComponent()
  const text = textOf(render(component, 'bash', { command: "sed -i 's/a/b/' /workspace/file.txt" }))
  assert.match(text, /меняет файлы\/данные/)
  assert.match(text, /Править файл на месте/)
  assert.match(text, /Сначала посмотрите без -i/)
})

test('curl — сеть, не меняет локальные файлы', async () => {
  const component = await loadComponent()
  const text = textOf(render(component, 'bash', { command: 'curl -s https://example.com' }))
  assert.match(text, /идёт в сеть/)
  assert.match(text, /HTTP-запрос|Загружает URL/)
  assert.match(text, /да, обращается к сети/)
})

test('незнакомая команда — честно «не распознано»', async () => {
  const component = await loadComponent()
  const text = textOf(render(component, 'bash', { command: 'make deploy' }))
  assert.match(text, /не распознано — проверьте вручную/)
  assert.match(text, /Команда «make» не распознана словарём/)
  assert.match(text, /риск средний/)
})

test('словарь в client.js синхронен с dictionary.json', () => {
  const out = execFileSync(process.execPath, [path.join(ROOT, 'scripts/sync-command-dictionary.mjs'), '--check'], {
    cwd: ROOT,
    encoding: 'utf8',
  })
  assert.match(out, /словарь синхронен/)
})

test('обёртки sudo/env: разбор идёт по команде внутри', async () => {
  const component = await loadComponent()
  const env = textOf(render(component, 'bash', { command: 'env rm -rf /workspace/foo' }))
  assert.match(env, /меняет файлы\/данные/)
  assert.match(env, /удаляет файлы или папки/i)
  assert.match(env, /\/workspace\/foo/)
  assert.doesNotMatch(env, /только читает/)

  const sudo = textOf(render(component, 'bash', { command: 'sudo rm -rf /etc' }))
  assert.match(sudo, /риск высокий/)
  assert.match(sudo, /меняет файлы\/данные/)
  assert.match(sudo, /\/etc/)
  assert.doesNotMatch(sudo, /ничего не меняет/)
})

test('неизвестная команда не врёт «ничего не меняет»', async () => {
  const component = await loadComponent()
  const text = textOf(render(component, 'bash', { command: 'node build.js' }))
  assert.match(text, /не распознано — проверьте вручную/)
  assert.doesNotMatch(text, /ничего не меняет/)
  assert.doesNotMatch(text, /нет, в сеть не обращается/)
})

test('советы есть и для docker/systemctl/find/chmod', async () => {
  const component = await loadComponent()
  assert.match(textOf(render(component, 'bash', { command: 'docker rm web' })), /нужный контейнер или стек/)
  assert.match(textOf(render(component, 'bash', { command: 'systemctl restart nginx' })), /Проверьте службу/)
  assert.match(textOf(render(component, 'bash', { command: 'find /tmp -name x -delete' })), /без -delete/)
  assert.match(textOf(render(component, 'bash', { command: 'chmod 755 file.sh' })), /Проверьте текущие права/)
})

test('словарь: у каждой команды и оператора есть пояснения', () => {
  const dict = JSON.parse(fs.readFileSync(path.join(ROOT, 'infra/command-dictionary/dictionary.json'), 'utf8'))
  const actions = new Set(['read', 'write', 'network', 'service', 'mixed', 'unknown'])
  assert.ok(Object.keys(dict.commands).length >= 60)
  for (const [name, info] of Object.entries(dict.commands)) {
    assert.ok(info.title && info.text, `${name}: нужны title и text`)
    assert.ok(actions.has(info.action), `${name}: неизвестное действие ${info.action}`)
    for (const [flag, flagText] of Object.entries(info.flags || {})) {
      assert.ok(typeof flagText === 'string' && flagText.length > 0, `${name} ${flag}: пустое пояснение`)
    }
    for (const pattern of info.argPatterns || []) {
      assert.doesNotThrow(() => new RegExp(pattern.re), `${name}: битая регулярка ${pattern.re}`)
      assert.ok(pattern.text, `${name}: пустое пояснение аргумента`)
    }
  }
  for (const [name, info] of Object.entries(dict.operators)) {
    assert.ok(info.title && info.text, `оператор ${name}: нужны title и text`)
  }
})

test('порядок хуков: пустой снимок не пропускает useState', async () => {
  const component = await loadComponent()
  const before = component.hookCalls()
  const empty = component({ callId: 'call-1', useChat: () => '' })
  assert.equal(empty, null)
  assert.equal(component.hookCalls() - before, 1, 'useState должен вызываться до раннего возврата')
})
