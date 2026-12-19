import test from 'node:test'
import assert from 'node:assert/strict'

import { createFinalReviewHook, buildFinalReviewMessage } from '../src/final-review.js'
import { createInsights } from '../src/insights.js'
import { createRuntime } from '../src/runtime.js'
import { buildAdvisorPolicy } from '../src/policy.js'
import {
  ADVISOR_REVIEW_OPENING_TAG,
  REVIEW_NOTE_ANSWER,
  REVIEW_NOTE_FINAL,
  REVIEW_NOTE_FOLLOWUP,
  REVIEW_NOTE_PROACTIVE,
  buildReviewAdviceText,
  isNoConcerns,
  parseReviewOutcome,
} from '../src/review.js'
import { buildConversation } from '../src/conversation.js'

/** 造一个假的宿主 ctx：顾问请求走 llm.prepareCall/stream，可记录请求。 */
function makeCtx(reply) {
  const calls = []
  const ctx = {
    calls,
    get: () => undefined,
    llm: {
      async prepareCall(config) {
        calls.push({ config })
        return {
          config: {},
          stream(request) {
            calls.push({ request })
            return (async function* () {
              yield { type: 'text-delta', index: 0, text: reply }
              yield { type: 'finish', reason: { kind: 'stop' } }
            })()
          },
        }
      },
    },
    logger: { info() {}, warn() {}, error() {} },
  }
  return ctx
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
  requireOwnerSource: true,
  maxConcurrentPerProfile: 2,
  contextMode: 'full',
  contextModeExplicit: false,
}

/** 造一个假的 agent：记录 steer/inject 调用，带 session 与 model 路由。 */
function makeAgent(session, model = { provider: 'antigravity', model: 'gemini-4-neon' }) {
  const steered = []
  const injected = []
  return {
    steered,
    injected,
    session,
    model: { current: () => model },
    steer(message) { steered.push(message) },
    inject(message) { injected.push(message) },
  }
}

/** 造一条人工消息事件。 */
const userMessage = text => ({
  type: 'user/message',
  data: { source: { kind: 'user' }, content: [{ type: 'text', text }] },
})

/** 造一次普通工具调用事件（= 主模型干了活）。 */
const toolCall = name => ({ type: 'tool/call', data: { name, callId: `c-${name}` } })

/** 造一次带参数的工具调用事件。 */
const toolCallWith = (name, args) => ({
  type: 'tool/call',
  data: { name, callId: `c-${name}-${Math.random().toString(16).slice(2)}`, arguments: args },
})

/** 造一条助手正文事件。 */
const assistantMessage = text => ({
  type: 'assistant/message',
  data: { message: { content: [{ type: 'text', text }] } },
})

test('审阅提示词族：静默优先，与工具模式共用同一段固定系统提示（缓存靠它）+ 禁自指 + 无反证不删判断 + 增量更正', () => {
  const review = buildAdvisorPolicy('general', 'silent-review')
  assert.ok(review.includes('NO_CONCERNS'))
  assert.ok(review.includes('Reply with exactly NO_CONCERNS and nothing else'))
  assert.ok(/silence is the default/i.test(review), '审阅族默认沉默')
  assert.ok(/never cite the fact that this review is running/i.test(review), '严禁以审阅自身为证据')
  assert.ok(/no optional feedback tier/i.test(review), '不设 optional 栏位，纯风格保持沉默')
  assert.ok(/Do not ask the agent to delete a bounded judgment/i.test(review), '无明确反证不删有边界判断')
  // 中途审阅、产物交付、纯回答与二审的 system prompt 必须逐字相同（provider 前缀缓存要靠它）。
  assert.equal(buildAdvisorPolicy('general', 'silent-review'), buildAdvisorPolicy('general', 'silent-review'))
  // 工具通道、静默审阅、难题突破共用同一段逐字不变的固定文本；走哪套口径由末尾的种类说明决定。
  const tool = buildAdvisorPolicy('general', 'review')
  assert.ok(tool.includes('Requirements'))
  assert.equal(review, tool, '相邻两次咨询的系统提示必须逐字相同')
  assert.equal(buildAdvisorPolicy('general', 'silent-review'), buildAdvisorPolicy('general', 'breakthrough'))
  assert.ok(review.includes('Kind: silent-review'))
  assert.ok(review.includes('Kind: review'))
  // 四种阶段说明彼此区分且各守边界。
  assert.notEqual(REVIEW_NOTE_PROACTIVE, REVIEW_NOTE_FINAL)
  assert.notEqual(REVIEW_NOTE_ANSWER, REVIEW_NOTE_FINAL)
  assert.ok(REVIEW_NOTE_PROACTIVE.includes('unfinished'))
  assert.ok(REVIEW_NOTE_FINAL.includes('before the final delivery'))
  assert.ok(/latest human message for this turn/i.test(REVIEW_NOTE_FINAL), '交付口径优先回指本轮最新人工消息')
  assert.ok(/answer-only turn/i.test(REVIEW_NOTE_ANSWER), '回答口径标明纯只读查询')
  assert.ok(/latest human message for this turn/i.test(REVIEW_NOTE_ANSWER), '回答口径同样锚定本轮最新人工消息')
  assert.ok(/Follow-up review constraint/i.test(REVIEW_NOTE_FOLLOWUP), '二审口径只审新增产物改动与未闭环硬伤')
  // 首轮起禁全文重写、禁答辩体、只面向用户发简短增量更正。
  const injected = buildReviewAdviceText({ advice: 'Check X', final: true })
  assert.ok(/do NOT rewrite your entire answer/i.test(injected))
  assert.ok(/do NOT address the advisor/i.test(injected))
  assert.ok(/incremental correction or supplement/i.test(injected))
  assert.ok(/quarter of the message/i.test(injected))
})

