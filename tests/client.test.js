import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { buildClientSource } from '../scripts/build-client.mjs'
import { collectText, createCordisLikeCtx, createReactHarness, findNodes, flush, loadClientModule } from './client-harness.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const CLIENT_PATH = path.resolve(HERE, '../client.js')

test('scope.effect 不会把刚拿到的 form/remote/locale 句柄立即清成 null', async () => {
  const harness = createReactHarness()
  const mod = loadClientModule(harness.react)
  const ctx = createCordisLikeCtx()
  const registrations = []
  const mutates = []

  ctx.provide('locale', {
    getSnapshot: () => ({ active: 'zh-CN' }),
    subscribe: () => () => {},
  })
  ctx.provide('configForms', {
    get: ns => {
      assert.equal(ns, 'consult-advisor')
      return {
        getSnapshot: () => ({
          status: 'ready',
          writable: true,
          value: {
            enabled: true,
            provider: 'antigravity',
            model: 'gemini-4-hydrogen-medium',
            reasoningEffort: '',
          },
        }),
        subscribe: () => () => {},
        async mutate(ops) {
          mutates.push(ops)
          return true
        },
      }
    },
  })
  const modelsNamespace = {
    async catalog() {
        return {
          ok: true,
          value: {
            groups: [
              {
                id: 'antigravity',
                name: 'Antigravity',
                models: [{ id: 'gemini-4-hydrogen', name: 'Gemini 4 Hydrogen' }],
              },
              {
                id: 'deepseek',
                name: 'DeepSeek',
                models: [{ id: 'deepseek-chat', name: 'DeepSeek V4.1' }],
              },
            ],
          },
        }
    },
  }
  ctx.provide('remote', { models: modelsNamespace })
  ctx.provide('remote.models', modelsNamespace)
  ctx.provide('slots', {
    inject: (_name, fn) => fn(),
    register: (meta, component) => {
      registrations.push({ meta, component })
      return () => {}
    },
  })

  mod.apply(ctx)

  assert.equal(registrations.find(r => r.meta.name === 'conversation.input.model.options'), undefined, '不再挤占主模型选择菜单')
  const capsuleReg = registrations.find(r => r.meta.name === 'conversation.input.right')
  assert.ok(capsuleReg, 'should register conversation.input.right')

  let tree = harness.render(capsuleReg.component, { locked: false, sessionId: 'sess-1' })
  await flush()
  tree = harness.rerender()
  const capsuleBtn = findNodes(tree, n => n.type === 'button' && n.props?.className === 'ca-capsule')[0]
  assert.ok(capsuleBtn, 'should render ca-capsule trigger button')
  assert.equal(capsuleBtn.props['data-state'], 'on')
  assert.ok(findNodes(capsuleBtn, n => n.props?.className === 'ca-capsuleCaret').length === 1, 'should render dsh-image-gen aligned caret')
  const rowTexts = collectText(capsuleBtn)
  assert.ok(rowTexts.some(text => text.includes('gemini-4-hydrogen-medium')), `expected current model in capsule, got ${JSON.stringify(rowTexts)}`)
  assert.ok(!rowTexts.includes('未开启'), 'should not show 未开启 when enabled=true')

  // 点击胶囊打开悬浮控制面板。
  capsuleBtn.props.onClick()
  tree = harness.rerender()
  await flush()
  tree = harness.rerender()

  assert.equal(tree.props['data-advisor-open'], 'true')
  const pop = findNodes(tree, n => n.props?.['data-advisor-popover'] === 'true')[0]
  assert.ok(pop, 'should render advisor control popover')
  const switchBtns = findNodes(pop, n => n.type === 'button' && n.props?.role === 'switch')
  const headerSwitch = switchBtns.filter(n => n.props?.['aria-label'] === '关闭顾问' || n.props?.['aria-label'] === '开启顾问')
  assert.equal(headerSwitch.length, 1, 'open popover should expose a single header switch')
  const finalReviewSwitch = switchBtns.filter(n => n.props?.['data-final-review'] !== undefined)
  assert.equal(finalReviewSwitch.length, 1, 'popover should expose the 交付前审阅 switch')
  assert.equal(finalReviewSwitch[0].props['data-final-review'], 'true', 'final review defaults to on')
  assert.equal(finalReviewSwitch[0].props.disabled, false, 'switch is usable while advisor is on')

  // 点「更换」钻入模型选择器。
  const pickModelBtn = findNodes(pop, n => n.type === 'button' && n.props?.['data-action'] === 'capsule-pick-model')[0]
  assert.ok(pickModelBtn)
  pickModelBtn.props.onClick()
  tree = harness.rerender()

  const panelTexts = collectText(tree)
  assert.ok(panelTexts.includes('选择顾问模型'))
  assert.ok(panelTexts.includes('Gemini 4 Hydrogen'), `expected default provider model in panel, got ${JSON.stringify(panelTexts)}`)
  assert.ok(!panelTexts.includes('DeepSeek V4.1'), 'other provider models stay hidden until tab switched or searched')
  assert.ok(!panelTexts.includes('没有可用的模型目录。'), 'should not show empty catalog message when catalog has models')

  // 点击横向来源标签切到 DeepSeek。
  const tabs = findNodes(tree, n => n.type === 'button' && n.props?.className === 'ca-menuTab')
  const deepseekTab = tabs.find(b => collectText(b).includes('DeepSeek'))
  assert.ok(deepseekTab, 'DeepSeek horizontal tab should exist')
  deepseekTab.props.onClick()
  tree = harness.rerender()
  assert.ok(collectText(tree).includes('DeepSeek V4.1'))

  // 点击选择第二个模型，同步写入 provider + model + route + enabled 并返回主面板。
  const modelBtns = findNodes(tree, n => n.type === 'button' && n.props?.className === 'ca-menuItem')
  const deepseekBtn = modelBtns.find(b => collectText(b).includes('DeepSeek V4.1'))
  assert.ok(deepseekBtn, 'DeepSeek V4.1 button should exist')
  deepseekBtn.props.onClick()
  await flush()
  tree = harness.rerender()

  assert.equal(mutates.length, 1)
  assert.deepEqual(JSON.parse(JSON.stringify(mutates[0])), [
    { op: 'set', path: ['provider'], value: 'deepseek' },
    { op: 'set', path: ['model'], value: 'deepseek-chat' },
    { op: 'set', path: ['route'], value: 'deepseek/deepseek-chat' },
    { op: 'set', path: ['enabled'], value: true },
  ])
  assert.ok(findNodes(tree, n => n.props?.['data-pane'] === 'home').length === 1, '选完模型应切回胶囊快捷面板')

  // 设置页同样能读到配置与模型列表（点击「更换模型」展开统一搜索分组选择器）。
  harness.unmount()
  const sectionReg = registrations.find(r => r.meta.name === 'settings.section')
  assert.ok(sectionReg, 'should register settings.section')
  let sectionTree = harness.render(sectionReg.component, {})
  await flush()
  sectionTree = harness.rerender()
  const pickBtn = findNodes(sectionTree, n => n.type === 'button' && n.props?.['data-action'] === 'pick-advisor')[0]
  assert.ok(pickBtn, 'settings should expose pick-advisor button')
  pickBtn.props.onClick()
  sectionTree = harness.rerender()
  const sectionTexts = collectText(sectionTree)
  assert.ok(sectionTexts.includes('Gemini 4 Hydrogen'), `expected default provider model in settings picker, got ${JSON.stringify(sectionTexts)}`)
  assert.ok(!sectionTexts.includes('没有可用的模型目录。'))
  const sectionTabs = findNodes(sectionTree, n => n.type === 'button' && n.props?.className === 'ca-menuTab')
  const sectionDeepseekTab = sectionTabs.find(b => collectText(b).includes('DeepSeek'))
  sectionDeepseekTab.props.onClick()
  sectionTree = harness.rerender()
  assert.ok(collectText(sectionTree).includes('DeepSeek V4.1'))

  // 预算上限与决策日志开关：默认不限上限、日志默认开。
  const budgetFields = findNodes(sectionTree, n => n.props?.['data-budget-field'] !== undefined)
  assert.equal(budgetFields.length, 2, 'settings should expose session and daily budget inputs')
  assert.equal(budgetFields[0].props.value, '', '0 must render as an empty input (unlimited)')
  const decisionLogSwitch = findNodes(sectionTree, n => n.props?.['data-decision-log'] !== undefined)[0]
  assert.ok(decisionLogSwitch, 'settings should expose the decision log switch')
  assert.equal(decisionLogSwitch.props['data-decision-log'], 'true', 'decision log defaults to on')

  harness.unmount()
  ctx.dispose()
})

test('slots 先于 configForms/remote 就绪时，晚到服务仍能驱动模型目录与配置显示', async () => {
  const harness = createReactHarness()
  const mod = loadClientModule(harness.react)
  const ctx = createCordisLikeCtx()
  const registrations = []

  // 先只提供 slots，其余服务稍后才就绪。
  ctx.provide('slots', {
    inject: (_name, fn) => fn(),
    register: (meta, component) => {
      registrations.push({ meta, component })
      return () => {}
    },
  })

  mod.apply(ctx)

  const capsuleReg = registrations.find(r => r.meta.name === 'conversation.input.right')
  let tree = harness.render(capsuleReg.component, { locked: false })

  // 先点开胶囊再进模型选择器（此时 remote 还没就绪）。
  findNodes(tree, n => n.type === 'button' && n.props?.className === 'ca-capsule')[0].props.onClick()
  tree = harness.rerender()
  findNodes(tree, n => n.type === 'button' && n.props?.['data-action'] === 'capsule-pick-model')[0].props.onClick()
  tree = harness.rerender()
  assert.ok(collectText(tree).includes('读取中…'))

  // 随后 configForms 和 remote 就绪。
  ctx.provide('configForms', {
    get: () => ({
      getSnapshot: () => ({
        status: 'ready',
        writable: true,
        value: { enabled: true, provider: 'antigravity', model: 'gemini-4-hydrogen', reasoningEffort: '' },
      }),
      subscribe: () => () => {},
    }),
  })
  const modelsNamespace = {
    async catalog() {
        return {
          ok: true,
          value: {
            groups: [{ id: 'antigravity', name: 'Antigravity', models: [{ id: 'gemini-4-hydrogen', name: 'Gemini 4 Hydrogen' }] }],
          },
        }
    },
  }
  ctx.provide('remote', { models: modelsNamespace })
  ctx.provide('remote.models', modelsNamespace)

  tree = harness.rerender()
  await flush()
  tree = harness.rerender()

  const texts = collectText(tree)
  assert.ok(texts.includes('Gemini 4 Hydrogen'), `expected model after late remote arrival, got ${JSON.stringify(texts)}`)
  assert.ok(!texts.includes('没有可用的模型目录。'))
  harness.unmount()
  ctx.dispose()
})

