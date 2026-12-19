import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { requestAdvisor } from '../src/advisor-client.js'
import { buildConversation, OMITTED_MARKER } from '../src/conversation.js'
import { sanitizeLogEntry } from '../src/decision-log.js'
import { createInsights } from '../src/insights.js'
import { prepareAdvisorOutbound } from '../src/outbound.js'
import { buildAdvisorPolicy, consultationKindNote } from '../src/policy.js'
import { createTranscriptSeal, sealBytes, sealText } from '../src/transcript-seal.js'

function toolResult(seq, callId, text, extra = {}, eventFields = {}) {
  return {
    seq,
    type: 'tool/result',
    data: { message: { role: 'tool', source: { kind: 'tool', callId }, content: [{ type: 'text', text }], ...extra } },
    ...eventFields,
  }
}

function toolCall(seq, callId, name) {
  return { seq, type: 'tool/call', data: { callId, name, arguments: '{}' } }
}

function userMessage(seq, text) {
  return { seq, type: 'user/message', data: { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text }] } }
}

function assistantMessage(seq, text) {
  return { seq, type: 'assistant/message', data: { message: { content: [{ type: 'text', text }] } } }
}

function priorAdvice(seq, text) {
  return {
    seq,
    type: 'user/message',
    data: { role: 'user', source: { kind: 'plugin:consult-advisor' }, content: [{ type: 'text', text }] },
  }
}

function runtimeNotice(seq, text) {
  return {
    seq,
    type: 'user/message',
    data: { role: 'user', source: { kind: 'tool-jobs' }, content: [{ type: 'text', text }] },
  }
}

/** 两条用户消息夹着两条各 10 KB 的只读工具结果，再加一条助手回复。 */
function baseEvents() {
  return [
    { seq: 1, type: 'turn/start', data: { turn: 1 } },
    userMessage(2, '原始任务：让顾问请求命中提示缓存'),
    toolCall(3, 'c1', 'read'),
    toolResult(4, 'c1', `A${'a'.repeat(10_000)}`),
    userMessage(5, '补充约束：不要改接口'),
    toolCall(6, 'c2', 'read'),
    toolResult(7, 'c2', `B${'b'.repeat(10_000)}`),
    assistantMessage(8, '第一步完成'),
  ]
}

function outboundOptions(seal, overrides = {}) {
  return {
    contextMode: 'full',
    secretPolicy: 'mask',
    redactBeforeSend: true,
    maxConversationBytes: 24_000,
    maxOutputTokens: 2048,
    phase: 'final',
    advisorMode: 'review',
    sessionId: 's-seal',
    transcriptSeal: seal,
    ...overrides,
  }
}

test('冻结前缀：第二次调用的转录是第一次的延长，逐次变化的说明都在转录之后', () => {
  const seal = createTranscriptSeal('s-seal')
  const first = prepareAdvisorOutbound(buildConversation(baseEvents()).messages, outboundOptions(seal))
  assert.equal(first.blocked, false)
  assert.ok(first.payloadText.startsWith('### User\n原始任务'), '转录必须在最前面')
  assert.ok(first.payloadText.indexOf('[Review phase: final]') > first.payloadText.indexOf('### Assistant'))
  const frozen = sealText(seal)
  assert.ok(frozen.length > 0)

  const second = prepareAdvisorOutbound(
    buildConversation([...baseEvents(), assistantMessage(9, '第二步完成')]).messages,
    outboundOptions(seal),
  )
  assert.ok(second.payloadText.startsWith(frozen), '第二次的转录必须以第一次的转录开头')
  assert.ok(second.payloadText.slice(frozen.length).startsWith('### Assistant\n第二步完成'))
  assert.equal(second.coverage.requiredCovered, second.coverage.requiredTotal)
})

test('阶段与 focus 变化只改尾部：工具通道的系统提示逐字不变，种类说明在转录之后', () => {
  const seal = createTranscriptSeal('s-seal')
  const messages = buildConversation(baseEvents()).messages
  const review = prepareAdvisorOutbound(messages, outboundOptions(seal))
  const frozen = sealText(seal)
  const breakthrough = prepareAdvisorOutbound(messages, outboundOptions(seal, {
    phase: 'solve',
    advisorMode: 'breakthrough',
    focusText: '这个方案还有别的走法吗',
  }))
  assert.ok(breakthrough.payloadText.startsWith(frozen))
  assert.equal(buildAdvisorPolicy('general', 'review'), buildAdvisorPolicy('general', 'breakthrough'))
  assert.ok(review.payloadText.includes(consultationKindNote('review')))
  assert.ok(breakthrough.payloadText.includes(consultationKindNote('breakthrough')))
  assert.ok(breakthrough.payloadText.includes('这个方案还有别的走法吗'))
  assert.equal(consultationKindNote('silent-review'), '')
  assert.equal(consultationKindNote('audit'), '')
})