test('审阅结局解析：NO_CONCERNS 归为静默，其余归为建议', () => {
  assert.equal(isNoConcerns('NO_CONCERNS'), true)
  assert.equal(isNoConcerns('**NO_CONCERNS**'), true)
  assert.equal(isNoConcerns('`NO_CONCERNS`'), true)
  assert.equal(isNoConcerns('NO_CONCERNS.'), true)
  assert.equal(isNoConcerns('the agent should check X'), false)

  assert.deepEqual(parseReviewOutcome('NO_CONCERNS'), { ok: true, outcome: 'no_concerns', text: '', truncated: false })
  const advice = parseReviewOutcome('Check the sign handling in src/a.js')
  assert.equal(advice.ok, true)
  assert.equal(advice.outcome, 'advice')
  assert.equal(advice.text, 'Check the sign handling in src/a.js')
  assert.equal(parseReviewOutcome('').ok, false)
})

test('交付前审阅：模型干了活（写产物）且顾问有新发现时，建议被交回主模型', async () => {
  const ctx = makeCtx('Check the sign handling in src/a.js')
  const runtime = createRuntime()
  const session = { id: 's-final', header: { delegationDepth: 0, isSeeded: false } }
  const agent = makeAgent(session)

  runtime.recordSessionEvent(session, userMessage('Fix the parser'), 100)
  runtime.recordSessionEvent(session, toolCall('write'), 100)
  runtime.recordSessionEvent(session, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'Done.' }] } } }, 100)

  const hook = createFinalReviewHook({
    ctx,
    readConfig: () => CONFIG,
    routeOf: () => ({ enabled: true, provider: 'custom-gpt', model: 'gpt-6.2-sol' }),
    runtime,
  })

  await hook({ agent, turn: 1, signal: new AbortController().signal })

  assert.equal(ctx.calls.length, 2, '应发起一次顾问请求')
  assert.equal(ctx.calls[1].request.system, buildAdvisorPolicy('general', 'silent-review'))
  assert.ok(ctx.calls[1].request.messages[0].content[0].text.includes(REVIEW_NOTE_FINAL))
  assert.ok(!ctx.calls[1].request.messages[0].content[0].text.includes(REVIEW_NOTE_FOLLOWUP), '首审不应附带二审边界说明')
  assert.equal(agent.injected.length, 1, '建议应作为一条 next-step 消息交回主模型')
  assert.equal(agent.injected[0].role, 'user')
  assert.ok(agent.injected[0].content[0].text.startsWith(ADVISOR_REVIEW_OPENING_TAG))
  assert.ok(agent.injected[0].content[0].text.includes('Check the sign handling'))

  const stats = runtime.statsOf('s-final')
  assert.equal(stats.finalReviewCalls, 1)
  assert.equal(stats.finalReviewAdvices, 1)
  assert.equal(stats.finalReviewNoConcerns, 0)
})

test('关联令牌（端到端）：决策 id 从决策日志一路透到注入消息的 source，客户端据此回传', async () => {
  const ctx = makeCtx('Check the sign handling in src/a.js')
  // 必须带观测层：决策 id 是观测层写决策记录时生成的，没有它就没有令牌。
  const insights = createInsights({
    readConfig: () => ({ decisionLogEnabled: false }),
    now: () => 1_700_000_000_000,
  })
  const runtime = createRuntime({ insights })
  const session = { id: 's-token', header: { delegationDepth: 0, isSeeded: false } }
  const agent = makeAgent(session)

  runtime.recordSessionEvent(session, userMessage('Fix the parser'), 100)
  runtime.recordSessionEvent(session, toolCall('write'), 100)
  runtime.recordSessionEvent(session, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'Done.' }] } } }, 100)

  const hook = createFinalReviewHook({
    ctx,
    readConfig: () => CONFIG,
    routeOf: () => ({ enabled: true, provider: 'custom-gpt', model: 'gpt-6.2-sol' }),
    runtime,
  })

  await hook({ agent, turn: 1, signal: new AbortController().signal })

  assert.equal(agent.injected.length, 1)
  const token = agent.injected[0].source?.decisionId
  assert.equal(typeof token, 'string', '注入消息必须带决策 id 令牌')
  assert.match(token, /^d-[0-9a-z]+-[0-9a-z]+$/, `令牌形状不对：${token}`)
  // 令牌里绝不含建议正文。
  assert.ok(!JSON.stringify(agent.injected[0].source).includes('Check the sign handling'))
})