test('modelCatalog 返回错误时显示读取失败而非空目录', async () => {
  const harness = createReactHarness()
  const mod = loadClientModule(harness.react)
  const ctx = createCordisLikeCtx()
  const registrations = []

  const modelsNamespace = {
    async catalog() {
        return { ok: false, error: { code: 'INTERNAL', message: 'boom' } }
    },
  }
  ctx.provide('remote', { models: modelsNamespace })
  ctx.provide('remote.models', modelsNamespace)
  ctx.provide('slots', {
    inject: (_name, fn) => fn(),
    register: (meta, component) => {
      registrations.push({ meta, component })
      return () => {}
    },
  })

  mod.apply(ctx)

  const capsuleReg = registrations.find(r => r.meta.name === 'conversation.input.right')
  let tree = harness.render(capsuleReg.component, { locked: false })
  findNodes(tree, n => n.type === 'button' && n.props?.className === 'ca-capsule')[0].props.onClick()
  tree = harness.rerender()
  findNodes(tree, n => n.type === 'button' && n.props?.['data-action'] === 'capsule-pick-model')[0].props.onClick()
  tree = harness.rerender()
  await flush()
  tree = harness.rerender()

  const texts = collectText(tree)
  assert.ok(texts.includes('读取模型目录失败。'), `expected failure message, got ${JSON.stringify(texts)}`)
  assert.ok(!texts.includes('没有可用的模型目录。'))
  harness.unmount()
  ctx.dispose()
})

/**
 * 打开胶囊里的「选择顾问模型」面板并把面板文本取回来。
 *
 * @param {object} harness 假 React 驱动器。
 * @param {object} tree 当前组件树。
 * @returns {Promise<string[]>} 面板上的文本片段。
 */
async function openModelPickerTexts(harness, tree) {
  findNodes(tree, n => n.type === 'button' && n.props?.className === 'ca-capsule')[0].props.onClick()
  tree = harness.rerender()
  findNodes(tree, n => n.type === 'button' && n.props?.['data-action'] === 'capsule-pick-model')[0].props.onClick()
  tree = harness.rerender()
  await flush()
  tree = harness.rerender()
  return collectText(tree)
}

test('目录读取的四态可区分：有数据 / 真实空目录 / 服务未就绪 / 调用异常失败', async () => {
  const harness = createReactHarness()
  const mod = loadClientModule(harness.react)
  const load = mod.__catalog.loadCatalogFromRemote

  // 1) 有数据
  const withData = await load({
    models: {
      async catalog() {
        return { ok: true, value: { groups: [{ id: 'antigravity', name: 'Antigravity', models: [{ id: 'gemini-4-neon', name: 'Neon' }] }], failures: [] } }
      },
    },
  })
  assert.equal(withData.error, undefined, '有数据不应带错误标记')
  assert.equal(withData.groups.length, 1)

  // 2) 真实空目录（目录确实没有模型，且没有 provider 失败）
  const empty = await load({
    models: {
      async catalog() {
        return { ok: true, value: { groups: [], failures: [] } }
      },
    },
  })
  assert.equal(empty.error, undefined, '真实空目录不应报失败')
  assert.equal(empty.groups.length, 0)

  // 3) 服务未就绪：没有 models 命名空间（只有旧的 session 接口）
  const notReady = await load({ session: { async modelCatalog() { return { ok: true, value: { groups: [] } } } } })
  assert.equal(notReady.error, 'no_remote', '缺少 models 命名空间应判服务未就绪')
  assert.equal(notReady.groups.length, 0)

  // 4) 调用异常失败：宿主返回 ok:false
  const failed = await load({ models: { async catalog() { return { ok: false, error: { code: 'INTERNAL', message: 'boom' } } } } })
  assert.equal(failed.error, 'catalog_failed')

  // 5) 调用异常失败：调用抛错
  const threw = await load({ models: { async catalog() { throw new Error('boom') } } })
  assert.equal(threw.error, 'catalog_failed')

  // 6) 调用异常失败：载荷结构非法
  const malformed = await load({ models: { async catalog() { return { ok: true, value: { groups: 'not-an-array' } } } } })
  assert.equal(malformed.error, 'catalog_failed')

  // 7) 调用异常失败：所有 provider 都失败（空目录 + 有 failures）
  const allFailed = await load({
    models: {
      async catalog() {
        return { ok: true, value: { groups: [], failures: [{ id: 'antigravity', name: 'Antigravity', message: 'boom' }] } }
      },
    },
  })
  assert.equal(allFailed.error, 'catalog_failed', '全 provider 失败不应被当成空目录')

  // 8) 部分 provider 失败但仍有可用模型 → 仍是有数据
  const partly = await load({
    models: {
      async catalog() {
        return {
          ok: true,
          value: {
            groups: [{ id: 'antigravity', name: 'Antigravity', models: [{ id: 'gemini-4-neon', name: 'Neon' }] }],
            failures: [{ id: 'broken', name: 'Broken', message: 'boom' }],
          },
        }
      },
    },
  })
  assert.equal(partly.error, undefined, '个别 provider 失败不应报整体失败')
  assert.equal(partly.groups.length, 1)

  harness.unmount()
})

test('models 命名空间缺失（服务未就绪）时先读取中、超时后显示服务未就绪而非读取失败', async () => {
  const harness = createReactHarness()
  const scheduled = []
  const mod = loadClientModule(harness.react, {
    setTimeout(fn, delay) {
      const handle = { fn, delay, cleared: false, unref() {} }
      scheduled.push(handle)
      return handle
    },
    clearTimeout(handle) {
      if (handle) handle.cleared = true
    },
  })
  const ctx = createCordisLikeCtx()
  const registrations = []

  // 只有旧的 `remote.session.modelCatalog()`：0.3 已把它从 session 命名空间移除，
  // 插件必须把「服务未就绪」与「读取失败」区分开，且不得回退调用旧接口。
  ctx.provide('remote', {
    session: {
      async modelCatalog() {
        return { ok: true, value: { groups: [{ id: 'antigravity', name: 'Antigravity', models: [{ id: 'gemini-4-neon', name: 'Neon' }] }] } }
      },
    },
  })
  ctx.provide('slots', {
    inject: (_name, fn) => fn(),
    register: (meta, component) => { registrations.push({ meta, component }); return () => {} },
  })

  mod.apply(ctx)
  assert.equal(scheduled.length, 1, '缺少 models 命名空间时应启动等待收口计时器')
  const waitTimer = scheduled[0]

  const capsuleReg = registrations.find(r => r.meta.name === 'conversation.input.right')
  assert.ok(capsuleReg, '客户端在缺少 models 命名空间时仍应挂载')
  let tree = harness.render(capsuleReg.component, { locked: false })
  const pendingTexts = await openModelPickerTexts(harness, tree)
  assert.ok(pendingTexts.includes('读取中…'), `等待窗口内应显示读取中, got ${JSON.stringify(pendingTexts)}`)

  // 模拟等待窗口到期：应调用 loadCatalog 并收口为「服务未就绪」，而非「读取失败」。
  waitTimer.fn()
  tree = harness.rerender()
  await flush()
  tree = harness.rerender()
  const texts = collectText(tree)
  assert.ok(texts.includes('模型目录服务尚未就绪。'), `超时后应显示服务未就绪文案, got ${JSON.stringify(texts)}`)
  assert.ok(!texts.includes('读取模型目录失败。'), `服务未就绪不应报读取失败, got ${JSON.stringify(texts)}`)
  assert.ok(!texts.includes('Gemini 4 Neon'), '旧 session 接口不应再被使用')
  harness.unmount()
  ctx.dispose()
})

test('仅通过聚合 remote.models 提供目录时立即就绪且无需等待计时器', async () => {
  const harness = createReactHarness()
  const scheduled = []
  const mod = loadClientModule(harness.react, {
    setTimeout(fn, delay) {
      const handle = { fn, delay, cleared: false, unref() {} }
      scheduled.push(handle)
      return handle
    },
    clearTimeout(handle) {
      if (handle) handle.cleared = true
    },
  })
  const ctx = createCordisLikeCtx()
  const registrations = []

  // 只注入聚合 `remote`（自带 models.catalog），未单独注入 `remote.models` 键。
  ctx.provide('remote', {
    models: {
      async catalog() {
        return { ok: true, value: { groups: [{ id: 'antigravity', name: 'Antigravity', models: [{ id: 'gemini-4-neon', name: 'Gemini 4 Neon' }] }] } }
      },
    },
  })
  ctx.provide('slots', {
    inject: (_name, fn) => fn(),
    register: (meta, component) => { registrations.push({ meta, component }); return () => {} },
  })

  mod.apply(ctx)

  assert.equal(scheduled.length, 0, '聚合 remote.models 已就绪时不应再启动等待计时器')
  const capsuleReg = registrations.find(r => r.meta.name === 'conversation.input.right')
  let tree = harness.render(capsuleReg.component, { locked: false })
  const texts = await openModelPickerTexts(harness, tree)
  assert.ok(texts.includes('Gemini 4 Neon'), `仅聚合 remote.models 时应立即拉到模型, got ${JSON.stringify(texts)}`)
  harness.unmount()
  ctx.dispose()
})

test('Cordis 4.2 严格 Proxy 回归：仅 inject ["remote"] 读 .models 会抛错，必须经 ["remote","remote.models"] 安全读取且不炸崩胶囊与设置页', async () => {
  const harness = createReactHarness()
  const mod = loadClientModule(harness.react)
  const registrations = []

  const realModels = {
    async catalog() {
      return {
        ok: true,
        value: {
          groups: [{ id: 'antigravity', name: 'Antigravity', models: [{ id: 'gemini-4-neon', name: 'Gemini 4 Neon' }] }],
        },
      }
    },
  }

  // 模拟真实 DSH 0.3 / Cordis 4.2 的严格依赖代理：
  // 只有当 inject 同时声明了 'remote' 与 'remote.models'，scope.remote.models 才允许读取；
  // 仅声明 ['remote'] 时读取 .models 会同步抛出 cannot get property "remote.models" without inject。
  const strictRemoteFor = deps => new Proxy({}, {
    get(_target, prop) {
      if (prop === 'models') {
        if (!deps.includes('remote.models')) {
          throw new Error('cannot get property "remote.models" without inject')
        }
        return realModels
      }
      return undefined
    },
  })

  const disposers = []
  const strictCtx = {
    inject(deps, cb) {
      const scope = {
        effect(fn) {
          const cleanup = fn()
          if (typeof cleanup === 'function') disposers.push(cleanup)
          return cleanup ?? (() => {})
        },
      }
      if (deps.includes('remote')) {
        scope.remote = strictRemoteFor(deps)
      }
      if (deps.includes('slots')) {
        scope.slots = {
          inject: (_name, fn) => fn(),
          register: (meta, component) => { registrations.push({ meta, component }); return () => {} },
        }
      }
      if (deps.includes('locale')) {
        scope.locale = { getSnapshot: () => ({ active: 'zh-CN' }), subscribe: () => () => {} }
      }
      if (deps.includes('configForms')) {
        scope.configForms = {
          get: () => ({
            getSnapshot: () => ({ status: 'ready', writable: true, value: { enabled: true, provider: '', model: '' } }),
            subscribe: () => () => {},
            mutate: async () => true,
          }),
        }
      }
      if (deps.every(d => d === 'remote' || d === 'remote.models' || d === 'slots' || d === 'locale' || d === 'configForms')) {
        cb(scope)
      }
    },
    effect(fn) {
      const cleanup = fn()
      if (typeof cleanup === 'function') disposers.push(cleanup)
      return cleanup ?? (() => {})
    },
    dispose() {
      for (const fn of disposers.splice(0)) fn()
    },
  }

  mod.apply(strictCtx)

  const capsuleReg = registrations.find(r => r.meta.name === 'conversation.input.right')
  assert.ok(capsuleReg, '严格 Proxy 下胶囊应正常注册')
  let tree = harness.render(capsuleReg.component, { locked: false })
  const texts = await openModelPickerTexts(harness, tree)
  assert.ok(texts.includes('Gemini 4 Neon'), `严格 Proxy 下胶囊应正常拉到模型目录, got ${JSON.stringify(texts)}`)

  harness.unmount()

  const settingsReg = registrations.find(r => r.meta.name === 'settings.section')
  assert.ok(settingsReg, '严格 Proxy 下设置页应正常注册')
  let sTree = harness.render(settingsReg.component, {})
  await flush()
  sTree = harness.rerender()
  const sTexts = collectText(sTree)
  assert.ok(sTexts.includes('顾问模型') && sTexts.includes('选择模型'), `严格 Proxy 下设置页应正常渲染不白屏, got ${JSON.stringify(sTexts)}`)

  harness.unmount()
  strictCtx.dispose()
})

