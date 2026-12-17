import test from 'node:test'
import assert from 'node:assert/strict'

import { normalizeConfig } from '../src/config.js'
import { buildFinalReviewMessage, buildPartialReviewNoticeMessage, buildReviewFailureMessage, createFinalReviewHook } from '../src/final-review.js'
import { buildProactiveFailureMessage, createProactivePreStep } from '../src/proactive.js'
import { buildReviewFailureText } from '../src/review.js'
import { failureText } from '../src/failure.js'
import { createRuntime } from '../src/runtime.js'
import { buildResult, renderResult } from '../src/result.js'
import { createTool } from '../src/tool.js'
import { collectText, createCordisLikeCtx, createReactHarness, findNodes, loadClientModule } from './client-harness.mjs'

/**
 * B8：失败必须**单列**，且不得被显示成「已附意见 / 已按顾问意见修订」。
 *
 * 夹具一律用**真实消息构造器**生成（`buildReviewFailureMessage` /
 * `buildReviewFailureText` / `buildFinalReviewMessage` / `buildProactiveFailureMessage`），
 * 不手写旧 JSON 样本：这样上游改了文案或摘要格式，这里会跟着响，而不是继续绿着。
 */

const ROUTE = 'antigravity/gemini-4-neon'

/** 把一条真实构造的消息包成宿主会话事件。 */
function toEvent(message, seq = 21) {
  return {
    seq,
    time: 1700000000000,
    type: 'user/message',
    surfaceOp: 'append',
    data: message,
  }
}

/** 造一个注册了顾问行与 turnTail 的假宿主。 */
function mountClient() {
  const harness = createReactHarness()
  const mod = loadClientModule(harness.react)
  const ctx = createCordisLikeCtx()
  const registrations = []
  ctx.provide('locale', { getSnapshot: () => ({ active: 'zh-CN' }), subscribe: () => () => {} })
  ctx.provide('slots', {
    inject: (_name, fn) => fn(),
    register: (meta, component) => { registrations.push({ meta, component }); return () => {} },
  })
  ctx.provide('uiConversation', { events: { register: () => () => {} } })
  mod.apply(ctx)
  return {
    harness,
    mod,
    nodeReg: registrations.find(r => r.meta.name === 'conversation.chat.node' && r.meta.key === 'advisor-review'),
    tailReg: registrations.find(r => r.meta.name === 'conversation.chat.turnTail' && r.meta.id === 'consult-advisor'),
  }
}

/** 用节点定义把一条真实消息变成节点（与宿主渲染路径一致）。 */
function nodeOf(mod, event, key = 'node-fail-1') {
  const def = mod.__reviewRow.createAdvisorReviewDefinition()
  const loc = { kind: 'step', turn: { turn: 1 }, step: { step: 3 } }
  assert.ok(def.match(event), '失败提示必须被顾问行认领（否则用户看不到）')
  const state = def.start(null, { event, role: 'start', location: loc })
  const node = def.buildViewNode({
    key,
    id: String(event.data.id),
    state,
    start: { event, role: 'start', location: loc },
    matches: [{ event, role: 'start', location: loc }],
  })
  return { def, state, node }
}

test('客户端：失败提示只在消息流显示一张「顾问本轮未给出意见」卡，禁用引用/忽略并隐藏尾注', () => {
  const { harness, mod, nodeReg, tailReg } = mountClient()
  assert.ok(nodeReg && tailReg, '应注册顾问行与 turnTail')

  const message = buildReviewFailureMessage({
    route: ROUTE,
    kind: 'server_error',
    text: failureText('server_error'),
  })
  const event = toEvent(message)
  const { state, node } = nodeOf(mod, event)

  assert.equal(state.outcome, 'failed')
  assert.equal(state.failed, true)
  assert.equal(state.failureKind, 'server_error')
  assert.equal(state.decisionId, '', '失败提示不带决策令牌：没有建议可供用户表态')
  assert.ok(state.advice.includes('本轮没有给出意见'), `失败正文应说明本轮没给出意见：${state.advice}`)
  assert.ok(!state.advice.includes('<failure'), '失败正文不应把运行时标签漏给用户')

  // 折叠态：标题就说「没给出意见」，并标出失败类别。
  let tree = harness.render(nodeReg.component, { node })
  const collapsed = collectText(tree).join(' ')
  assert.ok(collapsed.includes('顾问本轮未给出意见'), `折叠行标题应说明没给出意见：${collapsed}`)
  assert.ok(collapsed.includes('server_error'), '应显示失败类别')
  assert.ok(!collapsed.includes('顾问审阅建议'), '失败行不得沿用「顾问审阅建议」标题')
  assert.equal(tree.props['data-advisor-review-outcome'], 'failed')

  // 展开态：只有原因，没有任何动作按钮——没有建议可引用，也没有建议可忽略。
  findNodes(tree, n => n.type === 'button' && n.props?.className === 'ca-reviewRowBtn')[0].props.onClick()
  tree = harness.rerender()
  const body = findNodes(tree, n => n.props?.['data-advisor-review-body'] === 'true')[0]
  assert.ok(body, '展开后应能看到失败原因')
  assert.ok(collectText(body).join(' ').includes('本轮没有给出意见'))
  assert.equal(findNodes(tree, n => n.props?.['data-advisor-review-actions'] === 'true').length, 0, '失败行不得出现动作区')
  assert.equal(findNodes(tree, n => n.props?.['data-advisor-review-action'] !== undefined).length, 0, '失败行不得出现引用/忽略按钮')
  harness.unmount()

  // 同一失败已有消息流的失败行，turn 尾注不得重复显示第二张卡。
  const snapshot = {
    locations: { getTurn: turn => (turn === 1 ? ['node-draft', 'node-fail-1', 'node-rewrite'] : []) },
    nodes: new Map([
      ['node-draft', { key: 'node-draft', kind: 'assistant-step', anchorSeq: 20, data: { blocks: [{ kind: 'text', text: 'Draft' }] } }],
      ['node-fail-1', node],
      ['node-rewrite', { key: 'node-rewrite', kind: 'assistant-step', anchorSeq: 22, data: { blocks: [{ kind: 'text', text: 'Revised.' }] } }],
    ]),
  }
  const useChat = selector => selector(snapshot)
  const tail = harness.render(tailReg.component, { turn: { turn: 1 }, seq: 22, openFile: () => {}, useChat })
  assert.equal(tail, null, '失败行已经可见时，回合尾注不得重复渲染同一失败')
  harness.unmount()
})

