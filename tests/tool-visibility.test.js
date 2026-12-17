import './helpers/tmp-home.js'

import assert from 'node:assert/strict'
import test from 'node:test'

import { apply } from '../index.js'
import { normalizeConfig } from '../src/config.js'
import { createRuntime } from '../src/runtime.js'
import { createTool } from '../src/tool.js'
import {
  FallbackAgentToolRegistry,
  mountToolVisibility,
  readAgentModelSelection,
} from '../src/tool-visibility.js'

function createDeferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function makeAgent({
  sessionId = 's1',
  agentPreset = 'pilot',
  origin,
  delegationDepth = 0,
  isSeeded = false,
  modelSelection = { provider: 'antigravity', model: 'gemini-4-neon' },
} = {}) {
  let current = modelSelection
  const header = { delegationDepth, isSeeded }
  if (agentPreset !== undefined) header.agentPreset = agentPreset
  if (origin !== undefined) header.origin = origin
  return {
    id: sessionId,
    session: { id: sessionId, header },
    model: {
      current: () => current,
      set(next) {
        current = next
      },
    },
  }
}

function createHostHarness({ initialAgents = [], presetForSession, settings } = {}) {
  const included = []
  const listeners = new Map()
  const commands = []
  const warnings = []
  const agentsMap = new Map()
  for (const agent of initialAgents) {
    agentsMap.set(agent.session.id, agent)
  }

  let globalRegisterCalls = 0
  let includeCalls = 0
  let includeDisposeCalls = 0

  const services = {}
  if (typeof presetForSession === 'function') {
    services.agentPresets = { presetForSession }
  }
  if (settings !== undefined) {
    services.settings = settings
  }

  const emit = async (event, ...args) => {
    const list = [...(listeners.get(event) ?? [])]
    for (const fn of list) {
      await fn(...args)
    }
  }

  const agents = {
    list: () => [...agentsMap.values()],
    get: sessionId => agentsMap.get(sessionId),
    async create(agent) {
      agentsMap.set(agent.session.id, agent)
      await emit('agent/created', { agent })
      return agent
    },
  }
  services.agents = agents

  const tools = {
    register() {
      globalRegisterCalls += 1
      throw new Error('forbidden: must not call global ctx.tools.register')
    },
    include(registry) {
      includeCalls += 1
      included.push(registry)
      let active = true
      return () => {
        if (!active) return
        active = false
        includeDisposeCalls += 1
        const idx = included.indexOf(registry)
        if (idx >= 0) included.splice(idx, 1)
      }
    },
    get(name, agent) {
      for (const reg of included) {
        const found = reg.get(name, agent)
        if (found !== undefined) return found
      }
      return undefined
    },
    getAll(agent) {
      return included.flatMap(reg => [...reg.getAll(agent)])
    },
  }

  const ctx = {
    agents,
    tools,
    commands: {
      register(def) {
        commands.push(def)
        return () => {
          const idx = commands.indexOf(def)
          if (idx >= 0) commands.splice(idx, 1)
        }
      },
    },
    systemPrompt: {
      section: () => () => {},
      context: () => () => {},
    },
    get: name => services[name],
    on(event, fn) {
      if (!listeners.has(event)) listeners.set(event, [])
      listeners.get(event).push(fn)
      return () => {
        const list = listeners.get(event)
        if (!list) return
        const idx = list.indexOf(fn)
        if (idx >= 0) list.splice(idx, 1)
      }
    },
    logger: {
      info() {},
      warn(...args) { warnings.push(args) },
      error(...args) { warnings.push(args) },
    },
  }

  return {
    ctx,
    emit,
    commands,
    warnings,
    included,
    listenerCount(event) {
      if (event !== undefined) return (listeners.get(event) ?? []).length
      let total = 0
      for (const list of listeners.values()) total += list.length
      return total
    },
    stats() {
      return { globalRegisterCalls, includeCalls, includeDisposeCalls, includedCount: included.length }
    },
  }
}