test('交付前审阅：顾问说 NO_CONCERNS 时不打扰主模型（静默结局）', async () => {
  const ctx = makeCtx('NO_CONCERNS')
  const runtime = createRuntime()
  const session = { id: 's-quiet', header: { delegationDepth: 0, isSeeded: false } }
  const agent = makeAgent(session)

  runtime.recordSessionEvent(session, userMessage('Fix the parser'), 100)
  runtime.recordSessionEvent(session, toolCall('read'), 100)

  const hook = createFinalReviewHook({
    ctx,
    readConfig: () => CONFIG,
    routeOf: () => ({ enabled: true, provider: 'custom-gpt', model: 'gpt-6.2-sol' }),
    runtime,
  })

  await hook({ agent, turn: 1, signal: new AbortController().signal })

  assert.equal(ctx.calls.length, 2)
  assert.equal(agent.injected.length, 0, '静默结局不应打扰主模型')
  const stats = runtime.statsOf('s-quiet')
  assert.equal(stats.finalReviewCalls, 1)
  assert.equal(stats.finalReviewNoConcerns, 1)
})

test('交付前审阅：模型没干活 / 顾问已看过 / 开关关闭时都不发起请求', async () => {
  // 1) 模型只答了一句话，没有工具调用 → 没有可审的工作。
  const ctxA = makeCtx('something')
  const runtimeA = createRuntime()
  const sessionA = { id: 's-nowork', header: { delegationDepth: 0, isSeeded: false } }
  runtimeA.recordSessionEvent(sessionA, userMessage('What time is it?'), 100)
  const hookA = createFinalReviewHook({
    ctx: ctxA,
    readConfig: () => CONFIG,
    routeOf: () => ({ enabled: true, provider: 'custom-gpt', model: 'gpt-6.2-sol' }),
    runtime: runtimeA,
  })
  await hookA({ agent: makeAgent(sessionA), turn: 1, signal: new AbortController().signal })
  assert.equal(ctxA.calls.length, 0, '没有工具工作时不应请顾问')

  // 2) 模型自己问过顾问（工具模式）→ 顾问已经看过这批工作。
  const ctxB = makeCtx('something')
  const runtimeB = createRuntime()
  const sessionB = { id: 's-consulted', header: { delegationDepth: 0, isSeeded: false } }
  runtimeB.recordSessionEvent(sessionB, userMessage('Fix the parser'), 100)
  runtimeB.recordSessionEvent(sessionB, toolCall('consult_advisor'), 100)
  const hookB = createFinalReviewHook({
    ctx: ctxB,
    readConfig: () => CONFIG,
    routeOf: () => ({ enabled: true, provider: 'custom-gpt', model: 'gpt-6.2-sol' }),
    runtime: runtimeB,
  })
  await hookB({ agent: makeAgent(sessionB), turn: 1, signal: new AbortController().signal })
  assert.equal(ctxB.calls.length, 0, '模型已自问过顾问时不应再审')

  // 3) 开关关闭 → 完全不审。
  const ctxC = makeCtx('something')
  const runtimeC = createRuntime()
  const sessionC = { id: 's-off', header: { delegationDepth: 0, isSeeded: false } }
  runtimeC.recordSessionEvent(sessionC, userMessage('Fix the parser'), 100)
  runtimeC.recordSessionEvent(sessionC, toolCall('read'), 100)
  const hookC = createFinalReviewHook({
    ctx: ctxC,
    readConfig: () => ({ ...CONFIG, finalReview: false }),
    routeOf: () => ({ enabled: true, provider: 'custom-gpt', model: 'gpt-6.2-sol' }),
    runtime: runtimeC,
  })
  await hookC({ agent: makeAgent(sessionC), turn: 1, signal: new AbortController().signal })
  assert.equal(ctxC.calls.length, 0, '关闭时不应请顾问')
})

test('交付前审阅：防环——改写回复后同一轮不再审，且每轮最多审 maxFinalReviewsPerTurn 次', async () => {
  const ctx = makeCtx('Some advice')
  const runtime = createRuntime()
  const session = { id: 's-loop', header: { delegationDepth: 0, isSeeded: false } }
  const agent = makeAgent(session)

  runtime.recordSessionEvent(session, userMessage('Fix the parser'), 100)
  runtime.recordSessionEvent(session, toolCall('read'), 100)

  const hook = createFinalReviewHook({
    ctx,
    readConfig: () => CONFIG,
    routeOf: () => ({ enabled: true, provider: 'custom-gpt', model: 'gpt-6.2-sol' }),
    runtime,
  })

  await hook({ agent, turn: 1, signal: new AbortController().signal })
  assert.equal(ctx.calls.length, 2, '第一次应审')

  // 模型只是改写了回复，没有新工具调用 → 不再审。
  await hook({ agent, turn: 1, signal: new AbortController().signal })
  assert.equal(ctx.calls.length, 2, '同一批工作不应重复审')

  // 模型又改了产物（显式写操作）→ 允许再审一次并附带二审边界说明，仍受每轮上限约束。
  runtime.recordSessionEvent(session, toolCall('write'), 100)
  await hook({ agent, turn: 1, signal: new AbortController().signal })
  assert.equal(ctx.calls.length, 4, '有显式产物改动时应再审一次')
  assert.ok(ctx.calls[3].request.messages[0].content[0].text.includes(REVIEW_NOTE_FOLLOWUP), '二审应附带新增改动聚焦边界')

  runtime.recordSessionEvent(session, toolCall('write'), 100)
  await hook({ agent, turn: 1, signal: new AbortController().signal })
  assert.equal(ctx.calls.length, 4, '同一轮超过上限后不再审')
})