test('客户端：建议行与不完整行各自如实标注，不给「已按顾问意见修订」', () => {
  const { harness, mod, nodeReg, tailReg } = mountClient()

  // 1) 有建议：动作齐全，尾注只说「已附意见 · 主模型已回应」。
  const adviceMessage = buildFinalReviewMessage({
    advice: '请按 report.md 里的数值重写，并压成一句话。',
    route: ROUTE,
    decisionId: 'd-mfk3n2-1',
    outcome: 'advice',
  })
  const adviceNode = nodeOf(mod, toEvent(adviceMessage, 31), 'node-adv-1').node
  let tree = harness.render(nodeReg.component, { node: adviceNode })
  findNodes(tree, n => n.type === 'button' && n.props?.className === 'ca-reviewRowBtn')[0].props.onClick()
  tree = harness.rerender()
  assert.equal(tree.props['data-advisor-review-outcome'], 'advice')
  assert.equal(findNodes(tree, n => n.props?.['data-advisor-review-action'] === 'quote').length, 1, '建议行保留引用')
  assert.equal(findNodes(tree, n => n.props?.['data-advisor-review-action'] === 'ignore').length, 1, '建议行保留忽略')
  harness.unmount()

  const adviceSnapshot = {
    locations: { getTurn: turn => (turn === 1 ? ['node-adv-1', 'node-rewrite'] : []) },
    nodes: new Map([
      ['node-adv-1', adviceNode],
      ['node-rewrite', { key: 'node-rewrite', kind: 'assistant-step', anchorSeq: 33, data: { blocks: [{ kind: 'text', text: 'Revised.' }] } }],
    ]),
  }
  const adviceTail = harness.render(tailReg.component, {
    turn: { turn: 1 },
    seq: 33,
    openFile: () => {},
    useChat: selector => selector(adviceSnapshot),
  })
  const adviceTailText = collectText(adviceTail).join(' ')
  assert.ok(adviceTailText.includes('已附顾问审阅意见'))
  assert.ok(adviceTailText.includes('主模型已回应'))
  assert.ok(!adviceTailText.includes('已按顾问意见修订'), '「之后有回复」证明不了按顾问意见改过')
  assert.equal(adviceTail.props['data-responded'], 'true')
  harness.unmount()

  // 2) 审阅不完整：只显示一张卡；旧消息里的机器标记要转成普通原因，真正建议保留。
  const partialMessage = buildFinalReviewMessage({
    advice: '[Partial review: output_truncated]\n请补上边界检查。',
    route: ROUTE,
    decisionId: 'd-mfk3n2-2',
    outcome: 'partial',
  })
  const { state: partialState, node: partialNode } = nodeOf(mod, toEvent(partialMessage, 41), 'node-part-1')
  assert.equal(partialState.outcome, 'partial')
  assert.equal(partialState.partial, true)
  assert.equal(partialState.failed, false)
  assert.deepEqual(Array.from(partialState.partialReasons), ['output_truncated'])
  assert.equal(partialState.advice, '请补上边界检查。', '机器可读的警告不得继续混在建议正文里')

  tree = harness.render(nodeReg.component, { node: partialNode })
  let partialText = collectText(tree).join(' ')
  assert.ok(partialText.includes('顾问审阅未完成 — 未给出通过结论'), '标题必须直接说明未完成且无通过结论')
  assert.ok(partialText.includes('顾问输出被截断'), '折叠行用普通语言说明原因')
  assert.ok(partialText.includes('请补上边界检查。'), '有真正建议时折叠行应显示建议摘要，和只有警告的行区分')
  assert.ok(!partialText.includes('[Partial review:'), '折叠行不得显示内部机器标记')
  assert.ok(!partialText.includes('output_truncated'), '折叠行只显示普通语言原因')
  assert.equal(tree.props['data-advisor-review-outcome'], 'partial')
  findNodes(tree, n => n.type === 'button' && n.props?.className === 'ca-reviewRowBtn')[0].props.onClick()
  tree = harness.rerender()
  partialText = collectText(tree).join(' ')
  assert.ok(partialText.includes('请补上边界检查。'), '展开后保留真正的顾问建议')
  assert.ok(partialText.includes('技术明细：output_truncated'), '技术代码只能放在展开的明细里')
  assert.equal(findNodes(tree, n => n.props?.['data-advisor-review-action'] === 'quote').length, 1)
  assert.equal(findNodes(tree, n => n.props?.['data-advisor-review-action'] === 'ignore').length, 1)
  harness.unmount()

  const partialSnapshot = {
    locations: { getTurn: turn => (turn === 1 ? ['node-part-1', 'node-rewrite'] : []) },
    nodes: new Map([
      ['node-part-1', partialNode],
      ['node-rewrite', { key: 'node-rewrite', kind: 'assistant-step', anchorSeq: 43, data: { blocks: [{ kind: 'text', text: 'Revised.' }] } }],
    ]),
  }
  const partialTail = harness.render(tailReg.component, {
    turn: { turn: 1 },
    seq: 43,
    openFile: () => {},
    useChat: selector => selector(partialSnapshot),
  })
  assert.equal(partialTail, null, '不完整审阅只有消息流中的一张卡，尾注不得重复')
  harness.unmount()

  // 3) 残缺且零实质建议：普通语言说明原因；没有建议就没有引用或忽略动作。
  const partialSilentNotice = buildPartialReviewNoticeMessage({
    advice: '[Partial review: input_truncated, images_missing. No clearance; verify independently.]',
    route: ROUTE,
    partialReasons: ['input_truncated', 'images_missing'],
  })
  const { state: silentState, node: silentNode } = nodeOf(mod, toEvent(partialSilentNotice, 45), 'node-part-silent')
  assert.equal(silentState.outcome, 'partial')
  assert.equal(silentState.partial, true)
  assert.equal(silentState.failed, false)
  assert.equal(silentState.decisionId, '')
  assert.deepEqual(Array.from(silentState.partialReasons), ['input_truncated', 'images_missing'])
  assert.equal(silentState.advice, '', '只有警告、没有建议时不得把警告当成建议正文')
  tree = harness.render(nodeReg.component, { node: silentNode })
  const silentText = collectText(tree).join(' ')
  assert.ok(silentText.includes('顾问审阅未完成 — 未给出通过结论'))
  assert.ok(silentText.includes('较早的对话被裁剪'))
  assert.ok(silentText.includes('图片未纳入审阅'))
  assert.ok(!silentText.includes('[Partial review:'))
  assert.ok(!silentText.includes('input_truncated'))
  assert.ok(!silentText.includes('images_missing'))
  assert.equal(tree.props['data-advisor-review-outcome'], 'partial')
  findNodes(tree, n => n.type === 'button' && n.props?.className === 'ca-reviewRowBtn')[0].props.onClick()
  tree = harness.rerender()
  const openSilentText = collectText(tree).join(' ')
  assert.ok(openSilentText.includes('顾问没有给出建议'))
  assert.ok(openSilentText.includes('不能作为通过结论'))
  assert.ok(!openSilentText.includes('[Partial review:'))
  assert.ok(openSilentText.includes('技术明细：input_truncated, images_missing'))
  assert.equal(findNodes(tree, n => n.props?.['data-advisor-review-actions'] === 'true').length, 0, '没有建议就没有引用或忽略')
  assert.equal(findNodes(tree, n => n.props?.['data-advisor-review-action'] !== undefined).length, 0)
  harness.unmount()
})