const BASE_CONFIG = {
  enabled: true,
  pilotPreset: 'pilot',
  provider: 'antigravity',
  model: 'gemini-4-hydrogen-medium',
  routeTransport: 'cli',
}

test('合格会话恰 1 份（加载枚举 + agent/created），禁止全局 register', async () => {
  const existing = makeAgent({ sessionId: 's-existing' })
  const harness = createHostHarness({ initialAgents: [existing] })
  const dispose = apply(harness.ctx, BASE_CONFIG)
  try {
    assert.equal(harness.stats().globalRegisterCalls, 0)
    assert.equal(harness.stats().includeCalls, 1)
    assert.equal(harness.stats().includedCount, 1)

    // 插件加载时遍历 ctx.agents.list() → 已存在合格会话立即恰 1 份
    assert.deepEqual(harness.ctx.tools.getAll(existing).map(t => t.name), ['consult_advisor'])
    assert.equal(harness.ctx.tools.get('consult_advisor', existing)?.name, 'consult_advisor')

    // 加载后新建合格会话（agent/created）→ 同样恰 1 份
    const created = await harness.ctx.agents.create(makeAgent({ sessionId: 's-new' }))
    assert.deepEqual(harness.ctx.tools.getAll(created).map(t => t.name), ['consult_advisor'])
  } finally {
    dispose()
  }
})

test('不合格会话零暴露：subagent / 团队 / 非试点 / 同模型 / scope 外 / proactive', async () => {
  const subagent = makeAgent({ sessionId: 's-sub', origin: 'subagent' })
  const teammate = makeAgent({ sessionId: 's-team', delegationDepth: 1 })
  const nonPilot = makeAgent({ sessionId: 's-other-preset', agentPreset: 'other' })
  const sameModel = makeAgent({
    sessionId: 's-same',
    modelSelection: { provider: 'antigravity', model: 'gemini-4-hydrogen-medium' },
  })
  const outOfScope = makeAgent({
    sessionId: 's-scope-out',
    modelSelection: { provider: 'openai', model: 'gpt-5' },
  })
  const okAgent = makeAgent({
    sessionId: 's-ok',
    modelSelection: { provider: 'antigravity', model: 'gemini-4-neon' },
  })

  const harness = createHostHarness({
    initialAgents: [subagent, teammate, nonPilot, sameModel, outOfScope, okAgent],
  })
  const dispose = apply(harness.ctx, {
    ...BASE_CONFIG,
    scope: 'selected',
    mainModels: ['antigravity/gemini-4-neon'],
  })
  try {
    assert.deepEqual(harness.ctx.tools.getAll(okAgent).map(t => t.name), ['consult_advisor'])
    for (const [label, agent] of [
      ['subagent', subagent],
      ['团队成员(delegationDepth>0)', teammate],
      ['非试点preset', nonPilot],
      ['同模型自问自答', sameModel],
      ['scope=selected白名单外', outOfScope],
    ]) {
      assert.deepEqual(harness.ctx.tools.getAll(agent), [], `${label} 必须零暴露`)
      assert.equal(harness.ctx.tools.get('consult_advisor', agent), undefined, `${label} get 必须返回 undefined`)
    }
  } finally {
    dispose()
  }

  // proactive 模式下即使是完全合格的顶层试点会话也必须零暴露
  const proactiveAgent = makeAgent({ sessionId: 's-pro' })
  const proHarness = createHostHarness({ initialAgents: [proactiveAgent] })
  const disposePro = apply(proHarness.ctx, { ...BASE_CONFIG, strategy: 'proactive' })
  try {
    assert.deepEqual(proHarness.ctx.tools.getAll(proactiveAgent), [], 'proactive 模式必须零暴露')
  } finally {
    disposePro()
  }
})