test('交付前审阅：一审后若仅做只读查证（含无写标记的 pwsh/py/node 读日志），不重武装二审', async () => {
  const ctx = makeCtx('Narrow your claim to observed evidence')
  const runtime = createRuntime()
  const session = { id: 's-readonly-followup', header: { delegationDepth: 0, isSeeded: false } }
  const agent = makeAgent(session)

  runtime.recordSessionEvent(session, userMessage('本次的 advisor 调用是否在预期内？'), 100)
  runtime.recordSessionEvent(session, toolCallWith('read', '{"path":"session.log"}'), 100)
  runtime.recordSessionEvent(session, assistantMessage('都在预期内。'), 100)

  const hook = createFinalReviewHook({
    ctx,
    readConfig: () => CONFIG,
    routeOf: () => ({ enabled: true, provider: 'custom-gpt', model: 'gpt-6.2-sol' }),
    runtime,
  })

  await hook({ agent, turn: 4, signal: new AbortController().signal })
  assert.equal(ctx.calls.length, 2, '首审正常触发')
  assert.ok(ctx.calls[1].request.messages[0].content[0].text.includes(REVIEW_NOTE_ANSWER), '纯只读问答首审走回答口径')

  // 复现真实会话 Turn 4：主模型回应一审时只做了 grep 与无写标记的 pwsh / py -c / node -e 查证。
  runtime.recordSessionEvent(session, toolCallWith('grep', '{"pattern":"writeDiag"}'), 100)
  runtime.recordSessionEvent(session, toolCallWith('pwsh', '{"command":"$p=\\"cordis.patch.yml\\"; $t=Get-Content $p -Raw; Write-Output $t"}'), 100)
  runtime.recordSessionEvent(session, toolCallWith('pwsh', '{"command":"py -3.12 -c \\"import json, zstandard; print(1)\\""}'), 100)
  runtime.recordSessionEvent(session, toolCallWith('pwsh', '{"command":"node --input-type=module -e \\"console.log(1)\\""}'), 100)
  runtime.recordSessionEvent(session, assistantMessage('更正：已按日志核实，前 3 轮记录与上限相符。'), 100)

  await hook({ agent, turn: 4, signal: new AbortController().signal })
  assert.equal(ctx.calls.length, 2, '一审后仅有查证无产物写入时，不得重触二审')
})

test('交付前审阅：零写入却声称已修改文件时，不走回答口径而升格为产物交付严审（防谎报）', async () => {
  const ctx = makeCtx('You did not actually modify src/a.js')
  const runtime = createRuntime()
  const session = { id: 's-false-claim', header: { delegationDepth: 0, isSeeded: false } }
  const agent = makeAgent(session)

  runtime.recordSessionEvent(session, userMessage('修一下 src/a.js'), 100)
  runtime.recordSessionEvent(session, toolCallWith('read', '{"path":"src/a.js"}'), 100)
  runtime.recordSessionEvent(session, assistantMessage('已修改 src/a.js 并修复了该问题。'), 100)

  const hook = createFinalReviewHook({
    ctx,
    readConfig: () => CONFIG,
    routeOf: () => ({ enabled: true, provider: 'custom-gpt', model: 'gpt-6.2-sol' }),
    runtime,
  })

  await hook({ agent, turn: 1, signal: new AbortController().signal })
  assert.equal(ctx.calls.length, 2)
  const sent = ctx.calls[1].request.messages[0].content[0].text
  assert.ok(sent.includes(REVIEW_NOTE_FINAL), '零写入谎报修改应按产物交付口径严审')
  assert.ok(!sent.includes(REVIEW_NOTE_ANSWER))
})