test('客户端：结局判定结构化优先，兼容没有 outcome= 的旧文本', () => {
  const { mod } = mountClient()
  const def = mod.__reviewRow.createAdvisorReviewDefinition()
  const loc = { kind: 'step', turn: { turn: 1 }, step: { step: 1 } }
  const start = event => def.start(null, { event, role: 'start', location: loc })

  // 旧文本：摘要里没有 outcome=，只有正文里的 <failure kind=…>。
  const legacy = toEvent({
    id: 'rev-legacy',
    role: 'user',
    source: { kind: 'plugin:consult-advisor', form: 'notice', summary: `Advisor final review (route=${ROUTE})` },
    content: [{ type: 'text', text: buildReviewFailureText({ kind: 'timeout', advice: failureText('timeout') }) }],
  }, 51)
  const legacyState = start(legacy)
  assert.equal(legacyState.outcome, 'failed', '旧文本的失败必须仍被认出来')
  assert.equal(legacyState.failureKind, 'timeout')

  // 结构化优先：source.outcome 直接给结局，即使正文里没有失败标记。
  const structured = toEvent({
    id: 'rev-structured',
    role: 'user',
    source: { kind: 'plugin:consult-advisor', form: 'notice', summary: `Advisor final review (route=${ROUTE})`, outcome: 'failed' },
    content: [{ type: 'text', text: '<advisor-review>\n运行时状态：本轮没有给出意见。\n</advisor-review>' }],
  }, 52)
  const structuredState = start(structured)
  assert.equal(structuredState.outcome, 'failed')
  assert.equal(structuredState.failureKind, '', '没有 <failure kind> 就没有类别，不编造')

  // 空输出：失败提示正文为空时，仍必须判为失败，并回落到摘要展示。
  const empty = toEvent(buildReviewFailureMessage({ route: ROUTE, kind: 'unparsable_output', text: '' }), 53)
  const emptyState = start(empty)
  assert.equal(emptyState.outcome, 'failed')
  assert.equal(emptyState.failureKind, 'unparsable_output')
  assert.ok(emptyState.advice !== undefined && emptyState.advice !== null)

  // 超长路由：摘要被截断也不影响结局判定。
  const longRoute = `provider-${'x'.repeat(120)}/model-${'y'.repeat(120)}`
  const longEvent = toEvent(buildReviewFailureMessage({ route: longRoute, kind: 'rate_limited', text: failureText('rate_limited') }), 54)
  const longState = start(longEvent)
  assert.equal(longState.outcome, 'failed')
  assert.equal(longState.failureKind, 'rate_limited')

  // 巡检失败提示（宿主 notice 行，不是顾问行）：客户端不认领，绝不冒充建议行。
  const patrol = toEvent(buildProactiveFailureMessage({ route: ROUTE, kind: 'timeout', text: failureText('timeout') }), 55)
  assert.equal(def.match(patrol), null, '巡检失败走宿主 notice 行，不进顾问行')
})