test('带继承前缀的 WSL 顶层会话可用顾问；以子代理身份继承的会话仍然隐藏', async () => {
  const wsl = makeAgent({ sessionId: 's-wsl', agentPreset: 'wsl-standard', isSeeded: true })
  const seededChild = makeAgent({
    sessionId: 's-seeded-child',
    agentPreset: 'wsl-standard',
    isSeeded: true,
    origin: 'subagent',
    delegationDepth: 1,
  })
  const harness = createHostHarness({ initialAgents: [wsl, seededChild] })
  const dispose = apply(harness.ctx, { ...BASE_CONFIG, pilotPreset: '', scope: 'all' })
  try {
    assert.deepEqual(harness.ctx.tools.getAll(wsl).map(t => t.name), ['consult_advisor'])
    assert.deepEqual(harness.ctx.tools.getAll(seededChild), [], '子代理继承的前缀不开放顾问工具')
  } finally {
    dispose()
  }
})

test('同供应商 A→B→A 换模（model/selection 与 request/header）与 agent-preset/selected 即时刷新', async () => {
  const presetBySession = new Map([['s-switch', 'pilot']])
  const agent = makeAgent({
    sessionId: 's-switch',
    agentPreset: 'pilot',
    modelSelection: { provider: 'antigravity', model: 'gemini-4-neon' }, // A（与顾问不同模型）
  })
  const harness = createHostHarness({
    initialAgents: [agent],
    presetForSession: session => presetBySession.get(session?.id),
  })
  const dispose = apply(harness.ctx, BASE_CONFIG)
  try {
    // 初始 A：可见
    assert.deepEqual(harness.ctx.tools.getAll(agent).map(t => t.name), ['consult_advisor'])

    // A → B（同 provider=antigravity，换成与顾问相同的 model）：通过 model/selection 必须隐藏
    agent.model.set({ provider: 'antigravity', model: 'gemini-4-hydrogen-medium' })
    await harness.emit('session/event', agent.session, { type: 'model/selection' })
    assert.deepEqual(harness.ctx.tools.getAll(agent), [], '同供应商换到与顾问相同模型必须隐藏')

    // B → A（同 provider=antigravity，切回不同 model）：通过 request/header 必须恢复可见
    agent.model.set({ provider: 'antigravity', model: 'gemini-4-neon' })
    await harness.emit('session/event', agent.session, { type: 'request/header' })
    assert.deepEqual(harness.ctx.tools.getAll(agent).map(t => t.name), ['consult_advisor'], '同供应商切回不同模型必须恢复可见')

    // 模型不变，通过 agent-preset/selected 切到非试点 preset → 立即隐藏；切回 pilot → 立即恢复
    presetBySession.set('s-switch', 'other')
    await harness.emit('session/event', agent.session, { type: 'agent-preset/selected' })
    assert.deepEqual(harness.ctx.tools.getAll(agent), [], '切到非试点 preset 必须隐藏')

    presetBySession.set('s-switch', 'pilot')
    await harness.emit('session/event', agent.session, { type: 'agent-preset/selected' })
    assert.deepEqual(harness.ctx.tools.getAll(agent).map(t => t.name), ['consult_advisor'], '切回试点 preset 必须恢复可见')
  } finally {
    dispose()
  }
})