test('交付前审阅：顾问调用失败时 fail-open，回合照常关闭，但失败必须看得见', async () => {
  const ctx = {
    calls: [],
    get: () => undefined,
    llm: {
      async prepareCall() {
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
  const runtime = createRuntime()
  const appended = []
  const session = {
    id: 's-fail',
    header: { delegationDepth: 0, isSeeded: false },
    append(type, data, opts) { appended.push({ type, data, opts }); return { seq: appended.length } },
  }
  const agent = makeAgent(session)
  runtime.recordSessionEvent(session, userMessage('Fix the parser'), 100)
  runtime.recordSessionEvent(session, toolCall('read'), 100)

  const hook = createFinalReviewHook({
    ctx,
    readConfig: () => CONFIG,
    routeOf: () => ({ enabled: true, provider: 'custom-gpt', model: 'gpt-6.2-sol' }),
    runtime,
  })
  await hook({ agent, turn: 1, signal: new AbortController().signal })

  assert.equal(agent.injected.length, 0, '失败时不应注入建议')
  assert.equal(agent.steered.length, 0, '失败时不应 steer 主模型')
  const stats = runtime.statsOf('s-fail')
  assert.equal(stats.finalReviewCalls, 1)
  assert.equal(stats.finalReviewAdvices, 0)

  // 但失败**必须看得见**：往会话里挂一条 notice，说明本轮没给出意见。
  // （否则用户会把「顾问没应答」误读成「顾问认为没问题」。）
  assert.equal(appended.length, 1, '失败应挂一条可见提示')
  assert.equal(appended[0].type, 'user/message')
  assert.equal(appended[0].data.source.kind, 'plugin:consult-advisor')
  assert.equal(appended[0].data.source.form, 'notice')
  assert.ok(
    appended[0].data.source.summary.includes('outcome=failed'),
    `notice 摘要应标出失败结局：${appended[0].data.source.summary}`,
  )
  const text = appended[0].data.content[0].text
  assert.ok(text.includes('server_error'), '提示应写明失败类别')
  assert.ok(text.includes('本轮没有给出意见'), '提示应点明本轮没有给出意见')
  assert.ok(text.startsWith('<advisor-review>'), '提示应声明「不是用户的话」')
})

test('会话重建：<advisor-review> 建议与普通巡检 notice 分开命名，且 notice 摘要语言无关', () => {
  const reviewMessage = buildFinalReviewMessage({ advice: 'Check X', route: 'custom-gpt/gpt-6.2-sol' })
  assert.equal(reviewMessage.source.kind, 'plugin:consult-advisor')
  assert.equal(reviewMessage.source.form, 'notice')
  assert.equal(reviewMessage.source.summary, 'Advisor final review (route=custom-gpt/gpt-6.2-sol, outcome=advice)')
  const conv = buildConversation([
    { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: 'Original task' }] } },
    { type: 'user/message', data: reviewMessage },
  ])
  assert.equal(conv.userMessages.length, 1, '审阅建议不算人工输入')
  assert.equal(conv.messages.length, 2)
  assert.equal(conv.messages[1].name, 'advisor_review')
  assert.ok(conv.messages[1].content.includes(ADVISOR_REVIEW_OPENING_TAG))
})

test('关联令牌：审阅消息带决策 id，且令牌里没有建议正文', () => {
  const advice = '请按 report.md 里的数值重写。'
  const withToken = buildFinalReviewMessage({ advice, route: 'custom-gpt/gpt-6.2-sol', decisionId: 'd-mfk3n2-1' })
  assert.equal(withToken.source.decisionId, 'd-mfk3n2-1')
  assert.ok(!JSON.stringify(withToken.source).includes('report.md'), '令牌信封不得含建议正文')
  // 没有决策 id 时不带这个字段（老路径与失败提示都走这里）。
  assert.equal(buildFinalReviewMessage({ advice, route: 'x/y' }).source.decisionId, undefined)
})

// --- 痛点 2：实质交付 vs 只读巡检 / 异步等待 ---

/**
 * 造一个「查了日志 + 注册了定时任务 + 回一句进度」的回合。
 * @param {object} runtime 运行时。
 * @param {object} session 会话。
 * @param {string} reply 收尾回复。
 */
function feedInterimTurn(runtime, session, reply) {
  runtime.recordSessionEvent(session, userMessage('跟进后台任务进展'), 100)
  runtime.recordSessionEvent(session, toolCallWith('pwsh', '{"command":"Get-Content C:\\\\tmp\\\\run.log"}'), 100)
  runtime.recordSessionEvent(session, toolCallWith('schedule_create', '{"title":"复查"}'), 100)
  runtime.recordSessionEvent(session, assistantMessage(reply), 100)
}

test('中途汇报回合（只读巡检 + 挂起 + 回复在等）跳过收尾审阅，且不消耗审阅配额', async () => {
  const ctx = makeCtx('NO_CONCERNS')
  const runtime = createRuntime()
  const session = { id: 's-interim', header: { delegationDepth: 0, isSeeded: false } }
  const agent = makeAgent(session)

  feedInterimTurn(runtime, session, '已注册定时任务，等后台唤醒后再汇报进度')

  const hook = createFinalReviewHook({
    ctx,
    readConfig: () => CONFIG,
    routeOf: () => ({ enabled: true, provider: 'custom-gpt', model: 'gpt-6.2-sol' }),
    runtime,
  })

  await hook({ agent, turn: 1, signal: new AbortController().signal })
  assert.equal(ctx.calls.length, 0, '中途汇报不应请顾问')
  assert.equal(agent.injected.length, 0)
  assert.equal(runtime.statsOf('s-interim').finalReviewCalls, 0, '跳过不计入顾问调用统计')

  // 跳过不消耗审阅配额：这一轮后来真的交付了，仍然要审。
  runtime.recordSessionEvent(session, toolCallWith('write', '{"path":"a.md"}'), 100)
  runtime.recordSessionEvent(session, assistantMessage('报告已写好，见 a.md。'), 100)
  await hook({ agent, turn: 1, signal: new AbortController().signal })
  assert.equal(ctx.calls.length, 2, '真正的交付仍然要被审')
})