test('运行时：失败提示首次可见、同因合并成计数，新任务或成功后复位', () => {
  const runtime = createRuntime()
  const session = { id: 's-dedupe', header: { delegationDepth: 0, isSeeded: false } }
  runtime.recordSessionEvent(session, {
    type: 'user/message',
    data: { source: { kind: 'user' }, content: [{ type: 'text', text: '修一下解析器' }] },
  }, 100)

  assert.deepEqual(runtime.noteFailureNotice(session, { kind: 'timeout', channel: 'finalReview' }), { first: true, count: 1, kind: 'timeout' })
  assert.deepEqual(runtime.noteFailureNotice(session, { kind: 'timeout', channel: 'proactive' }), { first: false, count: 2, kind: 'timeout' })
  assert.deepEqual(runtime.noteFailureNotice(session, { kind: 'timeout', channel: 'finalReview' }), { first: false, count: 3, kind: 'timeout' })

  // 换了原因：另一类问题必须重新可见。
  assert.deepEqual(runtime.noteFailureNotice(session, { kind: 'server_error' }), { first: true, count: 1, kind: 'server_error' })

  // 恢复后清冷却：任一通道成功返回后，同一原因再次失败要重新提示。
  runtime.noteReviewAttempted(session)
  assert.deepEqual(runtime.noteFailureNotice(session, { kind: 'server_error' }), { first: true, count: 1, kind: 'server_error' })

  // 新任务（用户发新消息）：冷却与拒发标记一起清零。
  runtime.noteUserDeclined(session, { channel: 'tool', reason: 'not_selected' })
  assert.equal(runtime.autoChannelDeclined(session), true)
  runtime.recordSessionEvent(session, {
    type: 'user/message',
    data: { source: { kind: 'user' }, content: [{ type: 'text', text: '换个任务' }] },
  }, 100)
  assert.equal(runtime.autoChannelDeclined(session), false, '新任务不应继承上一题的拒发')
  assert.deepEqual(runtime.noteFailureNotice(session, { kind: 'server_error' }), { first: true, count: 1, kind: 'server_error' })

  // 未知会话不抛。
  assert.deepEqual(runtime.noteFailureNotice(undefined, { kind: 'timeout' }), { first: true, count: 1, kind: 'unknown' })
})

test('运行时：不完整静默通知按路线与原因去重，完整成功后复位', () => {
  const runtime = createRuntime()
  const session = { id: 's-partial-dedupe', header: { delegationDepth: 0, isSeeded: false } }
  const reasons = ['images_missing', 'input_truncated']
  assert.deepEqual(runtime.notePartialNotice(session, { reasons, route: 'p/m' }), { first: true, count: 1 })
  assert.deepEqual(runtime.notePartialNotice(session, { reasons: [...reasons].reverse(), route: 'p/m' }), { first: false, count: 2 })
  assert.deepEqual(runtime.notePartialNotice(session, { reasons: ['images_missing'], route: 'p/m' }), { first: true, count: 1 })
  assert.deepEqual(runtime.notePartialNotice(session, { reasons: ['images_missing'], route: 'p/other' }), { first: true, count: 1 })

  runtime.noteReviewAttempted(session, { coverage: runtime.coverageSnapshot(session), scope: 'full' })
  assert.deepEqual(runtime.notePartialNotice(session, { reasons: ['images_missing'], route: 'p/m' }), { first: true, count: 1 })
})

/** 造一个只读顾问、且上游必定失败的假宿主。 */
function makeFailingCtx() {
  const calls = []
  return {
    calls,
    get: () => undefined,
    llm: {
      async prepareCall() {
        calls.push({ prepare: true })
        return {
          config: {},
          stream() {
            return (async function* () {
              yield { type: 'finish', reason: { kind: 'error', failure: { status: 503, code: 'UNAVAILABLE' } } }
            })()
          },
        }
      },
    },
    logger: { info() {}, warn() {}, error() {} },
  }
}