test('预算吃紧时按块淘汰最旧的冻结内容：用户消息钉在原位，首条用户消息永远保留', () => {
  const seal = createTranscriptSeal('s-seal')
  prepareAdvisorOutbound(buildConversation(baseEvents()).messages, outboundOptions(seal))
  const before = sealBytes(seal)
  assert.ok(before > 20_000)

  // 新增的只是可选历史与运行时通知：没有新的必要证据放不下。
  const second = prepareAdvisorOutbound(
    buildConversation([
      ...baseEvents(),
      priorAdvice(9, `[advisor — p/m · 5s]\n${'x'.repeat(6_000)}`),
      runtimeNotice(10, '后台作业完成'),
    ]).messages,
    outboundOptions(seal),
  )
  assert.ok(seal.evicted > 0, '放不下时必须淘汰最旧的冻结内容')
  assert.ok(sealBytes(seal) < before)
  assert.equal(seal.parts[0].pinned, true)
  assert.ok(seal.parts[0].text.includes('原始任务'))
  assert.ok(seal.parts.some(part => part.pinned && part.text.includes('补充约束')), '用户消息不因背景压力被淘汰')
  assert.ok(seal.parts.some(part => part.kind === 'marker' && part.text.includes(OMITTED_MARKER)))
  assert.ok(second.payloadText.includes('后台作业完成'))

  // 淘汰之后前缀重新稳定：下一次调用只追加。
  const frozen = sealText(seal)
  const third = prepareAdvisorOutbound(
    buildConversation([
      ...baseEvents(),
      priorAdvice(9, `[advisor — p/m · 5s]\n${'x'.repeat(6_000)}`),
      runtimeNotice(10, '后台作业完成'),
      assistantMessage(11, '第三步完成'),
    ]).messages,
    outboundOptions(seal),
  )
  assert.ok(third.payloadText.startsWith(frozen))
  assert.ok(third.payloadText.slice(frozen.length).startsWith('### Assistant\n第三步完成'))
})

test('新的必要证据放不下时，最旧的用户消息也让位，首条用户消息仍然保留', () => {
  const seal = createTranscriptSeal('s-seal')
  prepareAdvisorOutbound(buildConversation(baseEvents()).messages, outboundOptions(seal))
  const second = prepareAdvisorOutbound(
    buildConversation([
      ...baseEvents(),
      toolCall(9, 'c3', 'pwsh'),
      toolResult(10, 'c3', `C${'c'.repeat(25_000)}`, { isError: true }),
    ]).messages,
    outboundOptions(seal),
  )
  assert.equal(second.blocked, false)
  assert.equal(seal.parts[0].pinned, true)
  assert.ok(seal.parts[0].text.includes('原始任务'))
  assert.ok(!seal.parts.some(part => part.pinned && part.text.includes('补充约束')))
  assert.ok(second.payloadText.includes('c'.repeat(100)))
  assert.equal(second.payloadTruncated, true, '必要证据被淘汰过，结果必须标成部分审阅')
})

test('冻结点之后宿主改写了旧工具结果才重置；更早发生的改写不算', () => {
  const original = [
    { seq: 1, type: 'turn/start', data: { turn: 1 } },
    userMessage(2, '原始任务'),
    toolCall(3, 'c1', 'read'),
    toolResult(4, 'c1', '原始输出'),
    assistantMessage(5, '完成'),
  ]
  const replacer = toolResult(6, 'c1', '[tool result pruned]', {}, { sourceEventSeqs: [4], surfaceOp: { op: 'replace' } })

  const late = createTranscriptSeal('s-seal')
  prepareAdvisorOutbound(buildConversation(original).messages, outboundOptions(late))
  const frozen = sealText(late)
  const rewritten = buildConversation([...original, replacer, assistantMessage(7, '继续')])
  const afterRewrite = prepareAdvisorOutbound(rewritten.messages, outboundOptions(late, {
    replacements: rewritten.replacements,
    offloads: rewritten.offloads,
  }))
  assert.ok(!afterRewrite.payloadText.startsWith(frozen), '冻结点之后被改写，必须整体重排')
  assert.ok(afterRewrite.payloadText.includes('[tool result pruned]'))
  assert.ok(!afterRewrite.payloadText.includes('原始输出'))

  const early = createTranscriptSeal('s-seal')
  const withRewrite = [...original, replacer]
  const rewrittenEarly = buildConversation(withRewrite)
  prepareAdvisorOutbound(rewrittenEarly.messages, outboundOptions(early, {
    replacements: rewrittenEarly.replacements,
    offloads: rewrittenEarly.offloads,
  }))
  const frozenEarly = sealText(early)
  const rewrittenLater = buildConversation([...withRewrite, assistantMessage(7, '继续')])
  const later = prepareAdvisorOutbound(rewrittenLater.messages, outboundOptions(early, {
    replacements: rewrittenLater.replacements,
    offloads: rewrittenLater.offloads,
  }))
  assert.ok(later.payloadText.startsWith(frozenEarly), '冻结时改写已经生效，不该重置')
})