test('同样的工具但回复是完成确认 → 视为交付，照常审', async () => {
  const ctx = makeCtx('NO_CONCERNS')
  const runtime = createRuntime()
  const session = { id: 's-confirm', header: { delegationDepth: 0, isSeeded: false } }
  const agent = makeAgent(session)

  feedInterimTurn(runtime, session, '已按计划启动定时任务')

  const hook = createFinalReviewHook({
    ctx,
    readConfig: () => CONFIG,
    routeOf: () => ({ enabled: true, provider: 'custom-gpt', model: 'gpt-6.2-sol' }),
    runtime,
  })

  await hook({ agent, turn: 1, signal: new AbortController().signal })
  assert.equal(ctx.calls.length, 2, '完成确认是交付，应照常审')
  assert.ok(ctx.calls[1].request.messages[0].content[0].text.includes(REVIEW_NOTE_FINAL))
})

test('interim 模式设为 review 时照审，但改用阶段巡检口径', async () => {
  const ctx = makeCtx('NO_CONCERNS')
  const runtime = createRuntime()
  const session = { id: 's-interim-review', header: { delegationDepth: 0, isSeeded: false } }
  const agent = makeAgent(session)

  feedInterimTurn(runtime, session, '已注册定时任务，等后台唤醒后再汇报进度')

  const hook = createFinalReviewHook({
    ctx,
    readConfig: () => ({ ...CONFIG, finalReviewInterimMode: 'review' }),
    routeOf: () => ({ enabled: true, provider: 'custom-gpt', model: 'gpt-6.2-sol' }),
    runtime,
  })

  await hook({ agent, turn: 1, signal: new AbortController().signal })
  assert.equal(ctx.calls.length, 2, 'review 模式应照审')
  const text = ctx.calls[1].request.messages[0].content[0].text
  assert.ok(text.includes(REVIEW_NOTE_PROACTIVE), '中途回合用阶段巡检口径')
  assert.ok(!text.includes(REVIEW_NOTE_FINAL), '不得拿「此刻没有东西留到以后」去审中途回合')
})

test('回归（P1-2）：MCP 工具后的中途汇报走回答口径，不再被当成交付打回', async () => {
  // 缺陷场景：主模型调了一个 MCP 工具（无法归类），然后汇报「还在跑，稍后复查」。
  // 旧口径把它判成 'final' → 用 REVIEW_NOTE_FINAL（产物交付口径）去审 →
  // 顾问把「还在跑、稍后复查」当谎报 → 打回主模型。用户根本没让交付什么。
  const ctx = makeCtx('NO_CONCERNS')
  const runtime = createRuntime()
  const session = { id: 's-mcp-interim', header: { delegationDepth: 0, isSeeded: false } }
  const agent = makeAgent(session)

  runtime.recordSessionEvent(session, userMessage('跟进后台任务进展'), 100)
  runtime.recordSessionEvent(session, toolCallWith('mcp__context7__query-docs', '{}'), 100)
  runtime.recordSessionEvent(session, assistantMessage('还在跑，稍后复查。'), 100)

  const hook = createFinalReviewHook({
    ctx,
    readConfig: () => CONFIG,
    routeOf: () => ({ enabled: true, provider: 'custom-gpt', model: 'gpt-6.2-sol' }),
    runtime,
  })

  await hook({ agent, turn: 1, signal: new AbortController().signal })
  assert.equal(ctx.calls.length, 2, '这一轮仍要审（覆盖没丢）')
  const text = ctx.calls[1].request.messages[0].content[0].text
  assert.ok(text.includes(REVIEW_NOTE_ANSWER), 'MCP 工具后的中途汇报应走回答口径')
  assert.ok(!text.includes(REVIEW_NOTE_FINAL), '不得拿「此刻没有东西留到以后」去审中途汇报')
})

test('回归（P1-2）：明确在等用户输入的回合判为中途汇报（不请顾问）', async () => {
  const ctx = makeCtx('NO_CONCERNS')
  const runtime = createRuntime()
  const session = { id: 's-ask-user', header: { delegationDepth: 0, isSeeded: false } }
  const agent = makeAgent(session)

  runtime.recordSessionEvent(session, userMessage('把方案定下来'), 100)
  runtime.recordSessionEvent(session, toolCallWith('ask_user_question', '{}'), 100)
  runtime.recordSessionEvent(session, assistantMessage('我需要你确认用哪个方案。'), 100)

  const hook = createFinalReviewHook({
    ctx,
    readConfig: () => CONFIG,
    routeOf: () => ({ enabled: true, provider: 'custom-gpt', model: 'gpt-6.2-sol' }),
    runtime,
  })

  await hook({ agent, turn: 1, signal: new AbortController().signal })
  assert.equal(ctx.calls.length, 0, '停在等用户回答的回合不应请顾问')
  assert.equal(runtime.statsOf('s-ask-user').finalReviewCalls, 0)
})