test('配置/开关/策略/会话覆盖变更与并发两会话隔离', async () => {
  const state = {
    enabled: true,
    strategy: 'minimax',
    scope: 'all',
    mainModels: [],
    provider: 'antigravity',
    model: 'gemini-4-hydrogen-medium',
    route: 'antigravity/gemini-4-hydrogen-medium',
  }
  const ref = key => ({ get: () => state[key] })

  const agentA = makeAgent({
    sessionId: 's-A',
    modelSelection: { provider: 'antigravity', model: 'gemini-4-neon' },
  })
  const agentB = makeAgent({
    sessionId: 's-B',
    modelSelection: { provider: 'antigravity', model: 'gemini-4-hydrogen-medium' }, // 初始与全局顾问同模型
  })

  const harness = createHostHarness({
    initialAgents: [agentA, agentB],
    settings: {
      async update(_ns, patch) {
        Object.assign(state, patch)
      },
    },
  })
  const dispose = apply(harness.ctx, {
    enabled: ref('enabled'),
    pilotPreset: 'pilot',
    strategy: ref('strategy'),
    scope: ref('scope'),
    mainModels: ref('mainModels'),
    provider: ref('provider'),
    model: ref('model'),
    route: ref('route'),
    routeTransport: 'cli',
  })
  try {
    // 初始隔离：A 可见，B 因同模型隐藏
    assert.deepEqual(harness.ctx.tools.getAll(agentA).map(t => t.name), ['consult_advisor'])
    assert.deepEqual(harness.ctx.tools.getAll(agentB), [])

    // 通过 /advisor 为 B 单独设置另一顾问模型：B 立即变为可见，A 保持可见且互不串扰
    const cmd = harness.commands.find(c => c.name === 'advisor')
    assert.ok(cmd)
    const setRes = await cmd.handler({ agent: agentB, rawInput: 'deepseek/deepseek-v4' })
    assert.equal(setRes.kind, 'success')
    assert.deepEqual(harness.ctx.tools.getAll(agentB).map(t => t.name), ['consult_advisor'], 'B 设置会话覆盖后应立即可见')
    assert.deepEqual(harness.ctx.tools.getAll(agentA).map(t => t.name), ['consult_advisor'], 'A 不受 B 会话覆盖影响')

    // 对 B 执行 /advisor reset：B 恢复与全局顾问同模型 → 立即隐藏，A 仍可见
    const resetRes = await cmd.handler({ agent: agentB, rawInput: 'reset' })
    assert.equal(resetRes.kind, 'success')
    assert.deepEqual(harness.ctx.tools.getAll(agentB), [], 'B reset 后应恢复隐藏')
    assert.deepEqual(harness.ctx.tools.getAll(agentA).map(t => t.name), ['consult_advisor'])

    // 切换全局策略到 proactive → A/B 均隐藏；切到 breakthrough → A 恢复、B 仍隐藏
    state.strategy = 'proactive'
    await harness.emit('loader/volatile-update', [['strategy']])
    assert.deepEqual(harness.ctx.tools.getAll(agentA), [])
    assert.deepEqual(harness.ctx.tools.getAll(agentB), [])

    state.strategy = 'breakthrough'
    await harness.emit('loader/volatile-update', [['strategy']])
    assert.deepEqual(harness.ctx.tools.getAll(agentA).map(t => t.name), ['consult_advisor'])
    assert.deepEqual(harness.ctx.tools.getAll(agentB), [])

    // app-boot/config-reload：全局开关变为 false → 全部隐藏；恢复 true → A 恢复
    state.enabled = false
    await harness.emit('app-boot/config-reload')
    assert.deepEqual(harness.ctx.tools.getAll(agentA), [])
    state.enabled = true
    await harness.emit('app-boot/config-reload')
    assert.deepEqual(harness.ctx.tools.getAll(agentA).map(t => t.name), ['consult_advisor'])

    // /advisor off（走 writeGlobal）立即隐藏
    const offRes = await cmd.handler({ agent: agentA, rawInput: 'off' })
    assert.equal(offRes.kind, 'success')
    assert.deepEqual(harness.ctx.tools.getAll(agentA), [])
  } finally {
    dispose()
  }
})