test('等待 models 命名空间期间卸载插件会清理等待计时器', async () => {
  const harness = createReactHarness()
  const scheduled = []
  const mod = loadClientModule(harness.react, {
    setTimeout(fn, delay) {
      const handle = { fn, delay, cleared: false, unref() {} }
      scheduled.push(handle)
      return handle
    },
    clearTimeout(handle) {
      if (handle) handle.cleared = true
    },
  })
  const ctx = createCordisLikeCtx()
  mod.apply(ctx)
  assert.equal(scheduled.length, 1, '未注入 models 命名空间时应注册等待计时器')
  assert.equal(scheduled[0].cleared, false)

  ctx.dispose()
  assert.equal(scheduled[0].cleared, true, '卸载插件时必须 clearTimeout 防止残留计时器')
  harness.unmount()
})

test('目录为空是真实空目录，与读取失败分别呈现', async () => {
  const harness = createReactHarness()
  const mod = loadClientModule(harness.react)
  const ctx = createCordisLikeCtx()
  const registrations = []

  const modelsNamespace = {
    async catalog() {
      return { ok: true, value: { groups: [], failures: [], default: {}, routableProviders: [] } }
    },
  }
  ctx.provide('remote', { models: modelsNamespace })
  ctx.provide('remote.models', modelsNamespace)
  ctx.provide('slots', {
    inject: (_name, fn) => fn(),
    register: (meta, component) => { registrations.push({ meta, component }); return () => {} },
  })

  mod.apply(ctx)

  const capsuleReg = registrations.find(r => r.meta.name === 'conversation.input.right')
  let tree = harness.render(capsuleReg.component, { locked: false })
  const texts = await openModelPickerTexts(harness, tree)
  assert.ok(texts.includes('没有可用的模型目录。'), `真实空目录应显示空目录文案, got ${JSON.stringify(texts)}`)
  assert.ok(!texts.includes('读取模型目录失败。'), `真实空目录不应报读取失败, got ${JSON.stringify(texts)}`)
  harness.unmount()
  ctx.dispose()
})

test('所有 provider 都读取失败时按读取失败呈现，不当成空目录', async () => {
  const harness = createReactHarness()
  const mod = loadClientModule(harness.react)
  const ctx = createCordisLikeCtx()
  const registrations = []

  const modelsNamespace = {
    async catalog() {
      return {
        ok: true,
        value: {
          groups: [],
          failures: [{ id: 'antigravity', name: 'Antigravity', message: 'boom' }],
          default: {},
          routableProviders: [],
        },
      }
    },
  }
  ctx.provide('remote', { models: modelsNamespace })
  ctx.provide('remote.models', modelsNamespace)
  ctx.provide('slots', {
    inject: (_name, fn) => fn(),
    register: (meta, component) => { registrations.push({ meta, component }); return () => {} },
  })

  mod.apply(ctx)

  const capsuleReg = registrations.find(r => r.meta.name === 'conversation.input.right')
  let tree = harness.render(capsuleReg.component, { locked: false })
  const texts = await openModelPickerTexts(harness, tree)
  assert.ok(texts.includes('读取模型目录失败。'), `全 provider 失败应报读取失败, got ${JSON.stringify(texts)}`)
  harness.unmount()
  ctx.dispose()
})

test('部分 provider 失败但仍有可用模型时照常显示模型', async () => {
  const harness = createReactHarness()
  const mod = loadClientModule(harness.react)
  const ctx = createCordisLikeCtx()
  const registrations = []

  const modelsNamespace = {
    async catalog() {
      return {
        ok: true,
        value: {
          groups: [{ id: 'antigravity', name: 'Antigravity', models: [{ id: 'gemini-4-neon', name: 'Gemini 4 Neon' }] }],
          failures: [{ id: 'broken', name: 'Broken', message: 'boom' }],
          default: {},
          routableProviders: ['antigravity'],
        },
      }
    },
  }
  ctx.provide('remote', { models: modelsNamespace })
  ctx.provide('remote.models', modelsNamespace)
  ctx.provide('slots', {
    inject: (_name, fn) => fn(),
    register: (meta, component) => { registrations.push({ meta, component }); return () => {} },
  })

  mod.apply(ctx)

  const capsuleReg = registrations.find(r => r.meta.name === 'conversation.input.right')
  let tree = harness.render(capsuleReg.component, { locked: false })
  const texts = await openModelPickerTexts(harness, tree)
  assert.ok(texts.includes('Gemini 4 Neon'), `可用模型应照常显示, got ${JSON.stringify(texts)}`)
  assert.ok(!texts.includes('读取模型目录失败。'), '个别 provider 失败不应报整体读取失败')
  harness.unmount()
  ctx.dispose()
})

test('models 命名空间晚到时自动重拉目录', async () => {
  const harness = createReactHarness()
  const mod = loadClientModule(harness.react)
  const ctx = createCordisLikeCtx()
  const registrations = []

  ctx.provide('slots', {
    inject: (_name, fn) => fn(),
    register: (meta, component) => { registrations.push({ meta, component }); return () => {} },
  })

  mod.apply(ctx)

  const capsuleReg = registrations.find(r => r.meta.name === 'conversation.input.right')
  assert.ok(capsuleReg, '客户端应挂载')
  let tree = harness.render(capsuleReg.component, { locked: false })
  tree = harness.rerender()
  const before = collectText(tree)
  assert.ok(!before.includes('Gemini 4 Neon'), '命名空间未到时不应显示模型')

  // 命名空间后来才挂上。
  const modelsNamespace = {
    async catalog() {
      return { ok: true, value: { groups: [{ id: 'antigravity', name: 'Antigravity', models: [{ id: 'gemini-4-neon', name: 'Gemini 4 Neon' }] }] } }
    },
  }
  ctx.provide('remote', { models: modelsNamespace })
  ctx.provide('remote.models', modelsNamespace)

  tree = harness.rerender()
  await flush()
  tree = harness.rerender()
  findNodes(tree, n => n.type === 'button' && n.props?.className === 'ca-capsule')[0].props.onClick()
  tree = harness.rerender()
  findNodes(tree, n => n.type === 'button' && n.props?.['data-action'] === 'capsule-pick-model')[0].props.onClick()
  tree = harness.rerender()
  await flush()
  tree = harness.rerender()

  const texts = collectText(tree)
  assert.ok(texts.includes('Gemini 4 Neon'), `命名空间晚到后应显示模型, got ${JSON.stringify(texts)}`)
  harness.unmount()
  ctx.dispose()
})

test('胶囊面板在未开启时展示一次性提示，子代理会话中隐藏', async () => {
  const harness = createReactHarness()
  const mod = loadClientModule(harness.react)
  const ctx = createCordisLikeCtx()
  const registrations = []

  ctx.provide('configForms', {
    get: () => ({
      getSnapshot: () => ({
        status: 'ready',
        writable: true,
        value: { enabled: false, provider: '', model: '', reasoningEffort: '' },
      }),
      subscribe: () => () => {},
    }),
  })
  ctx.provide('slots', {
    inject: (_name, fn) => fn(),
    register: (meta, component) => {
      registrations.push({ meta, component })
      return () => {}
    },
  })

  mod.apply(ctx)
  const capsuleReg = registrations.find(r => r.meta.name === 'conversation.input.right')

  // 子代理会话返回 null。
  const subTree = harness.render(capsuleReg.component, {
    locked: false,
    useSession: sel => sel({ subagent: { id: 'child-1' } }),
  })
  assert.equal(subTree, null)
  harness.unmount()

  // 顶层会话未开启且未选模型时打开胶囊应看到提示文字。
  let tree = harness.render(capsuleReg.component, {
    locked: false,
    useSession: sel => sel({ subagent: null }),
  })
  findNodes(tree, n => n.type === 'button' && n.props?.className === 'ca-capsule')[0].props.onClick()
  tree = harness.rerender()
  assert.ok(collectText(tree).some(t => t.includes('工具结果')))

  harness.unmount()
  ctx.dispose()
})