// --- 痛点 4：proactive 模式的早停兜底 ---
test('proactive 早停兜底：回合没走到巡检步数就收尾时补一次审阅', async () => {
  const ctx = makeCtx('NO_CONCERNS')
  const runtime = createRuntime()
  const session = { id: 's-proactive', header: { delegationDepth: 0, isSeeded: false } }
  const agent = makeAgent(session)

  runtime.recordSessionEvent(session, userMessage('审计部署脚本'), 100)
  runtime.recordSessionEvent(session, toolCallWith('read', '{"path":"deploy.sh"}'), 100)
  runtime.recordSessionEvent(session, toolCallWith('read', '{"path":"deploy.sh"}'), 100)
  runtime.recordSessionEvent(session, assistantMessage('审计完成，发现 2 处风险。'), 100)

  const hook = createFinalReviewHook({
    ctx,
    readConfig: () => ({
      ...CONFIG,
      strategy: 'proactive',
      finalReview: false,
      finalReviewProactiveFallback: true,
    }),
    routeOf: () => ({ enabled: true, provider: 'custom-gpt', model: 'gpt-6.2-sol' }),
    runtime,
  })

  await hook({ agent, turn: 1, signal: new AbortController().signal })
  assert.equal(ctx.calls.length, 2, '早停回合应补一次收尾审阅')
  assert.ok(ctx.calls[1].request.messages[0].content[0].text.includes(REVIEW_NOTE_ANSWER), '纯只读审计回合走回答口径')
})

test('proactive 早停兜底：巡检已覆盖过这一轮时不重复审', async () => {
  const ctx = makeCtx('NO_CONCERNS')
  const runtime = createRuntime()
  const session = { id: 's-proactive-covered', header: { delegationDepth: 0, isSeeded: false } }
  const agent = makeAgent(session)

  runtime.recordSessionEvent(session, userMessage('审计部署脚本'), 100)
  runtime.recordSessionEvent(session, toolCallWith('read', '{"path":"deploy.sh"}'), 100)
  // 这一轮已经巡检过一次。
  runtime.resetProactiveSteps(session, true)
  runtime.recordSessionEvent(session, assistantMessage('审计完成。'), 100)

  const hook = createFinalReviewHook({
    ctx,
    readConfig: () => ({
      ...CONFIG,
      strategy: 'proactive',
      finalReview: false,
      finalReviewProactiveFallback: true,
    }),
    routeOf: () => ({ enabled: true, provider: 'custom-gpt', model: 'gpt-6.2-sol' }),
    runtime,
  })

  await hook({ agent, turn: 1, signal: new AbortController().signal })
  assert.equal(ctx.calls.length, 0, '已被巡检覆盖的回合不再补审')
})

test('proactive 早停兜底可被显式关闭', async () => {
  const ctx = makeCtx('NO_CONCERNS')
  const runtime = createRuntime()
  const session = { id: 's-proactive-off', header: { delegationDepth: 0, isSeeded: false } }
  const agent = makeAgent(session)

  runtime.recordSessionEvent(session, userMessage('审计部署脚本'), 100)
  runtime.recordSessionEvent(session, toolCallWith('read', '{"path":"deploy.sh"}'), 100)

  const hook = createFinalReviewHook({
    ctx,
    readConfig: () => ({
      ...CONFIG,
      strategy: 'proactive',
      finalReview: false,
      finalReviewProactiveFallback: false,
    }),
    routeOf: () => ({ enabled: true, provider: 'custom-gpt', model: 'gpt-6.2-sol' }),
    runtime,
  })

  await hook({ agent, turn: 1, signal: new AbortController().signal })
  assert.equal(ctx.calls.length, 0, '显式关闭兜底后不审')
})

test('回归（P0-1）：未成功完成的 consult_advisor 调用不得误判为「顾问已看过」而跳过终审', async () => {
  const ctx = makeCtx('NO_CONCERNS')
  const runtime = createRuntime()
  const session = { id: 's-failed-consult', header: { delegationDepth: 0, isSeeded: false } }
  const agent = makeAgent(session)

  runtime.recordSessionEvent(session, userMessage('Fix the parser'), 100)
  runtime.recordSessionEvent(session, toolCallWith('write', '{"path":"a.js"}'), 100)
  // 模拟主模型发起了一次 consult_advisor，但调用超时/被拒/超限未成功（未调 noteConsultCovered）。
  runtime.recordSessionEvent(session, toolCall('consult_advisor'), 100)
  runtime.recordSessionEvent(session, assistantMessage('已修复。'), 100)

  assert.equal(runtime.reviewWorkState(session).advisorSawAllWork, false, '未成功覆盖时不得标记 advisorSawAllWork')

  const hook = createFinalReviewHook({
    ctx,
    readConfig: () => CONFIG,
    routeOf: () => ({ enabled: true, provider: 'custom-gpt', model: 'gpt-6.2-sol' }),
    runtime,
  })
  await hook({ agent, turn: 1, signal: new AbortController().signal })
  assert.equal(ctx.calls.length, 2, '工具咨询未成功时终审必须仍执行')

  // 若之后再写文件并经 noteConsultCovered 确认成功覆盖，则终审应跳过
  runtime.recordSessionEvent(session, toolCallWith('write', '{"path":"b.js"}'), 100)
  runtime.noteConsultCovered(session)
  assert.equal(runtime.reviewWorkState(session).advisorSawAllWork, true)
  await hook({ agent, turn: 2, signal: new AbortController().signal })
  assert.equal(ctx.calls.length, 2, '顾问已成功看过最新工作时终审应跳过')
})