const CONFIG = {
  enabled: true,
  provider: 'custom-gpt',
  model: 'gpt-6.2-sol',
  pilotPreset: '',
  strategy: 'breakthrough',
  finalReview: true,
  finalReviewTimeoutMs: 60000,
  finalReviewMaxPerTurn: 2,
  routeContract: 'allow-unverified',
  routeTransport: '',
  routeSandbox: false,
  reasoningEffort: '',
  maxOutputTokens: 2048,
  maxConversationBytes: 120000,
  reviewProfile: 'general',
  confirmBeforeSend: false,
  confirmationTimeoutMs: 60000,
  requireOwnerSource: true,
  maxConcurrentPerProfile: 2,
  contextMode: 'full',
  contextModeExplicit: false,
}

const userMessage = text => ({
  type: 'user/message',
  data: { source: { kind: 'user' }, content: [{ type: 'text', text }] },
})
const toolCall = name => ({ type: 'tool/call', data: { name, callId: `c-${name}-${Math.random().toString(16).slice(2)}` } })
const assistantMessage = text => ({
  type: 'assistant/message',
  data: { message: { content: [{ type: 'text', text }] } },
})

function makeAgent(session) {
  const steered = []
  const injected = []
  return {
    steered,
    injected,
    session,
    model: { current: () => ({ provider: 'antigravity', model: 'gemini-4-neon' }) },
    steer(message) { steered.push(message) },
    inject(message) { injected.push(message) },
  }
}

function makeAppendingSession(id) {
  const appended = []
  return {
    id,
    appended,
    header: { delegationDepth: 0, isSeeded: false },
    append(type, data, opts) { appended.push({ type, data, opts }); return { seq: appended.length } },
  }
}

test('收尾审阅：同一任务里同一个原因重复失败只挂一条提示，其余合并成计数', async () => {
  const ctx = makeFailingCtx()
  const runtime = createRuntime()
  const session = makeAppendingSession('s-merge')
  const agent = makeAgent(session)

  runtime.recordSessionEvent(session, userMessage('修一下解析器'), 100)
  runtime.recordSessionEvent(session, toolCall('read'), 100)

  const hook = createFinalReviewHook({
    ctx,
    readConfig: () => CONFIG,
    routeOf: () => ({ enabled: true, provider: 'custom-gpt', model: 'gpt-6.2-sol' }),
    runtime,
  })

  await hook({ agent, turn: 1, signal: new AbortController().signal })
  assert.equal(session.appended.length, 1, '第一次失败必须看得见')
  assert.ok(session.appended[0].data.source.summary.includes('outcome=failed'))
  assert.ok(session.appended[0].data.content[0].text.includes('server_error'))

  // 同一任务里又干了一批活，顾问再次因同一个原因失败。
  runtime.recordSessionEvent(session, toolCall('write'), 100)
  runtime.recordSessionEvent(session, assistantMessage('改完了。'), 100)
  await hook({ agent, turn: 1, signal: new AbortController().signal })

  assert.equal(ctx.calls.length, 2, '第二次确实又问了顾问')
  assert.equal(session.appended.length, 1, '同因重复失败不再刷第二条提示')
  assert.equal(runtime.statsOf('s-merge').finalReviewCalls, 2, '调用照记，合并的只是提示')
})

test('收尾审阅：没有 append 入口时提示静默跳过，不让回合卡住', async () => {
  const ctx = makeFailingCtx()
  const runtime = createRuntime()
  const session = { id: 's-noappend', header: { delegationDepth: 0, isSeeded: false } }
  const agent = makeAgent(session)

  runtime.recordSessionEvent(session, userMessage('修一下解析器'), 100)
  runtime.recordSessionEvent(session, toolCall('read'), 100)

  const hook = createFinalReviewHook({
    ctx,
    readConfig: () => CONFIG,
    routeOf: () => ({ enabled: true, provider: 'custom-gpt', model: 'gpt-6.2-sol' }),
    runtime,
  })
  await hook({ agent, turn: 1, signal: new AbortController().signal })
  assert.equal(agent.injected.length, 0, '失败不注入建议')
  assert.equal(runtime.statsOf('s-noappend').finalReviewCalls, 1)
})