test('胶囊面板支持按提供方分组、搜索过滤、思考深度、策略与生效范围切换', async () => {
  const harness = createReactHarness()
  const mod = loadClientModule(harness.react)
  const ctx = createCordisLikeCtx()
  const registrations = []
  const mutates = []

  const formState = {
    enabled: false,
    provider: 'workbuddy',
    model: 'hy4flash-free',
    reasoningEffort: 'high',
  }
  const listeners = new Set()
  ctx.provide('configForms', {
    get: () => ({
      getSnapshot: () => ({ status: 'ready', writable: true, value: { ...formState } }),
      subscribe: fn => {
        listeners.add(fn)
        return () => listeners.delete(fn)
      },
      async mutate(ops) {
        mutates.push(ops)
        for (const op of ops) formState[op.path[0]] = op.value
        listeners.forEach(fn => fn())
        return true
      },
    }),
  })
  const modelsNamespace = {
    async catalog() {
        return {
          ok: true,
          value: {
            groups: [
              {
                id: 'workbuddy',
                name: 'WorkBuddy Global',
                models: [
                  {
                    id: 'hy4flash-free',
                    name: 'Hy4 flash',
                    reasoning: { efforts: [{ id: 'low', name: 'Low' }, { id: 'high', name: 'High' }] },
                  },
                  { id: 'minimax-m4', name: 'MiniMax-M4' },
                  { id: 'glm-5.4', name: 'GLM-5.4' },
                ],
              },
              {
                id: 'antigravity',
                name: 'Antigravity',
                models: [
                  { id: 'gemini-4-hydrogen', name: 'Gemini-4-Hydrogen' },
                  { id: 'gemini-4-argon', name: 'Gemini-4-Argon' },
                ],
              },
            ],
          },
        }
    },
  }
  ctx.provide('remote', { models: modelsNamespace })
  ctx.provide('remote.models', modelsNamespace)
  ctx.provide('slots', {
    inject: (_name, fn) => fn(),
    register: (meta, component) => {
      registrations.push({ meta, component })
      return () => {}
    },
  })

  mod.apply(ctx)

  // 1. 关闭状态下进入设置页，摘要卡应明确显示“已关闭（记住上次：...）”，且推理强度胶囊禁用。
  const sectionReg = registrations.find(r => r.meta.name === 'settings.section')
  let sectionTree = harness.render(sectionReg.component, {})
  await flush()
  sectionTree = harness.rerender()
  assert.ok(collectText(sectionTree).some(t => t.includes('已关闭（记住上次：WorkBuddy Global · Hy4 flash）')))
  const effortOffPills = findNodes(sectionTree, n => n.type === 'button' && n.props?.className === 'ca-menuEffortPill')
  assert.ok(effortOffPills.length >= 2)
  assert.equal(effortOffPills[0].props.disabled, true)
  harness.unmount()

  // 2. 在对话框胶囊打开悬浮面板，切换思考深度、策略、搜索并选模型。
  formState.enabled = true
  const capsuleReg = registrations.find(r => r.meta.name === 'conversation.input.right')
  let menuTree = harness.render(capsuleReg.component, { locked: false, sessionId: 'sess-2' })
  await flush()
  menuTree = harness.rerender()
  findNodes(menuTree, n => n.type === 'button' && n.props?.className === 'ca-capsule')[0].props.onClick()
  menuTree = harness.rerender()
  await flush()
  menuTree = harness.rerender()

  // 首页展示「顾问设置」、思考深度胶囊只列出 Hy4 flash 支持的默认/Low/High。
  assert.ok(collectText(menuTree).includes('顾问设置'))
  const effortPills = findNodes(menuTree, n => n.type === 'button' && n.props?.className === 'ca-menuEffortPill' && !n.props?.['data-step-preset'])
  assert.deepEqual(effortPills.map(p => collectText(p)[0]), ['默认', 'Low', 'High'])
  const effortStrip = findNodes(menuTree, n => typeof n.props?.className === 'string' && n.props.className.split(' ').includes('ca-effortStrip'))
  assert.equal(effortStrip.length, 1, 'effort choices use the wrapping strip class')
  effortPills[1].props.onClick()
  await flush()
  menuTree = harness.rerender()
  assert.equal(formState.reasoningEffort, 'low')

  // 切换协作模式为定时巡检并点选 15 步。
  findNodes(menuTree, n => n.type === 'button' && n.props?.['data-menu-strategy'] === 'proactive')[0].props.onClick()
  await flush()
  menuTree = harness.rerender()
  assert.equal(formState.strategy, 'proactive')
  findNodes(menuTree, n => n.type === 'button' && n.props?.['data-step-preset'] === '15')[0].props.onClick()
  await flush()
  menuTree = harness.rerender()
  assert.equal(formState.reviewEverySteps, 15)

  // 点「更换」钻入模型选择器：默认只展开当前来源（WorkBuddy Global），横向标签含 Antigravity 与全部。
  findNodes(menuTree, n => n.type === 'button' && n.props?.['data-action'] === 'capsule-pick-model')[0].props.onClick()
  menuTree = harness.rerender()
  assert.equal(findNodes(menuTree, n => n.props?.className === 'ca-menuList').length, 1)
  const tabs = findNodes(menuTree, n => n.type === 'button' && n.props?.className === 'ca-menuTab')
  assert.deepEqual(tabs.map(tab => collectText(tab)[0]), ['WorkBuddy Global', 'Antigravity', '全部'])
  assert.ok(collectText(menuTree).includes('MiniMax-M4'))
  assert.ok(!collectText(menuTree).includes('Gemini-4-Argon'), '未切标签前不把其他来源铺开拉长列表')

  // 点击 Antigravity 横向标签，切到 Antigravity 模型列表。
  tabs[1].props.onClick()
  menuTree = harness.rerender()
  assert.ok(collectText(menuTree).includes('Gemini-4-Argon'))
  assert.ok(!collectText(menuTree).includes('MiniMax-M4'))

  // 横向标签条通过原生非被动 wheel 监听与左右步进按钮横向滑动。
  const tabBar = findNodes(menuTree, n => n.props?.className === 'ca-menuTabs')[0]
  const domListeners = new Map()
  const fakeScrollEl = {
    scrollWidth: 400,
    clientWidth: 200,
    scrollLeft: 10,
    addEventListener(type, fn, opts) {
      domListeners.set(type, { fn, opts })
    },
  }
  tabBar.props.ref(fakeScrollEl)
  assert.equal(domListeners.get('wheel').opts.passive, false)
  let prevented = false
  let stopped = false
  domListeners.get('wheel').fn({
    deltaX: 0,
    deltaY: 45,
    preventDefault: () => { prevented = true },
    stopPropagation: () => { stopped = true },
  })
  assert.equal(fakeScrollEl.scrollLeft, 55)
  assert.equal(prevented, true)
  assert.equal(stopped, true)

  const scrollBtns = findNodes(menuTree, n => n.type === 'button' && n.props?.className === 'ca-scrollBtn')
  assert.ok(scrollBtns.length >= 2)
  const stepTarget = { scrollLeft: 10 }
  scrollBtns.at(-1).props.onClick({
    currentTarget: { parentElement: { querySelector: () => stepTarget } },
  })
  assert.equal(stepTarget.scrollLeft, 130)

  // 搜索框过滤模型。
  const searchInput = findNodes(menuTree, n => n.type === 'input' && n.props?.className === 'ca-menuSearch')[0]
  assert.ok(searchInput, '超过 4 个模型时应渲染搜索框')
  searchInput.props.onChange({ target: { value: 'argon' } })
  menuTree = harness.rerender()
  const filteredBtns = findNodes(menuTree, n => n.type === 'button' && n.props?.className === 'ca-menuItem')
  assert.ok(filteredBtns.some(b => collectText(b).includes('Gemini-4-Argon')))
  assert.ok(!filteredBtns.some(b => collectText(b).includes('MiniMax-M4')))

  // 面板顶部开关切换关闭，只写 enabled=false，保留上次模型供后续恢复。
  const headerSwitch = findNodes(menuTree, n => n.type === 'button' && n.props?.role === 'switch')[0]
  assert.equal(headerSwitch.props['aria-checked'], true)
  headerSwitch.props.onClick()
  await flush()
  assert.equal(formState.enabled, false)
  assert.equal(formState.model, 'hy4flash-free')

  // 搜索清除按钮也能清回空串。
  const clearBtn = findNodes(menuTree, n => n.type === 'button' && n.props?.className === 'ca-menuSearchClear')[0]
  assert.ok(clearBtn)
  clearBtn.props.onClick()
  menuTree = harness.rerender()
  assert.equal(findNodes(menuTree, n => n.type === 'button' && n.props?.className === 'ca-menuSearchClear').length, 0)

  // 点「返回」回首页后，右侧开关仍可直接一键开启。
  findNodes(menuTree, n => n.type === 'button' && n.props?.['data-action'] === 'capsule-back')[0].props.onClick()
  menuTree = harness.rerender()
  const rootSwitch = findNodes(menuTree, n => n.type === 'button' && n.props?.role === 'switch')[0]
  assert.ok(rootSwitch)
  assert.equal(rootSwitch.props['aria-checked'], false)
  rootSwitch.props.onClick()
  await flush()
  assert.equal(formState.enabled, true)

  harness.unmount()
  ctx.dispose()
})

test('设置页支持测活按钮、三档策略切换与指定主模型多选', async () => {
  const harness = createReactHarness()
  const probeCalls = []
  let nextProbeResponse = { ok: true, status: 'ok', route: 'custom-gpt/gpt-6.2-sol', durationMs: 1250, replyPreview: 'OK' }
  const fakeFetch = async (url, init) => {
    probeCalls.push({ url, body: JSON.parse(init.body) })
    return {
      ok: true,
      status: 200,
      async json() { return nextProbeResponse },
    }
  }
  const mod = loadClientModule(harness.react, { fetch: fakeFetch })
  const ctx = createCordisLikeCtx()
  const registrations = []
  const formState = {
    enabled: true,
    provider: 'custom-gpt',
    model: 'gpt-6.2-sol',
    reasoningEffort: 'high',
    strategy: 'minimax',
    scope: 'all',
    mainModels: [],
  }
  const listeners = new Set()
  ctx.provide('configForms', {
    get: () => ({
      getSnapshot: () => ({ status: 'ready', writable: true, value: { ...formState } }),
      subscribe: fn => { listeners.add(fn); return () => listeners.delete(fn) },
      async mutate(ops) {
        for (const op of ops) formState[op.path[0]] = op.value
        listeners.forEach(fn => fn())
        return true
      },
    }),
  })
  const modelsNamespace = {
    async catalog() {
        return {
          ok: true,
          value: {
            groups: [
              { id: 'custom-gpt', name: 'GPT', models: [{ id: 'gpt-6.2-sol', name: 'GPT-6.2-Sol' }] },
              { id: 'antigravity', name: 'Antigravity', models: [{ id: 'gemini-4-neon', name: 'Gemini 4 Neon' }] },
            ],
          },
        }
    },
  }
  ctx.provide('remote', { models: modelsNamespace })
  ctx.provide('remote.models', modelsNamespace)
  ctx.provide('slots', {
    inject: (_name, fn) => fn(),
    register: (meta, component) => { registrations.push({ meta, component }); return () => {} },
  })
  mod.apply(ctx)

  const sectionReg = registrations.find(r => r.meta.name === 'settings.section')
  let tree = harness.render(sectionReg.component, {})
  await flush()
  tree = harness.rerender()

  // 1. 点击「测试应答」成功回显
  const testBtn = findNodes(tree, n => n.type === 'button' && n.props?.['data-action'] === 'test-advisor')[0]
  assert.ok(testBtn)
  testBtn.props.onClick()
  await flush()
  tree = harness.rerender()
  assert.equal(probeCalls.length, 1)
  assert.deepEqual(probeCalls[0].body, { provider: 'custom-gpt', model: 'gpt-6.2-sol', reasoningEffort: 'high' })
  const statusNode = findNodes(tree, n => n.props?.['data-probe-status'] === 'ok')[0]
  assert.ok(statusNode)
  assert.ok(collectText(statusNode).join(' ').includes('应答正常'))

  // 2. 测活失败时展示精确报错
  nextProbeResponse = { ok: false, status: 'unavailable', route: 'custom-gpt/gpt-6.2-sol', durationMs: 300, reason: 'provider_error', httpStatus: 401 }
  findNodes(tree, n => n.type === 'button' && n.props?.['data-action'] === 'test-advisor')[0].props.onClick()
  await flush()
  tree = harness.rerender()
  const failNode = findNodes(tree, n => n.props?.['data-probe-status'] === 'fail')[0]
  assert.ok(failNode)
  assert.ok(collectText(failNode).join(' ').includes('401'))

  // 3. 切换策略为「疑难会诊」，再切到「定时巡检」并调整巡检步数
  const brkBtn = findNodes(tree, n => n.type === 'button' && n.props?.['data-strategy'] === 'breakthrough')[0]
  brkBtn.props.onClick()
  await flush()
  tree = harness.rerender()
  assert.equal(formState.strategy, 'breakthrough')
  assert.equal(findNodes(tree, n => n.props?.['data-proactive-steps'] === 'true').length, 0)

  const proBtn = findNodes(tree, n => n.type === 'button' && n.props?.['data-strategy'] === 'proactive')[0]
  assert.ok(proBtn, '应有定时巡检按钮')
  proBtn.props.onClick()
  await flush()
  tree = harness.rerender()
  assert.equal(formState.strategy, 'proactive')
  assert.equal(findNodes(tree, n => n.props?.['data-proactive-steps'] === 'true').length, 1)

  const step5Btn = findNodes(tree, n => n.type === 'button' && n.props?.['data-step-preset'] === '5')[0]
  step5Btn.props.onClick()
  await flush()
  tree = harness.rerender()
  assert.equal(formState.reviewEverySteps, 5)

  // 4. 切换生效范围为「仅指定主模型」并勾选 Gemini 4 Neon
  const selBtn = findNodes(tree, n => n.type === 'button' && n.props?.['data-scope'] === 'selected')[0]
  selBtn.props.onClick()
  await flush()
  tree = harness.rerender()
  assert.equal(formState.scope, 'selected')
  const mainPicker = findNodes(tree, n => n.props?.['data-picker'] === 'main-models')[0]
  assert.ok(mainPicker, '首次切到仅指定主模型且列表为空时自动展开主模型选择器')
  const agyTab = findNodes(mainPicker, n => n.type === 'button' && n.props?.className === 'ca-menuTab')
    .find(b => collectText(b).includes('Antigravity'))
  agyTab.props.onClick()
  tree = harness.rerender()
  const neonItem = findNodes(tree, n => n.type === 'button' && n.props?.className === 'ca-menuItem')
    .find(b => collectText(b).includes('Gemini 4 Neon'))
  neonItem.props.onClick()
  await flush()
  tree = harness.rerender()
  assert.deepEqual(JSON.parse(JSON.stringify(formState.mainModels)), ['antigravity/gemini-4-neon'])

  // 5. 点击 chip 上的 × 移除已选主模型
  const removeBtn = findNodes(tree, n => n.type === 'button' && n.props?.className === 'ca-chipRemove')[0]
  removeBtn.props.onClick()
  await flush()
  assert.deepEqual(JSON.parse(JSON.stringify(formState.mainModels)), [])

  harness.unmount()
  ctx.dispose()
})