test('并发防竞态守卫：同 agent 迟到异步回调作废，且两会话互不干扰', async () => {
  const agentA = makeAgent({
    sessionId: 's-race-a',
    modelSelection: { provider: 'antigravity', model: 'model-a' },
  })
  const agentB = makeAgent({
    sessionId: 's-race-b',
    modelSelection: { provider: 'antigravity', model: 'model-x' },
  })
  const harness = createHostHarness()
  const tool = { name: 'consult_advisor', execute: async () => ({}) }

  /** @type {Array<{agent: object, selection: object, deferred: ReturnType<typeof createDeferred>}>} */
  const pending = []
  const controller = mountToolVisibility({
    ctx: harness.ctx,
    tool,
    isEligible: (agent, selection) => {
      const deferred = createDeferred()
      pending.push({ agent, selection, deferred })
      return deferred.promise
    },
  })

  try {
    // 会话 A 发起第 1 次检查（慢，最终返回 true）
    const p1 = controller.check(agentA)
    // 会话 B 同时发起独立检查（最终返回 true）
    const pB = controller.check(agentB)
    // 会话 A 紧接着换模发起第 2 次检查（快，返回 false）
    agentA.model.set({ provider: 'antigravity', model: 'model-b' })
    const p2 = controller.check(agentA)

    assert.equal(pending.length, 3)
    const [callA1, callB, callA2] = pending

    // #2（较新）与 B 先返回
    callA2.deferred.resolve(false)
    callB.deferred.resolve(true)
    await Promise.all([p2, pB])
    assert.deepEqual(harness.ctx.tools.getAll(agentA), [], '较新的 false 应立即生效')
    assert.deepEqual(harness.ctx.tools.getAll(agentB).map(t => t.name), ['consult_advisor'], '会话 B 应独立生效')

    // #1（较旧）迟到 resolve(true) → 必须被 token 守卫作废，不得覆盖 #2 的 false
    callA1.deferred.resolve(true)
    await p1
    assert.deepEqual(harness.ctx.tools.getAll(agentA), [], '迟到的旧 true 回调不得覆盖新状态')

    // 反向竞态：#3 慢（false）、#4 快（true）→ #3 迟到不得冲掉 #4 的 true
    const p3 = controller.check(agentA)
    agentA.model.set({ provider: 'antigravity', model: 'model-a' })
    const p4 = controller.check(agentA)
    const callA3 = pending[3]
    const callA4 = pending[4]
    callA4.deferred.resolve(true)
    await p4
    assert.deepEqual(harness.ctx.tools.getAll(agentA).map(t => t.name), ['consult_advisor'])
    callA3.deferred.resolve(false)
    await p3
    assert.deepEqual(harness.ctx.tools.getAll(agentA).map(t => t.name), ['consult_advisor'], '迟到的旧 false 回调不得覆盖新的 true')

    // 异步判定异常 → fail-closed 隐藏，且不产生未捕获异常
    const pErr = controller.check(agentA)
    pending[5].deferred.reject(new Error('probe exploded'))
    await pErr
    assert.deepEqual(harness.ctx.tools.getAll(agentA), [], '异常判定必须按 fail-closed 隐藏')
    assert.equal(harness.warnings.length, 1)
  } finally {
    controller.dispose()
  }
})