test('收尾审阅：用户明确「不发」后，同一任务的自动通道不再追问；换题即恢复', async () => {
  const ctx = makeFailingCtx()
  const asks = []
  ctx.userQuestions = {
    async ask(input) {
      asks.push(input)
      // 第一次：用户在确认卡上选「不发送」；之后：正常确认。
      return asks.length === 1
        ? { answers: [{ id: 'consult-advisor-send', selected: ['不发送'] }] }
        : { answers: [{ id: 'consult-advisor-send', selected: ['发送这一次'] }] }
    },
  }
  const runtime = createRuntime()
  const session = makeAppendingSession('s-declined')
  const agent = makeAgent(session)

  runtime.recordSessionEvent(session, userMessage('修一下解析器'), 100)
  runtime.recordSessionEvent(session, toolCall('write'), 100)
  runtime.recordSessionEvent(session, assistantMessage('改完了。'), 100)

  const hook = createFinalReviewHook({
    ctx,
    readConfig: () => ({ ...CONFIG, confirmBeforeSend: true }),
    routeOf: () => ({ enabled: true, provider: 'custom-gpt', model: 'gpt-6.2-sol' }),
    runtime,
  })

  // 1) 用户在确认卡上选了「不发送」：不外发、不提示、记下拒发。
  await hook({ agent, turn: 1, signal: new AbortController().signal })
  assert.equal(asks.length, 1, '先问了一次确认')
  assert.equal(ctx.calls.length, 0, '未确认不得外发')
  assert.equal(session.appended.length, 0, '用户自己拒发不需要失败提示')
  assert.equal(runtime.autoChannelDeclined(session), true)

  // 2) 同一任务里又干了活：自动通道不再追问（不跨通道重弹同一请求）。
  runtime.recordSessionEvent(session, toolCall('write'), 100)
  runtime.recordSessionEvent(session, assistantMessage('又改了一处。'), 100)
  await hook({ agent, turn: 1, signal: new AbortController().signal })
  assert.equal(asks.length, 1, '同一任务被拒发后连确认卡都不再弹')
  assert.equal(ctx.calls.length, 0, '同一任务被拒发后不再追问')
  assert.equal(session.appended.length, 0)

  // 3) 用户换了题：自动通道恢复。
  runtime.recordSessionEvent(session, userMessage('换成查一下这个报错'), 100)
  runtime.recordSessionEvent(session, toolCall('write'), 100)
  runtime.recordSessionEvent(session, assistantMessage('查完了。'), 100)
  assert.equal(runtime.autoChannelDeclined(session), false)
  await hook({ agent, turn: 2, signal: new AbortController().signal })
  assert.equal(asks.length, 2, '新任务里重新征求确认')
  assert.equal(ctx.calls.length, 1, '新任务里自动通道恢复追问')
})

test('收尾审阅：确认卡没人回答（no_answer）不算用户拒发，自动通道照常尝试', async () => {
  const ctx = makeFailingCtx()
  const asks = []
  ctx.userQuestions = { async ask(input) { asks.push(input); return { answers: [] } } }
  const runtime = createRuntime()
  const session = makeAppendingSession('s-noanswer')
  const agent = makeAgent(session)

  runtime.recordSessionEvent(session, userMessage('修一下解析器'), 100)
  runtime.recordSessionEvent(session, toolCall('write'), 100)
  runtime.recordSessionEvent(session, assistantMessage('改完了。'), 100)

  const hook = createFinalReviewHook({
    ctx,
    readConfig: () => ({ ...CONFIG, confirmBeforeSend: true }),
    routeOf: () => ({ enabled: true, provider: 'custom-gpt', model: 'gpt-6.2-sol' }),
    runtime,
  })
  await hook({ agent, turn: 1, signal: new AbortController().signal })
  assert.equal(asks.length, 1)
  assert.equal(runtime.autoChannelDeclined(session), false, '卡片没被回答不是用户决定')

  runtime.recordSessionEvent(session, toolCall('write'), 100)
  await hook({ agent, turn: 1, signal: new AbortController().signal })
  assert.equal(asks.length, 2, '下一批活仍要问一次')
  assert.equal(ctx.calls.length, 0, '没确认就不外发')
})

test('工具通道：失败结果永远明说「本轮没有给出意见」，不出现无异议口径', () => {
  for (const kind of ['timeout', 'server_error', 'rate_limited', 'route_unavailable', 'unparsable_output', 'output_truncated', 'cancelled', 'unknown']) {
    const value = buildResult('unavailable', { failureKind: kind, route: ROUTE })
    const text = renderResult({}, value)[0].text
    assert.ok(text.includes('本轮没有给出意见'), `${kind}：${text}`)
    assert.ok(!/无异议|已通过|approved|no concerns/i.test(text), `${kind} 不得出现通过口径：${text}`)
    assert.ok(text.includes(`kind=${kind}`), '机器可读的失败类别要带上')
  }
})