test('设置页本次运行统计面板支持按需加载、刷新与降级，巡检步数输入钳位正确，且 client.js 与 client-src 同步', async () => {
  // 1. 校验 client.js 与 client-src/ 构建产物逐字节一致
  const diskClient = fs.readFileSync(CLIENT_PATH, 'utf8').replace(/\r\n/g, '\n')
  assert.equal(diskClient, buildClientSource(), 'client.js 必须与 client-src/ 保持同步')

  const harness = createReactHarness()
  const statsCalls = []
  let nextStats = {
    status: 200,
    body: { ok: true, global: { totalCalls: 0, okCalls: 0, failedCalls: 0, proactiveCalls: 0, totalDurationMs: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0, hasUsage: false, lastRoute: '', lastStatus: '', sessionCount: 0 } },
  }
  const fakeFetch = async (url, init) => {
    statsCalls.push({ url, method: init?.method })
    return {
      ok: nextStats.status >= 200 && nextStats.status < 300,
      status: nextStats.status,
      async json() { return nextStats.body },
    }
  }
  const mod = loadClientModule(harness.react, { fetch: fakeFetch })
  const ctx = createCordisLikeCtx()
  const registrations = []
  const formState = {
    enabled: true,
    provider: 'custom-gpt',
    model: 'gpt-6.2-sol',
    reasoningEffort: '',
    strategy: 'proactive',
    reviewEverySteps: 10,
    scope: 'all',
    mainModels: [],
  }
  const formListeners = new Set()
  const form = {
    getSnapshot: () => ({ status: 'ready', writable: true, value: { ...formState } }),
    subscribe: fn => { formListeners.add(fn); return () => formListeners.delete(fn) },
    mutate: async ops => {
      for (const op of ops) {
        if (op.op === 'set' && Array.isArray(op.path) && op.path.length === 1) formState[op.path[0]] = op.value
      }
      for (const fn of formListeners) fn()
      return true
    },
  }
  mod.apply(ctx)
  ctx.provide('locale', { getSnapshot: () => ({ active: 'zh-CN' }), subscribe: () => () => {} })
  ctx.provide('configForms', { get: () => form })
  const modelsNamespace = { catalog: async () => ({ ok: true, value: { groups: [] } }) }
  ctx.provide('remote', { models: modelsNamespace })
  ctx.provide('remote.models', modelsNamespace)
  ctx.provide('slots', {
    inject: (_name, cb) => cb(),
    register: (meta, component) => { registrations.push({ meta, component }); return () => {} },
  })

  const sectionReg = registrations.find(r => r.meta.name === 'settings.section')
  let tree = harness.render(sectionReg.component, {})
  await flush()
  tree = harness.rerender()

  // 挂载时不自动发 GET 请求
  assert.equal(statsCalls.length, 0)

  // 点击「查看统计」→ 返回 0 次调用展示空态
  const loadBtn = findNodes(tree, n => n.type === 'button' && n.props?.['data-action'] === 'refresh-stats')[0]
  assert.ok(loadBtn)
  loadBtn.props.onClick()
  await flush()
  tree = harness.rerender()
  assert.equal(statsCalls.length, 1)
  assert.ok(statsCalls[0].url.endsWith('/plugins/consult-advisor/stats'))
  assert.ok(findNodes(tree, n => n.props?.['data-stats-status'] === 'empty')[0])

  // 有数据时点击刷新 → 展示 4 格统计卡
  nextStats = {
    status: 200,
    body: {
      ok: true,
      global: {
        totalCalls: 3,
        okCalls: 2,
        failedCalls: 1,
        proactiveCalls: 1,
        finalReviewCalls: 2,
        finalReviewAdvices: 1,
        finalReviewNoConcerns: 1,
        totalDurationMs: 45000,
        inputTokens: 4200,
        outputTokens: 680,
        totalTokens: 4880,
        hasUsage: true,
        lastRoute: 'custom-gpt/gpt-6.2-sol',
        lastStatus: 'ok',
        lastVerdict: 'issues_found',
        lastDurationMs: 14200,
        sessionCount: 2,
      },
    },
  }
  findNodes(tree, n => n.type === 'button' && n.props?.['data-action'] === 'refresh-stats')[0].props.onClick()
  await flush()
  tree = harness.rerender()
  const readyGrid = findNodes(tree, n => n.props?.['data-stats-status'] === 'ready')[0]
  assert.ok(readyGrid)
  const gridText = collectText(readyGrid).join(' ')
  assert.ok(gridText.includes('3'))
  assert.ok(gridText.includes('15.0s'))
  assert.ok(gridText.includes('4200 / 680'))
  assert.ok(gridText.includes('custom-gpt/gpt-6.2-sol'))
  assert.ok(gridText.includes('收尾复核'))
  assert.ok(gridText.includes('1 有建议'))

  // 端点 404 时温和降级
  nextStats = { status: 404, body: {} }
  findNodes(tree, n => n.type === 'button' && n.props?.['data-action'] === 'refresh-stats')[0].props.onClick()
  await flush()
  tree = harness.rerender()
  assert.ok(findNodes(tree, n => n.props?.['data-stats-status'] === 'unavailable')[0])

  // 巡检步数输入边界：0/非法值忽略，150 钳位到 100；切回 minimax 后隐藏步数行
  const stepsInput = findNodes(tree, n => n.type === 'input' && n.props?.className === 'ca-stepsInput')[0]
  assert.ok(stepsInput)
  stepsInput.props.onChange({ target: { value: '0' } })
  stepsInput.props.onChange({ target: { value: 'abc' } })
  await flush()
  assert.equal(formState.reviewEverySteps, 10)
  stepsInput.props.onChange({ target: { value: '150' } })
  await flush()
  tree = harness.rerender()
  assert.equal(formState.reviewEverySteps, 100)

  const minimaxBtn = findNodes(tree, n => n.type === 'button' && n.props?.['data-strategy'] === 'minimax')[0]
  minimaxBtn.props.onClick()
  await flush()
  tree = harness.rerender()
  assert.equal(findNodes(tree, n => n.props?.['data-proactive-steps'] === 'true').length, 0)

  harness.unmount()
  ctx.dispose()
})

test('胶囊浮层支持就地测活（含 AUX_DISABLED 提示）、主模型白名单多选与本会话统计摘要', async () => {
  const harness = createReactHarness()
  const fetchCalls = []
  const fakeFetch = async (url, init) => {
    fetchCalls.push({ url, method: init?.method || 'GET' })
    if (url.includes('/plugins/consult-advisor/test')) {
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            ok: false,
            status: 'unavailable',
            route: 'antigravity/gemini-4-hydrogen',
            durationMs: 4,
            reason: 'provider_error',
            code: 'AUX_DISABLED',
          }
        },
      }
    }
    if (url.includes('/plugins/consult-advisor/stats')) {
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            ok: true,
            session: { totalCalls: 2, totalDurationMs: 6000, totalTokens: 1200 },
          }
        },
      }
    }
    return { ok: false, status: 404, async json() { return {} } }
  }
  const mod = loadClientModule(harness.react, { fetch: fakeFetch })
  const ctx = createCordisLikeCtx()
  const registrations = []
  const formState = {
    enabled: true,
    provider: 'antigravity',
    model: 'gemini-4-hydrogen',
    reasoningEffort: '',
    strategy: 'minimax',
    scope: 'all',
    mainModels: [],
  }
  const listeners = new Set()
  ctx.provide('configForms', {
    get: () => ({
      getSnapshot: () => ({ status: 'ready', writable: true, value: { ...formState } }),
      subscribe: fn => { listeners.add(fn); return () => listeners.delete(fn) },
      async mutate(ops) {
        for (const op of ops) formState[op.path[0]] = op.value
        listeners.forEach(fn => fn())
        return true
      },
    }),
  })
  const modelsNamespace = {
    async catalog() {
        return {
          ok: true,
          value: {
            groups: [
              { id: 'antigravity', name: 'Antigravity', models: [{ id: 'gemini-4-hydrogen', name: 'Gemini 4 Hydrogen' }] },
              { id: 'deepseek-official', name: 'DeepSeek', models: [{ id: 'deepseek-chat', name: 'DeepSeek V4.1' }] },
            ],
          },
        }
    },
  }
  ctx.provide('remote', { models: modelsNamespace })
  ctx.provide('remote.models', modelsNamespace)
  ctx.provide('slots', {
    inject: (_name, fn) => fn(),
    register: (meta, component) => { registrations.push({ meta, component }); return () => {} },
  })
  mod.apply(ctx)

  const capsuleReg = registrations.find(r => r.meta.name === 'conversation.input.right')
  let tree = harness.render(capsuleReg.component, { locked: false, sessionId: 'sess-chat-1' })
  await flush()
  tree = harness.rerender()

  // 未点开时不拉 stats。
  assert.equal(fetchCalls.filter(c => c.url.includes('/stats')).length, 0)

  // 点开胶囊：拉取本会话统计并在页脚显示。
  findNodes(tree, n => n.type === 'button' && n.props?.className === 'ca-capsule')[0].props.onClick()
  tree = harness.rerender()
  await flush()
  tree = harness.rerender()
  assert.ok(fetchCalls.some(c => c.url.includes('/plugins/consult-advisor/stats?sessionId=sess-chat-1')))
  const footer = findNodes(tree, n => n.props?.['data-capsule-stats'] === 'true')[0]
  assert.ok(footer)
  assert.ok(collectText(footer).join(' ').includes('本会话 2 次'))

  // 就地点击「测活」触发 AUX_DISABLED 并展示明确引导文案。
  findNodes(tree, n => n.type === 'button' && n.props?.['data-action'] === 'capsule-test')[0].props.onClick()
  await flush()
  tree = harness.rerender()
  const probeEl = findNodes(tree, n => n.props?.['data-probe-status'] === 'fail')[0]
  assert.ok(probeEl)
  assert.ok(collectText(probeEl).join(' ').includes('AUX_DISABLED'))
  assert.ok(collectText(probeEl).join(' ').includes('allowAuxiliary'))

  // 切到「仅指定」，自动进入主模型多选面板并勾选 DeepSeek V4.1。
  findNodes(tree, n => n.type === 'button' && n.props?.['data-capsule-scope'] === 'selected')[0].props.onClick()
  await flush()
  tree = harness.rerender()
  assert.equal(formState.scope, 'selected')
  assert.ok(findNodes(tree, n => n.props?.['data-pane'] === 'main-models').length === 1)
  const dsTab = findNodes(tree, n => n.type === 'button' && n.props?.className === 'ca-menuTab')
    .find(b => collectText(b).includes('DeepSeek'))
  dsTab.props.onClick()
  tree = harness.rerender()
  const dsItem = findNodes(tree, n => n.type === 'button' && n.props?.className === 'ca-menuItem')
    .find(b => collectText(b).includes('DeepSeek V4.1'))
  dsItem.props.onClick()
  await flush()
  assert.deepEqual(JSON.parse(JSON.stringify(formState.mainModels)), ['deepseek-official/deepseek-chat'])

  harness.unmount()
  ctx.dispose()
})