test('卸载与热重载无残留：调用 include disposer、抑制卸载后迟到回调、重载恰 1 份', async () => {
  const agent = makeAgent({ sessionId: 's-reload' })
  const harness = createHostHarness({ initialAgents: [agent] })

  // 1. 完整插件生命周期：卸载必须精确释放 include disposer 与全部监听器
  const dispose1 = apply(harness.ctx, BASE_CONFIG)
  assert.equal(harness.stats().includeCalls, 1)
  assert.equal(harness.stats().includeDisposeCalls, 0)
  assert.deepEqual(harness.ctx.tools.getAll(agent).map(t => t.name), ['consult_advisor'])
  assert.ok(harness.listenerCount('agent/created') > 0)
  assert.ok(harness.listenerCount('session/event') > 0)

  dispose1()
  // 重复 dispose 保持幂等
  dispose1()
  assert.equal(harness.stats().includeDisposeCalls, 1, '卸载必须精确调用一次 include disposer')
  assert.equal(harness.stats().includedCount, 0, '卸载后宿主不再持有任何 included registry')
  assert.deepEqual(harness.ctx.tools.getAll(agent), [])
  assert.equal(harness.listenerCount(), 0, '卸载后所有事件监听必须清零，无泄漏')

  // 2. 热重载：再次 apply 后恰 1 份，无冲突残留
  const dispose2 = apply(harness.ctx, BASE_CONFIG)
  assert.equal(harness.stats().includeCalls, 2)
  assert.equal(harness.stats().includedCount, 1)
  assert.deepEqual(harness.ctx.tools.getAll(agent).map(t => t.name), ['consult_advisor'])
  dispose2()
  assert.equal(harness.stats().includeDisposeCalls, 2)
  assert.equal(harness.stats().includedCount, 0)

  // 3. 卸载后到达的迟到异步回调：closed 守卫丢弃且不抛 unregistered tool 错误
  const lateDeferred = createDeferred()
  const controller = mountToolVisibility({
    ctx: harness.ctx,
    tool: { name: 'consult_advisor', execute: async () => ({}) },
    isEligible: () => lateDeferred.promise,
  })
  const inFlight = controller.check(agent)
  controller.dispose()
  lateDeferred.resolve(true)
  await inFlight
  assert.deepEqual(controller.registry.getAll(), [], '卸载后局部注册表已反注册工具')
  assert.deepEqual(controller.registry.getAll(agent), [], '卸载后迟到回调不得重新暴露工具')
})

test('FallbackAgentToolRegistry 契约与 createRegistry 注入点 + 缺失 include 绝不回退全局 register', () => {
  const reg = new FallbackAgentToolRegistry()
  const agent = makeAgent({ sessionId: 's-reg' })
  const tool = { name: 'consult_advisor' }

  assert.throws(() => reg.set(agent, ['consult_advisor']), /unregistered tool/i)
  const unregister = reg.register(tool)
  assert.deepEqual(reg.getAll(), [tool], 'unscoped getAll 返回已注册工具')
  assert.deepEqual(reg.getAll(agent), [], '未 set 前对具体 agent 不可见')
  assert.equal(reg.get('consult_advisor', agent), undefined)

  reg.set(agent, ['consult_advisor'])
  assert.deepEqual(reg.getAll(agent), [tool])
  assert.equal(reg.get('consult_advisor', agent), tool)
  assert.throws(() => reg.set(agent, ['other_tool']), /unregistered tool/i)

  reg.set(agent, [])
  assert.deepEqual(reg.getAll(agent), [], 'set([]) 替换清空可见性')
  unregister()
  unregister()
  assert.deepEqual(reg.getAll(), [])

  // createRegistry 注入点生效
  const customReg = new FallbackAgentToolRegistry()
  const harness = createHostHarness({ initialAgents: [agent] })
  const controller = mountToolVisibility({
    ctx: harness.ctx,
    tool,
    isEligible: () => true,
    createRegistry: () => customReg,
  })
  assert.equal(controller.registry, customReg)
  assert.equal(harness.included[0], customReg)
  assert.deepEqual(customReg.getAll(agent), [tool])
  controller.dispose()

  // 缺失 ctx.tools.include 时只记录 warn，绝不误调全局 ctx.tools.register
  let registerCalled = 0
  const warnings = []
  const noIncludeController = mountToolVisibility({
    ctx: {
      tools: { register() { registerCalled += 1 } },
      logger: { warn(...args) { warnings.push(args) } },
    },
    tool,
    isEligible: () => true,
  })
  assert.equal(registerCalled, 0)
  assert.equal(warnings.length, 1)
  noIncludeController.dispose()

  assert.deepEqual(readAgentModelSelection(agent), { provider: 'antigravity', model: 'gemini-4-neon' })
  assert.equal(readAgentModelSelection(undefined), undefined)
})