test('探测式重算不动调用方的冻结状态；没有源事件序号的消息照旧整体重排', () => {
  const seal = createTranscriptSeal('s-seal')
  const messages = buildConversation(baseEvents()).messages
  prepareAdvisorOutbound(messages, outboundOptions(seal))
  const bytes = sealBytes(seal)
  const parts = seal.parts.length
  const probed = prepareAdvisorOutbound(messages, outboundOptions(seal, { probeSeal: true, maxConversationBytes: 4_000 }))
  assert.equal(sealBytes(seal), bytes)
  assert.equal(seal.parts.length, parts)
  assert.ok(Buffer.byteLength(probed.payloadText) < bytes, '探测重算按更小的预算裁剪')

  const withoutSeq = prepareAdvisorOutbound(
    [{ role: 'user', human: true, content: '没有序号的消息' }],
    outboundOptions(createTranscriptSeal('s-seal')),
  )
  assert.equal(withoutSeq.sealCommit, undefined)
  assert.equal(withoutSeq.frozen, undefined)
  assert.ok(withoutSeq.payloadText.startsWith('### User\n没有序号的消息'))
})

test('重建结果带源事件序号，并记录宿主对旧内容的改写', () => {
  const conversation = buildConversation(baseEvents())
  assert.deepEqual(conversation.messages.map(message => message.sourceSeq), [2, 4, 5, 7, 8])
  assert.deepEqual(conversation.replacements, [])
  assert.deepEqual(conversation.offloads, [])

  const rewritten = buildConversation([
    ...baseEvents(),
    toolResult(9, 'c1', '[tool result pruned]', {}, { sourceEventSeqs: [4], surfaceOp: { op: 'replace' } }),
    { seq: 10, type: 'image/offload', data: { targets: [{ seq: 2, imageIndexes: [0] }] } },
  ])
  assert.deepEqual(rewritten.replacements, [{ originalSeq: 4, replacerSeq: 9 }])
  assert.deepEqual(rewritten.offloads, [{ targetSeq: 2, offloadSeq: 10 }])
})

test('决策日志单列缓存两桶：命中、写入、未缓存输入与输出', () => {
  const dir = mkdtempSync(join(tmpdir(), 'advisor-seal-log-'))
  const file = join(dir, 'decisions.jsonl')
  const insights = createInsights({ readConfig: () => ({ decisionLogEnabled: true, decisionLogPath: file }) })
  insights.record({
    sessionId: 's-seal',
    channel: 'tool',
    status: 'ok',
    dispatched: true,
    route: 'p/m',
    tokens: 100,
    inputTokens: 60,
    cacheReadTokens: 30,
    cacheWriteTokens: 5,
    outputTokens: 5,
    advice: '正文不进盘',
  })
  const [written] = readFileSync(file, 'utf8').trim().split('\n').map(line => JSON.parse(line))
  assert.equal(written.tokens, 100)
  assert.equal(written.inputTokens, 60)
  assert.equal(written.cacheReadTokens, 30)
  assert.equal(written.cacheWriteTokens, 5)
  assert.equal(written.outputTokens, 5)
  assert.equal(written.advice, undefined)
  rmSync(dir, { recursive: true, force: true })

  const record = sanitizeLogEntry({
    kind: 'decision',
    ts: 1,
    status: 'ok',
    tokens: 100,
    inputTokens: 60,
    cacheReadTokens: 30,
    cacheWriteTokens: 5,
    outputTokens: 5,
    advice: '正文不进盘',
  }, 1)
  assert.equal(record.tokens, 100)
  assert.equal(record.inputTokens, 60)
  assert.equal(record.cacheReadTokens, 30)
  assert.equal(record.cacheWriteTokens, 5)
  assert.equal(record.outputTokens, 5)
  assert.equal(record.advice, undefined)
})

test('顾问请求带自己的会话键，与主模型的请求分开', async () => {
  const captured = []
  const ctx = {
    get: () => undefined,
    logger: { info() {}, warn() {}, error() {} },
    llm: {
      async prepareCall(config) {
        return {
          config: { ...config },
          async *stream(request) {
            captured.push(request)
            yield { type: 'text-delta', index: 0, text: 'NO_CONCERNS' }
            yield { type: 'finish', reason: { kind: 'stop' } }
          },
        }
      },
    },
  }
  const base = {
    provider: 'p',
    model: 'm',
    maxTokens: 1000,
    payloadText: 'hi',
    images: [],
    signal: new AbortController().signal,
  }
  const withKey = await requestAdvisor(ctx, { ...base, advisorSessionId: 's-1:advisor' })
  assert.equal(withKey.status, 'ok')
  assert.equal(captured[0].sessionId, 's-1:advisor')
  assert.equal(captured[0].purpose, 'advisor')
  await requestAdvisor(ctx, base)
  assert.equal(captured[1].sessionId, undefined)
})