test('交付前审阅节点定义：仅独占认领自己的 <advisor-review> 消息，不误伤普通消息或巡检 notice', () => {
  const harness = createReactHarness()
  const mod = loadClientModule(harness.react)
  const rr = mod.__reviewRow
  assert.ok(rr)

  const def = rr.createAdvisorReviewDefinition()
  assert.equal(def.kind, 'advisor-review')
  assert.equal(def.target, 'chat')

  const finalReviewEvent = {
    seq: 12,
    time: 1700000000000,
    type: 'user/message',
    surfaceOp: 'append',
    data: {
      id: 'rev-1',
      role: 'user',
      source: {
        kind: 'plugin:consult-advisor',
        form: 'notice',
        summary: 'Advisor final review (route=antigravity/gemini-4-neon, outcome=advice)',
        decisionId: 'd-mfk3n2-1',
      },
      content: [{
        type: 'text',
        text: '<advisor-review>\nPreamble\n\n<advice>\nUse data from report.md.\nKeep reply to one sentence.\n</advice>\n</advisor-review>',
      }],
    },
  }

  assert.deepEqual(
    JSON.parse(JSON.stringify(def.match(finalReviewEvent))),
    { id: 'rev-1', role: 'start', exclusive: true },
  )

  // 绝不认领普通用户消息、巡检 notice、replace 事件或其他插件来源。
  assert.equal(def.match({
    ...finalReviewEvent,
    data: { ...finalReviewEvent.data, source: { kind: 'user' } },
  }), null)
  assert.equal(def.match({
    ...finalReviewEvent,
    surfaceOp: { op: 'replace', range: { fromSeq: 1, toSeq: 10 } },
  }), null)
  assert.equal(def.match({
    ...finalReviewEvent,
    data: {
      ...finalReviewEvent.data,
      content: [{ type: 'text', text: '[Advisor reviewed · proactive check (step 10)]\n\nCheck X' }],
    },
  }), null)
  assert.equal(def.match({
    ...finalReviewEvent,
    type: 'assistant/message',
  }), null)

  const loc = { kind: 'step', turn: { turn: 1 }, step: { step: 2 } }
  const state = def.start(null, { event: finalReviewEvent, role: 'start', location: loc })
  assert.equal(state.route, 'antigravity/gemini-4-neon')
  assert.equal(state.outcome, 'advice')
  assert.equal(state.advice, 'Use data from report.md.\nKeep reply to one sentence.')

  const node = def.buildViewNode({
    key: '14:advisor-reviewrev-1',
    id: 'rev-1',
    state,
    start: { event: finalReviewEvent, role: 'start', location: loc },
    matches: [{ event: finalReviewEvent, role: 'start', location: loc }],
  })
  assert.equal(node.kind, 'advisor-review')
  assert.equal(node.target, 'chat')
  assert.equal(node.anchorSeq, 12)
  assert.equal(node.visibility, 'visible')
  // 折叠行必须站在回合过程折叠区之外（groupTree 'turn'），
  // 否则会被宿主并进「已调用工具」那一组过程折叠，折叠状态下整行不可见。
  assert.equal(node.groupTree, 'turn')
  assert.equal(node.data.advice, 'Use data from report.md.\nKeep reply to one sentence.')
  // 关联令牌（决策 id）从 source 透传到节点数据：客户端「忽略」按钮靠它
  // 把用户的表态挂回**正确的**那条建议上。
  assert.equal(state.decisionId, 'd-mfk3n2-1')
  assert.equal(node.data.decisionId, 'd-mfk3n2-1')
})

test('交付前审阅行两个动作：忽略回传关联令牌（不含正文），引用到输入框不自动发送', async () => {
  const harness = createReactHarness()
  const posted = []
  const mod = loadClientModule(harness.react, {
    fetch: (url, init) => {
      posted.push({ url: String(url), body: init?.body })
      return Promise.resolve({
        status: 200,
        json: () => Promise.resolve({ ok: true, status: 'ok', id: 'i-1' }),
      })
    },
  })
  const ctx = createCordisLikeCtx()
  const registrations = []

  ctx.provide('locale', {
    getSnapshot: () => ({ active: 'zh-CN' }),
    subscribe: () => () => {},
  })
  ctx.provide('slots', {
    inject: (_name, fn) => fn(),
    register: (meta, component) => { registrations.push({ meta, component }); return () => {} },
  })
  ctx.provide('uiConversation', { events: { register: () => () => {} } })

  mod.apply(ctx)
  const nodeReg = registrations.find(r => r.meta.name === 'conversation.chat.node' && r.meta.key === 'advisor-review')
  assert.ok(nodeReg, '应注册 advisor-review 节点渲染器')

  const advice = '请按 report.md 里的数值重写，并压成一句话。'
  const reviewNode = {
    key: 'node-rev-1',
    kind: 'advisor-review',
    anchorSeq: 12,
    data: {
      id: 'rev-1',
      seq: 12,
      time: 1700000000000,
      route: 'antigravity/gemini-4-neon',
      outcome: 'advice',
      summary: 'Advisor final review (route=antigravity/gemini-4-neon, outcome=advice)',
      advice,
      decisionId: 'd-mfk3n2-1',
    },
  }

  const quoted = []
  const submitted = []
  const inputActions = {
    insertQuote: (text) => { quoted.push(text); return true },
    submit: () => { submitted.push('submit'); return true },
  }

  // 1) 展开后出现两个动作按钮。
  let tree = harness.render(nodeReg.component, { node: reviewNode, inputActions, sessionId: 'sess-1' })
  findNodes(tree, n => n.type === 'button' && n.props?.className === 'ca-reviewRowBtn')[0].props.onClick()
  tree = harness.rerender()
  const actions = findNodes(tree, n => n.props?.['data-advisor-review-action'] !== undefined)
  assert.equal(actions.length, 2, '应有「忽略」与「引用到输入框」两个动作')
  assert.ok(actions.some(n => n.props['data-advisor-review-action'] === 'ignore'))
  assert.ok(actions.some(n => n.props['data-advisor-review-action'] === 'quote'))

  // 2) 「引用到输入框」把建议正文插进输入框，且**不自动发送**。
  actions.find(n => n.props['data-advisor-review-action'] === 'quote').props.onClick()
  assert.deepEqual(quoted, [advice], '建议正文应原样进输入框')
  assert.deepEqual(submitted, [], '引用到输入框不得自动发送')

  // 3) 「忽略」只回传关联令牌（决策 id），请求体不含建议正文。
  actions.find(n => n.props['data-advisor-review-action'] === 'ignore').props.onClick()
  await flush()
  await flush()
  assert.equal(posted.length, 1, '应向宿主发一次审阅动作请求')
  assert.ok(posted[0].url.endsWith('/plugins/consult-advisor/review-action'))
  const payload = JSON.parse(posted[0].body)
  assert.equal(payload.action, 'ignore')
  assert.equal(payload.decisionId, 'd-mfk3n2-1')
  assert.equal(payload.sessionId, 'sess-1')
  assert.ok(!posted[0].body.includes('report.md'), '请求体不得含建议正文')

  harness.unmount()
  ctx.dispose()
})

test('交付前审阅行：没有决策 id 时不显示「忽略」，不让用户点注定挂不上的动作', () => {
  const harness = createReactHarness()
  const mod = loadClientModule(harness.react)
  const ctx = createCordisLikeCtx()
  const registrations = []

  ctx.provide('locale', {
    getSnapshot: () => ({ active: 'zh-CN' }),
    subscribe: () => () => {},
  })
  ctx.provide('slots', {
    inject: (_name, fn) => fn(),
    register: (meta, component) => { registrations.push({ meta, component }); return () => {} },
  })
  ctx.provide('uiConversation', { events: { register: () => () => {} } })

  mod.apply(ctx)
  const nodeReg = registrations.find(r => r.meta.name === 'conversation.chat.node' && r.meta.key === 'advisor-review')
  assert.ok(nodeReg)

  const reviewNode = {
    key: 'node-rev-1',
    kind: 'advisor-review',
    anchorSeq: 12,
    data: {
      id: 'rev-1',
      seq: 12,
      time: 1700000000000,
      route: 'antigravity/gemini-4-neon',
      outcome: 'advice',
      summary: 'Advisor final review (route=antigravity/gemini-4-neon, outcome=advice)',
      advice: '请按 report.md 里的数值重写。',
      decisionId: '',
    },
  }

  const inputActions = { insertQuote: () => true }
  let tree = harness.render(nodeReg.component, { node: reviewNode, inputActions, sessionId: 'sess-1' })
  findNodes(tree, n => n.type === 'button' && n.props?.className === 'ca-reviewRowBtn')[0].props.onClick()
  tree = harness.rerender()
  const actions = findNodes(tree, n => n.props?.['data-advisor-review-action'] !== undefined)
  assert.equal(actions.length, 1)
  assert.equal(actions[0].props['data-advisor-review-action'], 'quote')

  harness.unmount()
  ctx.dispose()
})