test('跨通道：用户在工具确认卡上明确「不发」后，同一任务的巡检不再追问；换题即恢复', async () => {
  const main = { provider: 'local', model: 'main' }
  const sent = []
  const asks = []
  const runtime = createRuntime()
  const session = {
    id: 's-cross',
    header: { delegationDepth: 0, isSeeded: false },
    append() { return { seq: 1 } },
  }
  const agent = { session, model: { current: () => main }, inject() {} }
  const config = normalizeConfig({
    enabled: true,
    provider: 'remote',
    model: 'first',
    strategy: 'proactive',
    reviewEverySteps: 1,
    confirmBeforeSend: true,
    finalReview: true,
  }).config
  const ctx = {
    get: () => undefined,
    logger: { info() {}, warn() {}, error() {} },
    userQuestions: {
      async ask({ questions }) {
        asks.push(questions)
        return { answers: [{ id: questions[0].id, selected: ['不发送'] }] }
      },
    },
    llm: {
      async prepareCall(route) {
        return {
          config: { ...route },
          async *stream(request) {
            sent.push(request)
            yield { type: 'text-delta', index: 0, text: 'NO_CONCERNS' }
            yield { type: 'finish', reason: { kind: 'stop' } }
          },
        }
      },
    },
  }
  const deps = {
    ctx,
    readConfig: () => config,
    routeOf: () => ({ enabled: true, provider: 'remote', model: 'first' }),
    runtime,
    activeForStep: () => true,
  }
  const payload = {
    agent,
    turn: 1,
    step: 2,
    signal: new AbortController().signal,
    modelSelection: main,
    messages: [],
  }
  const feed = () => {
    runtime.recordSessionEvent(session, { type: 'turn/start', data: { turn: 1 } }, 100)
    runtime.recordSessionEvent(session, userMessage('修一下解析器'), 100)
    runtime.recordSessionEvent(session, toolCall('edit'), 100)
    runtime.recordSessionEvent(session, assistantMessage('Done.'), 100)
    runtime.recordSessionEvent(session, { type: 'step/end', data: {} }, 100)
    runtime.recordSessionEvent(session, { type: 'step/end', data: {} }, 100)
  }
  feed()

  // 1) 工具通道（非 proactive 策略）：用户在确认卡上选「不发送」。
  const toolConfig = { ...config, strategy: 'minimax' }
  const result = await createTool(ctx, () => toolConfig, runtime).execute({ phase: 'solve' }, payload)
  assert.equal(result.status, 'not_confirmed')
  assert.equal(asks.length, 1)
  assert.equal(sent.length, 0, '未确认不得外发')
  assert.equal(runtime.autoChannelDeclined(session), true, '拒发按任务记下，跨通道生效')

  // 2) 同一任务里切到 proactive 且巡检到点：不跨通道重弹同一请求，连确认卡都不弹。
  runtime.syncStrategy(session, 'proactive')
  runtime.recordSessionEvent(session, { type: 'step/end', data: {} }, 100)
  const decision = await createProactivePreStep(deps)(payload, async () => ({ kind: 'enter', messages: [] }))
  assert.equal(asks.length, 1, '巡检不再弹确认卡')
  assert.equal(sent.length, 0, '巡检不再外发')
  assert.equal((decision.messages ?? []).length, 0, '巡检不再塞 notice')

  // 3) 用户换了题：巡检恢复。
  feed()
  assert.equal(runtime.autoChannelDeclined(session), false)
  await createProactivePreStep(deps)(payload, async () => ({ kind: 'enter', messages: [] }))
  assert.equal(asks.length, 2, '新任务里巡检重新征求确认')
})