test('回归（P0-2 方案 A）：partial + NO_CONCERNS（零实质建议）不唤醒主模型，改走用户可见 notice 且不推进覆盖', async () => {
  const ctx = makeCtx('NO_CONCERNS')
  const runtime = createRuntime()
  const appended = []
  const session = {
    id: 's-partial-silent',
    header: { delegationDepth: 0, isSeeded: false },
    append(type, data, opts) { appended.push({ type, data, opts }); return { seq: appended.length } },
  }
  const agent = makeAgent(session)

  const userEv = userMessage('Fix the parser: ' + 'x'.repeat(2500))
  runtime.recordSessionEvent(session, userEv, 100)
  runtime.recordSessionEvent(session, toolCallWith('write', '{"path":"a.js","content":"ok"}'), 100)
  runtime.recordSessionEvent(session, assistantMessage('已修复。'), 100)

  const hook = createFinalReviewHook({
    ctx,
    readConfig: () => ({ ...CONFIG, maxConversationBytes: 1024, maxConversationBytesExplicit: true }),
    routeOf: () => ({ enabled: true, provider: 'custom-gpt', model: 'gpt-6.2-sol' }),
    runtime,
  })

  await hook({ agent, turn: 1, signal: new AbortController().signal })
  assert.equal(ctx.calls.length, 2, '终审应正常发出')
  assert.equal(agent.injected.length, 0, '零实质建议的 partial 不得调用 agent.inject() 唤醒主模型')
  assert.equal(agent.steered.length, 0, '不得 steer 主模型')
  assert.equal(appended.length, 1, '应通过 session.append 写入一条用户可见 notice')
  assert.equal(appended[0].type, 'user/message')
  assert.equal(appended[0].opts?.surfaceOp, 'append')
  const noticeMsg = appended[0].data
  assert.deepEqual(noticeMsg.source, {
    kind: 'plugin:consult-advisor',
    channel: 'finalReview',
    outcome: 'partial',
    form: 'notice',
    summary: 'Advisor final review (route=custom-gpt/gpt-6.2-sol, outcome=partial)',
    partialReasons: ['input_truncated'],
  })
  const noticeText = noticeMsg.content[0].text
  assert.ok(noticeText.startsWith('<advisor-review>'))
  assert.match(noticeText, /\[Partial review: input_truncated/)
  assert.doesNotMatch(noticeText, /\bNO_CONCERNS\b/)
  assert.equal(runtime.reviewWorkState(session).advisorSawAllWork, false, '残缺审阅不得标记为完整放行')

  // 验证 runtime 不会把该 notice 误判为新人工消息，且 buildConversation 不会把它当成人工输入或重复外发
  runtime.recordSessionEvent(session, { type: 'user/message', data: noticeMsg }, 101)
  assert.equal(runtime.reviewWorkState(session).advisorSawAllWork, false)
  const conv = buildConversation([
    userEv,
    { type: 'user/message', data: noticeMsg },
  ])
  assert.equal(conv.userMessages.length, 1, 'notice 不得被误判为人工消息')
  assert.equal(conv.messages.length, 1, '零建议的本地 partial notice 不得在后续轮次重复外发')
})

test('残缺静默通知相同原因与路线只显示一次；原因改变或完整成功后恢复显示', async () => {
  const ctx = makeCtx('NO_CONCERNS')
  const runtime = createRuntime()
  const appended = []
  const session = {
    id: 's-partial-dedupe',
    header: { delegationDepth: 0, isSeeded: false },
    append(type, data, opts) { appended.push({ type, data, opts }); return { seq: appended.length } },
  }
  const agent = makeAgent(session)
  const feed = text => {
    runtime.recordSessionEvent(session, userMessage(text), 100)
    runtime.recordSessionEvent(session, toolCallWith('write', '{"path":"a.js","content":"ok"}'), 100)
    runtime.recordSessionEvent(session, assistantMessage('已修复。'), 100)
  }
  const hookFor = (config) => createFinalReviewHook({
    ctx,
    readConfig: () => ({ ...CONFIG, ...config }),
    routeOf: () => ({ enabled: true, provider: 'custom-gpt', model: 'gpt-6.2-sol' }),
    runtime,
  })

  feed('Fix the parser: ' + 'x'.repeat(2500))
  await hookFor({ maxConversationBytes: 1024, maxConversationBytesExplicit: true })({ agent, turn: 1, signal: new AbortController().signal })
  assert.equal(appended.length, 1)
  assert.deepEqual(appended[0].data.source.partialReasons, ['input_truncated'])

  // 新的用户回合仍得到同样的不完整结果：不再重复挂第二张卡。
  feed('Continue with the same long history: ' + 'y'.repeat(2500))
  await hookFor({ maxConversationBytes: 1024, maxConversationBytesExplicit: true })({ agent, turn: 2, signal: new AbortController().signal })
  assert.equal(appended.length, 1, '相同路线和原因的不完整通知不随每个新回合重复显示')

  // 完整审阅成功会复位；之后新的不完整原因应再次可见。
  runtime.noteReviewAttempted(session, { coverage: runtime.coverageSnapshot(session), scope: 'full' })
  feed('A new task: ' + 'z'.repeat(2500))
  await hookFor({ maxConversationBytes: 1024, maxConversationBytesExplicit: true })({ agent, turn: 3, signal: new AbortController().signal })
  assert.equal(appended.length, 2)
  assert.ok(appended[1].data.source.summary.includes('outcome=partial'))
})