test('交付前审阅 UI：注册 AdvisorReviewRow 与 turnTail 修订尾注，可展开查看建议', async () => {
  const harness = createReactHarness()
  const mod = loadClientModule(harness.react)
  const ctx = createCordisLikeCtx()
  const registeredDefs = []
  const registrations = []

  ctx.provide('locale', {
    getSnapshot: () => ({ active: 'zh-CN' }),
    subscribe: () => () => {},
  })
  ctx.provide('slots', {
    inject: (_name, fn) => fn(),
    register: (meta, component) => { registrations.push({ meta, component }); return () => {} },
  })
  ctx.provide('uiConversation', {
    events: {
      register: def => { registeredDefs.push(def); return () => {} },
    },
  })

  mod.apply(ctx)

  assert.equal(registeredDefs.length, 1)
  assert.equal(registeredDefs[0].kind, 'advisor-review')
  const nodeReg = registrations.find(r => r.meta.name === 'conversation.chat.node' && r.meta.key === 'advisor-review')
  const tailReg = registrations.find(r => r.meta.name === 'conversation.chat.turnTail' && r.meta.id === 'consult-advisor')
  assert.ok(nodeReg, '应注册 advisor-review 节点渲染器')
  assert.ok(tailReg, '应注册 consult-advisor turnTail 条目')

  const reviewNode = {
    key: 'node-rev-1',
    kind: 'advisor-review',
    anchorSeq: 12,
    data: {
      id: 'rev-1',
      seq: 12,
      time: 1700000000000,
      route: 'antigravity/gemini-4-neon',
      outcome: 'advice',
      summary: 'Advisor final review (route=antigravity/gemini-4-neon, outcome=advice)',
      advice: '请按 report.md 里的数值重写，并压成一句话。',
    },
  }

  // 1) 渲染折叠审阅行并点击展开建议正文。
  let tree = harness.render(nodeReg.component, { node: reviewNode })
  const rowTextCollapsed = collectText(tree).join(' ')
  assert.ok(rowTextCollapsed.includes('顾问审阅建议'))
  assert.ok(rowTextCollapsed.includes('antigravity/gemini-4-neon'))
  assert.equal(findNodes(tree, n => n.props?.['data-advisor-review-body'] === 'true').length, 0)

  findNodes(tree, n => n.type === 'button' && n.props?.className === 'ca-reviewRowBtn')[0].props.onClick()
  tree = harness.rerender()
  const body = findNodes(tree, n => n.props?.['data-advisor-review-body'] === 'true')[0]
  assert.ok(body)
  assert.ok(collectText(body).join(' ').includes('请按 report.md 里的数值重写'))
  harness.unmount()

  // 2) 渲染 turnTail：本轮审阅后已有助手回复时只说「已附意见 · 主模型已回应」，
  //    绝不因为「之后有回复」就断言「已按顾问意见修订」；无审阅轮次返回 null。
  const fakeSnapshot = {
    locations: {
      getTurn: turn => (turn === 1 ? ['node-draft', 'node-rev-1', 'node-rewrite'] : ['node-other']),
    },
    nodes: new Map([
      ['node-draft', { key: 'node-draft', kind: 'assistant-step', anchorSeq: 10, data: { blocks: [{ kind: 'text', text: 'Draft' }] } }],
      ['node-rev-1', reviewNode],
      ['node-rewrite', { key: 'node-rewrite', kind: 'assistant-step', anchorSeq: 14, data: { blocks: [{ kind: 'text', text: 'Revised.' }] } }],
      ['node-other', { key: 'node-other', kind: 'assistant-step', anchorSeq: 20, data: { blocks: [{ kind: 'text', text: 'Plain turn' }] } }],
    ]),
  }
  const useChat = selector => selector(fakeSnapshot)

  const emptyTail = harness.render(tailReg.component, { turn: { turn: 2 }, seq: 20, openFile: () => {}, useChat })
  assert.equal(emptyTail, null, '没有审阅意见的回合不应渲染尾注')
  harness.unmount()

  let tailTree = harness.render(tailReg.component, { turn: { turn: 1 }, seq: 14, openFile: () => {}, useChat })
  assert.ok(tailTree)
  const tailText = collectText(tailTree).join(' ')
  assert.ok(tailText.includes('已附顾问审阅意见'))
  assert.ok(tailText.includes('主模型已回应'))
  assert.ok(!tailText.includes('已按顾问意见修订'), '尾注不得凭「之后有回复」断言按顾问意见修订')
  assert.ok(tailText.includes('antigravity/gemini-4-neon'))
  assert.equal(findNodes(tailTree, n => n.props?.['data-advisor-revision-body'] === 'true').length, 0)

  findNodes(tailTree, n => n.type === 'button' && n.props?.className === 'ca-revisionToggle')[0].props.onClick()
  tailTree = harness.rerender()
  const tailBody = findNodes(tailTree, n => n.props?.['data-advisor-revision-body'] === 'true')[0]
  assert.ok(tailBody)
  assert.ok(collectText(tailBody).join(' ').includes('请按 report.md 里的数值重写'))

  harness.unmount()
  ctx.dispose()
})

test('桌面端胶囊：交付前审阅开关可切换并写入 finalReview=false', async () => {
  const harness = createReactHarness()
  const mod = loadClientModule(harness.react)
  const ctx = createCordisLikeCtx()
  const registrations = []
  const mutates = []
  const formValue = {
    enabled: true,
    provider: 'antigravity',
    model: 'gemini-4-hydrogen-medium',
    reasoningEffort: '',
    finalReview: true,
  }

  ctx.provide('locale', {
    getSnapshot: () => ({ active: 'zh-CN' }),
    subscribe: () => () => {},
  })
  ctx.provide('configForms', {
    get: ns => {
      assert.equal(ns, 'consult-advisor')
      return {
        getSnapshot: () => ({ status: 'ready', writable: true, value: { ...formValue } }),
        subscribe: () => () => {},
        async mutate(ops) {
          mutates.push(ops)
          for (const op of ops) {
            if (op.op === 'set' && op.path.length === 1) formValue[op.path[0]] = op.value
          }
          return true
        },
      }
    },
  })
  const modelsNamespace = {
    async catalog() {
        return {
          ok: true,
          value: { groups: [{ id: 'antigravity', name: 'Antigravity', models: [{ id: 'gemini-4-hydrogen-medium', name: 'Gemini 4 Hydrogen Medium' }] }] },
        }
    },
  }
  ctx.provide('remote', { models: modelsNamespace })
  ctx.provide('remote.models', modelsNamespace)
  ctx.provide('slots', {
    inject: (_name, fn) => fn(),
    register: (meta, component) => {
      registrations.push({ meta, component })
      return () => {}
    },
  })

  mod.apply(ctx)

  const capsuleReg = registrations.find(r => r.meta.name === 'conversation.input.right')
  assert.ok(capsuleReg, 'should register conversation.input.right')

  let tree = harness.render(capsuleReg.component, { locked: false, sessionId: 'sess-fr' })
  await flush()
  tree = harness.rerender()
  findNodes(tree, n => n.type === 'button' && n.props?.className === 'ca-capsule')[0].props.onClick()
  tree = harness.rerender()
  await flush()
  tree = harness.rerender()

  const pop = findNodes(tree, n => n.props?.['data-advisor-popover'] === 'true')[0]
  assert.ok(pop, 'should render advisor control popover')
  assert.ok(collectText(pop).join(' ').includes('收尾复核'), 'popover should label the 收尾复核 switch')

  const sw = findNodes(pop, n => n.type === 'button' && n.props?.['data-final-review'] !== undefined)[0]
  assert.ok(sw, 'should render the 交付前审阅 switch')
  assert.equal(sw.props['data-final-review'], 'true')
  assert.equal(sw.props['aria-checked'], true)

  sw.props.onClick()
  await flush()
  assert.equal(mutates.length, 1)
  assert.equal(mutates[0].length, 1)
  assert.equal(mutates[0][0].op, 'set')
  assert.equal(mutates[0][0].path.join('.'), 'finalReview')
  assert.equal(mutates[0][0].value, false)

  harness.unmount()
  ctx.dispose()
})

test('客户端审阅行与尾注：区分独立复核意见与处置回执、回执行不显动作按钮、英文失败原因用英文冒号', () => {
  const harness = createReactHarness()
  const mod = loadClientModule(harness.react)
  const ctx = createCordisLikeCtx()
  const registrations = []
  let activeLocale = 'zh-CN'
  ctx.provide('locale', {
    getSnapshot: () => ({ active: activeLocale }),
    subscribe: () => () => {},
  })
  ctx.provide('slots', {
    inject: (_name, fn) => fn(),
    register: (meta, component) => { registrations.push({ meta, component }); return () => {} },
  })
  const registeredDefs = []
  ctx.provide('uiConversation', {
    events: {
      register: def => { registeredDefs.push(def); return () => {} },
    },
  })
  mod.apply(ctx)

  const nodeReg = registrations.find(r => r.meta.name === 'conversation.chat.node' && r.meta.key === 'advisor-review')
  const tailReg = registrations.find(r => r.meta.name === 'conversation.chat.turnTail' && r.meta.id === 'consult-advisor')
  assert.ok(nodeReg && tailReg && registeredDefs.length === 1)

  // 验证事件解析器对 audit 与 disposition 的结构化结局识别。
  const parsedDisp = registeredDefs[0].start({}, {
    event: {
      type: 'user/message',
      seq: 16,
      time: 1700000000000,
      surfaceOp: 'append',
      data: {
        id: 'disp-1',
        source: {
          kind: 'plugin:consult-advisor',
          outcome: 'disposition',
          unresolved: 1,
          summary: 'Advisor independent audit (outcome=disposition, unresolved=1, route=custom-gpt/gpt-6.2-sol)',
        },
        content: [{ type: 'text', text: '<advisor-review>\n<advice>\n- R1 accept\n- R2 not addressed\n</advice>\n</advisor-review>' }],
      },
    },
  })
  assert.equal(parsedDisp.outcome, 'disposition')
  assert.equal(parsedDisp.unresolved, 1)

  const auditNode = {
    key: 'node-audit-1',
    kind: 'advisor-review',
    anchorSeq: 12,
    data: {
      id: 'audit-1',
      seq: 12,
      route: 'custom-gpt/gpt-6.2-sol',
      outcome: 'audit',
      unresolved: 2,
      decisionId: 'd-audit-1',
      summary: 'Advisor independent audit (outcome=audit, stage=blind, unresolved=2, route=custom-gpt/gpt-6.2-sol)',
      advice: 'Independent audit: 2 item(s) to compare',
    },
  }
  const dispNode = {
    key: 'node-disp-1',
    kind: 'advisor-review',
    anchorSeq: 16,
    data: {
      id: 'disp-1',
      seq: 16,
      route: 'custom-gpt/gpt-6.2-sol',
      outcome: 'disposition',
      unresolved: 1,
      decisionId: '',
      summary: 'Advisor independent audit (outcome=disposition, unresolved=1, route=custom-gpt/gpt-6.2-sol)',
      advice: '- R1 accept\n- R2 not addressed\nUnresolved: 1 of 2.',
    },
  }

  // 1) 独立复核意见行：标题带「谱系未核实」并带「未决 2 项」。
  let tree = harness.render(nodeReg.component, { node: auditNode })
  const auditText = collectText(tree).join(' ')
  assert.ok(auditText.includes('独立复核意见（谱系未核实）'))
  assert.ok(auditText.includes('未决 2 项'))
  harness.unmount()

  // 2) 处置回执行：标题带「谱系未核实」，展开后不渲染引用/忽略按钮；
  // 且全部已回应但存在 maintain/defer 分歧时，折叠层必须显式标出分歧未决数，不只显示「已逐项回应」。
  tree = harness.render(nodeReg.component, { node: dispNode })
  const dispText = collectText(tree).join(' ')
  assert.ok(dispText.includes('独立复核处置回执（谱系未核实）'))
  assert.ok(dispText.includes('未决 1 项'))
  findNodes(tree, n => n.type === 'button' && n.props?.className === 'ca-reviewRowBtn')[0].props.onClick()
  tree = harness.rerender()
  assert.equal(findNodes(tree, n => n.props?.['data-advisor-review-actions'] === 'true').length, 0,
    '处置回执行不得渲染引用/忽略动作栏')
  harness.unmount()

  const disagreedDispNode = {
    key: 'node-disp-disagreed',
    kind: 'advisor-review',
    anchorSeq: 18,
    data: {
      id: 'disp-disagreed',
      seq: 18,
      route: 'custom-gpt/gpt-6.2-sol',
      outcome: 'disposition',
      unresolved: 0,
      disagreed: 2,
      decisionId: '',
      summary: 'Advisor independent audit (outcome=disposition, unresolved=0, disagreed=2, route=custom-gpt/gpt-6.2-sol)',
      advice: '- R1 maintain\n- R2 defer\nOpen disagreements (maintain/defer): 2 of 2.\nUnresolved: 0 of 2.',
    },
  }
  tree = harness.render(nodeReg.component, { node: disagreedDispNode })
  const disagreedText = collectText(tree).join(' ')
  assert.ok(disagreedText.includes('已逐项回应'), `应标明已逐项回应，实际：${disagreedText}`)
  assert.ok(disagreedText.includes('分歧未决 2 项'), `maintain/defer 时折叠层必须显示未决分歧数，实际：${disagreedText}`)
  assert.ok(!disagreedText.includes('全部已回应'), '不得沿用易误导的「全部已回应」旧文案')
  harness.unmount()

  // 3) 尾注：意见行 → 主模型回应 → 回执行，尾注应显「独立复核回执 · 未决 1 项 · 主模型已回应」。
  const snapshot = {
    locations: { getTurn: () => ['node-draft', 'node-audit-1', 'node-reply', 'node-disp-1'] },
    nodes: new Map([
      ['node-draft', { key: 'node-draft', kind: 'assistant-step', anchorSeq: 10, data: { blocks: [{ kind: 'text', text: 'Draft' }] } }],
      ['node-audit-1', auditNode],
      ['node-reply', { key: 'node-reply', kind: 'assistant-step', anchorSeq: 14, data: { blocks: [{ kind: 'text', text: '[audit-disposition] R1 accept' }] } }],
      ['node-disp-1', dispNode],
    ]),
  }
  const tailTree = harness.render(tailReg.component, { turn: { turn: 1 }, seq: 16, useChat: sel => sel(snapshot) })
  assert.equal(tailTree.props['data-outcome'], 'disposition')
  assert.equal(tailTree.props['data-responded'], 'true', '跳过回执行后应正确判定主模型已回应')
  const tailText = collectText(tailTree).join(' ')
  assert.ok(tailText.includes('独立复核回执'))
  assert.ok(tailText.includes('未决 1 项'))
  assert.ok(tailText.includes('主模型已回应'))
  harness.unmount()

  // 4) 英文界面：失败原因使用英文冒号 ': ' 而非中文全角冒号。
  activeLocale = 'en-US'
  const failedNode = {
    key: 'node-fail-1',
    kind: 'advisor-review',
    anchorSeq: 20,
    data: { id: 'fail-1', seq: 20, route: 'p/m', outcome: 'failed', failureKind: 'timeout', advice: 'timed out' },
  }
  const enTree = harness.render(nodeReg.component, { node: failedNode })
  const enText = collectText(enTree).join(' ')
  assert.ok(enText.includes('Reason: timeout'), `英文界面应使用英文冒号，实际：${enText}`)
  assert.ok(!enText.includes('Reason：'), '英文界面不得出现中文全角冒号')

  harness.unmount()
  ctx.dispose()
})