test('安全审查回归 #15 & #16：proactive 确认窗受通道预算上限约束；自动通道无确认入口复用失败通知行（含去重）', async () => {
  // #15：proactive 确认窗上限不得超过 proactiveTimeoutMs
  const runtime15 = createRuntime()
  const session15 = { id: 's-p15', header: { delegationDepth: 0, isSeeded: false }, append() {} }
  const main = { provider: 'deepseek', model: 'deepseek-chat' }
  const agent15 = { session: session15, model: { current: () => main }, steer() {} }
  runtime15.recordSessionEvent(session15, { type: 'turn/start', data: { turn: 1 } }, 100)
  runtime15.recordSessionEvent(session15, userMessage('修一下'), 100)
  runtime15.recordSessionEvent(session15, toolCall('edit'), 100)
  runtime15.recordSessionEvent(session15, assistantMessage('Done'), 100)
  runtime15.recordSessionEvent(session15, { type: 'step/end', data: {} }, 100)
  runtime15.recordSessionEvent(session15, { type: 'step/end', data: {} }, 100)
  const t0 = performance.now()
  const ctx15 = {
    get: () => undefined,
    logger: { info() {}, warn() {}, error() {} },
    userQuestions: {
      async ask({ signal }) {
        await new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason), { once: true })
        })
      },
    },
    llm: { async prepareCall() { throw new Error('should not dispatch') } },
  }
  await createProactivePreStep({
    ctx: ctx15,
    readConfig: () => ({
      enabled: true, strategy: 'proactive', reviewEverySteps: 2,
      confirmBeforeSend: true, confirmationTimeoutMs: 60_000, proactiveTimeoutMs: 40,
      maxConcurrentPerProfile: 2, maxConversationBytes: 120_000, maxOutputTokens: 256,
      secretPolicy: 'mask', redactBeforeSend: true, privacyTier: 'full',
      routeContract: 'allow-unverified', routeTransport: '', routeSandbox: false,
      requireOwnerSource: true, outboundImagesEnabled: false, maxOutboundImages: 0, maxOutboundImageBytes: 1024,
    }),
    routeOf: () => ({ enabled: true, provider: 'remote', model: 'm' }),
    runtime: runtime15,
    activeForStep: () => true,
  })({ agent: agent15, turn: 1, step: 2, signal: new AbortController().signal, modelSelection: main, messages: [] }, async () => ({ kind: 'enter', messages: [] }))
  const elapsed = performance.now() - t0
  assert.ok(elapsed < 500, `proactive 确认窗应受 proactiveTimeoutMs(40ms) 上限约束而非 60s，实测 ${elapsed.toFixed(1)}ms`)

  // #16：无确认入口（no_answerer）时巡检与收尾复用既有失败通知行，且跨通道同任务去重只发 1 次
  const runtime16 = createRuntime()
  const appended = []
  const session16 = {
    id: 's-p16',
    header: { delegationDepth: 0, isSeeded: false },
    append(type, data) { appended.push({ type, data }) },
  }
  const agent16 = { session: session16, model: { current: () => main }, steer() {} }
  runtime16.recordSessionEvent(session16, { type: 'turn/start', data: { turn: 1 } }, 100)
  runtime16.recordSessionEvent(session16, userMessage('检查逻辑'), 100)
  runtime16.recordSessionEvent(session16, toolCall('edit'), 100)
  runtime16.recordSessionEvent(session16, assistantMessage('Done'), 100)
  runtime16.recordSessionEvent(session16, { type: 'step/end', data: {} }, 100)
  runtime16.recordSessionEvent(session16, { type: 'step/end', data: {} }, 100)
  const noAnswererCtx = {
    get: () => undefined,
    logger: { info() {}, warn() {}, error() {} },
    userQuestions: { async ask() { throw new Error('no interactive answerer') } },
    llm: { async prepareCall() { throw new Error('should not dispatch') } },
  }
  const cfg16 = {
    enabled: true, strategy: 'proactive', reviewEverySteps: 2, finalReview: true,
    finalReviewMaxPerTurn: 2, finalReviewTimeoutMs: 5000, finalReviewInterimMode: 'skip',
    finalReviewProactiveFallback: true,
    confirmBeforeSend: true, confirmationTimeoutMs: 5000, proactiveTimeoutMs: 5000,
    maxConcurrentPerProfile: 2, maxConversationBytes: 120_000, maxOutputTokens: 256,
    secretPolicy: 'mask', redactBeforeSend: true, privacyTier: 'full',
    routeContract: 'allow-unverified', routeTransport: '', routeSandbox: false,
    requireOwnerSource: true, outboundImagesEnabled: false, maxOutboundImages: 0, maxOutboundImageBytes: 1024,
    pilotPreset: '', scope: 'all', mainModels: [],
  }
  const proRes = await createProactivePreStep({
    ctx: noAnswererCtx,
    readConfig: () => cfg16,
    routeOf: () => ({ enabled: true, provider: 'remote', model: 'm' }),
    runtime: runtime16,
    activeForStep: () => true,
  })({ agent: agent16, turn: 1, step: 2, signal: new AbortController().signal, modelSelection: main, messages: [] }, async () => ({ kind: 'enter', messages: [] }))
  assert.equal(proRes.messages.length, 1, '巡检无确认入口时必须返回可见失败通知行')
  assert.ok(proRes.messages[0].content[0].text.includes('没有发送前确认入口'))

  // 同任务下紧接着收尾复核也遇到 no_answerer：按既有去重合并，不再重复刷第二条
  await createFinalReviewHook({
    ctx: noAnswererCtx,
    readConfig: () => cfg16,
    routeOf: () => ({ enabled: true, provider: 'remote', model: 'm' }),
    runtime: runtime16,
  })({ agent: agent16, turn: 1, signal: new AbortController().signal })
  assert.equal(appended.length, 0, '同任务已提示过 no_answerer 时收尾复核应合并去重不刷屏')

  // 新任务下收尾复核首次遇到 no_answerer：必须挂出一条失败通知行
  runtime16.recordSessionEvent(session16, { type: 'turn/start', data: { turn: 2 } }, 100)
  runtime16.recordSessionEvent(session16, userMessage('新任务'), 100)
  runtime16.recordSessionEvent(session16, toolCall('edit'), 100)
  runtime16.recordSessionEvent(session16, assistantMessage('Done 2'), 100)
  await createFinalReviewHook({
    ctx: noAnswererCtx,
    readConfig: () => cfg16,
    routeOf: () => ({ enabled: true, provider: 'remote', model: 'm' }),
    runtime: runtime16,
  })({ agent: agent16, turn: 2, signal: new AbortController().signal })
  assert.equal(appended.length, 1, '新任务收尾复核首次遇到 no_answerer 必须挂可见失败行')
  assert.ok(appended[0].data.content[0].text.includes('没有发送前确认入口'))

  // 确认卡未回答（no_answer）与确认超时（confirmation_timeout）同样挂出可见失败行
  const noAnswerCtx = {
    get: () => undefined,
    userQuestions: { async ask() { return { answers: [] } } },
    llm: { async prepareCall() { throw new Error('should not call llm') } },
  }
  runtime16.recordSessionEvent(session16, { type: 'turn/start', data: { turn: 3 } }, 100)
  runtime16.recordSessionEvent(session16, userMessage('任务三'), 100)
  runtime16.recordSessionEvent(session16, toolCall('edit'), 100)
  runtime16.recordSessionEvent(session16, assistantMessage('Done 3'), 100)
  await createFinalReviewHook({
    ctx: noAnswerCtx,
    readConfig: () => cfg16,
    routeOf: () => ({ enabled: true, provider: 'remote', model: 'm' }),
    runtime: runtime16,
  })({ agent: agent16, turn: 3, signal: new AbortController().signal })
  assert.equal(appended.length, 2, 'no_answer 首次也应挂出可见失败通知行')
  assert.ok(appended[1].data.content[0].text.includes('未收到回答'))
})