test('工具执行入口二次资格复核：覆盖原 when 全部条件，任何时序窗口下均零外发拦截', async () => {
  let asked = 0
  let streamed = 0
  const ctx = {
    get: () => undefined,
    userQuestions: {
      async ask() {
        asked += 1
        return { answers: [{ id: 'consult-advisor-send', selected: ['发送这一次'] }] }
      },
    },
    llm: {
      async prepareCall(config) {
        return {
          config,
          async *stream() {
            streamed += 1
            yield { type: 'text-delta', index: 0, text: '1. OK' }
            yield { type: 'finish', reason: { kind: 'stop' } }
          },
        }
      },
    },
  }
  const observeTurn = () => ({
    events: [
      { seq: 1, type: 'turn/start', data: { turn: 1 } },
      { seq: 2, type: 'user/message', data: { role: 'user', content: [{ type: 'text', text: 'check this' }], source: { kind: 'user' } } },
    ],
    overflow: false,
    turn: 1,
  })
  const mkExec = (agent, extra = {}) => ({
    agent,
    callId: 'c1',
    signal: new AbortController().signal,
    parent: undefined,
    ...extra,
  })

  const base = normalizeConfig({
    enabled: true,
    pilotPreset: 'pilot',
    provider: 'antigravity',
    model: 'gemini-4-hydrogen-medium',
    routeTransport: 'cli',
    confirmBeforeSend: false,
  }).config

  const cases = [
    {
      label: 'subagent',
      config: base,
      agent: makeAgent({ origin: 'subagent' }),
      reason: 'outside_pilot_scope',
    },
    {
      label: '团队成员(delegationDepth=1)',
      config: base,
      agent: makeAgent({ delegationDepth: 1 }),
      reason: 'outside_pilot_scope',
    },
    {
      label: '非试点 preset',
      config: base,
      agent: makeAgent({ agentPreset: 'other' }),
      reason: 'outside_pilot_scope',
    },
    {
      label: 'proactive 模式',
      config: { ...base, strategy: 'proactive' },
      agent: makeAgent(),
      reason: 'proactive_mode_hides_tool',
    },
    {
      label: '全局开关关闭',
      config: { ...base, enabled: false },
      agent: makeAgent(),
      reason: 'advisor_off_for_session',
    },
    {
      label: '路由未配置',
      config: { ...base, provider: '', model: '' },
      agent: makeAgent(),
      reason: 'advisor_route_not_configured',
    },
    {
      label: 'scope=selected 未命中主模型（通过 exec.modelSelection）',
      config: { ...base, scope: 'selected', mainModels: ['deepseek/deepseek-flash'] },
      agent: makeAgent({ modelSelection: { provider: 'deepseek', model: 'deepseek-flash' } }),
      execExtra: { modelSelection: { provider: 'openai', model: 'gpt-5' } },
      reason: 'outside_main_model_scope',
    },
    {
      label: 'scope=selected 未命中主模型（回退读 agent.model.current）',
      config: { ...base, scope: 'selected', mainModels: ['deepseek/deepseek-flash'] },
      agent: makeAgent({ modelSelection: { provider: 'openai', model: 'gpt-5' } }),
      reason: 'outside_main_model_scope',
    },
    {
      label: '同模型自问自答（回退读 agent.model.current）',
      config: base,
      agent: makeAgent({ modelSelection: { provider: 'antigravity', model: 'gemini-4-hydrogen-medium' } }),
      reason: 'same_model_as_main',
    },
  ]

  for (const item of cases) {
    const tool = createTool(ctx, () => item.config, createRuntime(), observeTurn, undefined, () => true)
    const res = await tool.execute({ phase: 'plan', focus: 'check' }, mkExec(item.agent, item.execExtra))
    assert.equal(res.status, 'not_applicable', `${item.label} 必须返回 not_applicable`)
    assert.equal(res.reason, item.reason, `${item.label} reason 应为 ${item.reason}`)
  }

  assert.equal(asked, 0, '任何不合格二次复核都不应弹确认')
  assert.equal(streamed, 0, '任何不合格二次复核都不应触发外发')
})