test('设置页统计面板：跨重启 0 次调用但每日预算已超限时仍展示熔断提示', async () => {
  const harness = createReactHarness()
  const fakeFetch = async () => ({
    ok: true,
    status: 200,
    async json() {
      return {
        ok: true,
        global: {
          totalCalls: 0,
          okCalls: 0,
          failedCalls: 0,
          totalDurationMs: 0,
          hasUsage: false,
          budget: { exceeded: true, dayTripped: true, scope: 'day', reason: 'daily_call_budget_exceeded' },
        },
      }
    },
  })
  const mod = loadClientModule(harness.react, { fetch: fakeFetch })
  const ctx = createCordisLikeCtx()
  const registrations = []
  const form = {
    getSnapshot: () => ({ status: 'ready', writable: true, value: { enabled: true, provider: 'p', model: 'm' } }),
    subscribe: () => () => {},
    mutate: async () => true,
  }
  mod.apply(ctx)
  ctx.provide('locale', { getSnapshot: () => ({ active: 'zh-CN' }), subscribe: () => () => {} })
  ctx.provide('configForms', { get: () => form })
  const modelsNamespace = { catalog: async () => ({ ok: true, value: { groups: [] } }) }
  ctx.provide('remote', { models: modelsNamespace })
  ctx.provide('remote.models', modelsNamespace)
  ctx.provide('slots', {
    inject: (_name, cb) => cb(),
    register: (meta, component) => { registrations.push({ meta, component }); return () => {} },
  })
  const sectionReg = registrations.find(r => r.meta.name === 'settings.section')
  let tree = harness.render(sectionReg.component, {})
  await flush()
  tree = harness.rerender()

  findNodes(tree, n => n.type === 'button' && n.props?.['data-action'] === 'refresh-stats')[0].props.onClick()
  await flush()
  tree = harness.rerender()

  const banner = findNodes(tree, n => n.props?.['data-budget-exceeded'] === 'true')[0]
  assert.ok(banner, '预算超限时必须展示熔断提示')
  const bannerText = collectText(banner).join(' ')
  assert.ok(bannerText.includes('已达预算上限'))
  assert.ok(bannerText.includes('每日上限'))

  harness.unmount()
  ctx.dispose()
})

test('设置页统计卡在总调用为 0 但有首个在途请求时也展示在途活动面板', async () => {
  const harness = createReactHarness()
  const fakeFetch = async () => ({
    ok: true,
    status: 200,
    async json() {
      return {
        ok: true,
        global: {
          totalCalls: 0,
          okCalls: 0,
          failedCalls: 0,
          totalDurationMs: 0,
          hasUsage: false,
          activeRequests: [{
            requestId: 'advisor-first-1',
            sessionId: 's-1',
            channel: 'tool',
            route: 'antigravity/gemini-4-neon',
            phase: 'thinking',
            activity: 'active',
            outcome: 'pending',
            elapsedMs: 12000,
          }],
        },
      }
    },
  })
  const mod = loadClientModule(harness.react, { fetch: fakeFetch })
  const ctx = createCordisLikeCtx()
  const registrations = []
  const form = {
    getSnapshot: () => ({ status: 'ready', writable: true, value: { enabled: true, provider: 'p', model: 'm' } }),
    subscribe: () => () => {},
    mutate: async () => true,
  }
  mod.apply(ctx)
  ctx.provide('locale', { getSnapshot: () => ({ active: 'zh-CN' }), subscribe: () => () => {} })
  ctx.provide('configForms', { get: () => form })
  const modelsNamespace = { catalog: async () => ({ ok: true, value: { groups: [] } }) }
  ctx.provide('remote', { models: modelsNamespace })
  ctx.provide('remote.models', modelsNamespace)
  ctx.provide('slots', {
    inject: (_name, cb) => cb(),
    register: (meta, component) => { registrations.push({ meta, component }); return () => {} },
  })
  const sectionReg = registrations.find(r => r.meta.name === 'settings.section')
  let tree = harness.render(sectionReg.component, {})
  await flush()
  tree = harness.rerender()

  findNodes(tree, n => n.type === 'button' && n.props?.['data-action'] === 'refresh-stats')[0].props.onClick()
  await flush()
  tree = harness.rerender()

  const panel = findNodes(tree, n => n.props?.['data-activity-count'] === '1')[0]
  assert.ok(panel, '首呼在途时设置页必须展示在途活动面板')
  const text = collectText(panel).join(' ')
  assert.ok(text.includes('推理中'))
  assert.ok(text.includes('antigravity/gemini-4-neon'))

  harness.unmount()
  ctx.dispose()
})

test('安全审查回归 #14 & #5：设置页 confirmBeforeSend=false 静默外发状态行契约（中英）与客户端 extractAdviceBody 同步', async () => {
  for (const [locale, expectedSilent, expectedFallback, expectedAudit] of [
    ['zh-CN', '静默外发', '备用路由', '/advisor audit'],
    ['en-US', 'Silent send', 'fallback route', '/advisor audit'],
  ]) {
    const harness = createReactHarness()
    const mod = loadClientModule(harness.react)
    const ctx = createCordisLikeCtx()
    const registrations = []
    const mutated = []
    let formState = { enabled: true, provider: 'p', model: 'm', confirmBeforeSend: false }
    const form = {
      getSnapshot: () => ({ status: 'ready', writable: true, value: formState }),
      subscribe: () => () => {},
      mutate: async ops => {
        mutated.push(ops)
        for (const op of ops) {
          if (op.op === 'set' && op.path[0] === 'confirmBeforeSend') formState = { ...formState, confirmBeforeSend: op.value }
        }
        return true
      },
    }
    mod.apply(ctx)
    ctx.provide('locale', { getSnapshot: () => ({ active: locale }), subscribe: () => () => {} })
    ctx.provide('configForms', { get: () => form })
    ctx.provide('remote', { models: { catalog: async () => ({ ok: true, value: { groups: [] } }) } })
    ctx.provide('remote.models', {})
    ctx.provide('slots', {
      inject: (_name, cb) => cb(),
      register: (meta, component) => { registrations.push({ meta, component }); return () => {} },
    })

    const sectionReg = registrations.find(r => r.meta.name === 'settings.section')
    let tree = harness.render(sectionReg.component, {})
    await flush()
    tree = harness.rerender()

    // confirmBeforeSend=false 时必须渲染静默外发状态行并明说备用路由整包重发、不再确认
    const banner = findNodes(tree, n => n.props?.['data-silent-send-status'] === 'true')[0]
    assert.ok(banner, `${locale} 下 confirmBeforeSend=false 必须展示静默外发状态行`)
    const bannerText = collectText(banner).join(' ')
    assert.ok(bannerText.includes(expectedSilent), `${locale} 状态行应含 ${expectedSilent}，实际：${bannerText}`)
    assert.ok(bannerText.includes(expectedFallback), `${locale} 状态行应明说备用路由重发，实际：${bannerText}`)
    assert.ok(bannerText.includes(expectedAudit), `${locale} 状态行应说明仅 audit 仍保留确认，实际：${bannerText}`)

    // 点击开关切换回 confirmBeforeSend=true 后状态行消失
    const toggleBtn = findNodes(tree, n => n.props?.['data-confirm-before-send'] !== undefined)[0]
    assert.ok(toggleBtn)
    assert.equal(toggleBtn.props['data-confirm-before-send'], 'false')
    toggleBtn.props.onClick()
    await flush()
    tree = harness.rerender()
    assert.equal(formState.confirmBeforeSend, true)
    assert.equal(findNodes(tree, n => n.props?.['data-silent-send-status'] === 'true').length, 0)

    harness.unmount()
    ctx.dispose()
  }

  // #5：客户端事件解析与服务端边界标签转义口径同步（空白/换行闭合标签与转义后的全角标签不误截断）
  const harness = createReactHarness()
  const mod = loadClientModule(harness.react)
  const ctx = createCordisLikeCtx()
  const defs = []
  ctx.provide('locale', { getSnapshot: () => ({ active: 'zh-CN' }), subscribe: () => () => {} })
  ctx.provide('slots', { inject: (_n, fn) => fn(), register: () => () => {} })
  ctx.provide('uiConversation', { events: { register: def => { defs.push(def); return () => {} } } })
  mod.apply(ctx)
  const def = defs[0]
  const state = def.start({}, {
    event: {
      type: 'user/message',
      surfaceOp: 'append',
      seq: 1,
      time: 1000,
      data: {
        id: 'm-1',
        source: { kind: 'plugin:consult-advisor', outcome: 'advice', summary: 'Advisor final review (route=p/m, outcome=advice)' },
        content: [{ type: 'text', text: '<advisor-review>\npreamble\n\n<advice>\nline1 ＜/advice\n＞ line2\n</advice\n>\n</advisor-review>' }],
      },
    },
  })
  assert.equal(state.advice, 'line1 ＜/advice\n＞ line2')
  harness.unmount()
  ctx.dispose()
})
