import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

import {
  FAILURE_KIND,
  FAILURE_KINDS,
  classifyFailure,
  describeFailure,
  failureCode,
  failureText,
  isFallbackEligible,
  normalizeFallbackRoute,
} from '../src/failure.js'
import { requestAdvisor } from '../src/advisor-client.js'
import { buildResult, renderResult } from '../src/result.js'
import { createRuntime } from '../src/runtime.js'
import { createInsights } from '../src/insights.js'
import { CHANNEL, RESPONSE } from '../src/adoption.js'

// --- 分类：六类可判定失败 + unknown ---

test('失败分类：429 → 限流，5xx → 服务错误，其余按显式映射', () => {
  assert.equal(classifyFailure({ status: 'unavailable', reason: 'provider_error', httpStatus: 429 }), FAILURE_KIND.RATE_LIMITED)
  assert.equal(classifyFailure({ status: 'unavailable', reason: 'provider_error', httpStatus: 503 }), FAILURE_KIND.SERVER_ERROR)
  assert.equal(classifyFailure({ status: 'unavailable', reason: 'route_unavailable' }), FAILURE_KIND.ROUTE_UNAVAILABLE)
  assert.equal(classifyFailure({ status: 'unavailable', reason: 'dispatch_failed' }), FAILURE_KIND.ROUTE_UNAVAILABLE)
  assert.equal(classifyFailure({ status: 'unavailable', reason: 'stream_failed' }), FAILURE_KIND.SERVER_ERROR)
  assert.equal(classifyFailure({ status: 'unavailable', reason: 'no_terminal_state' }), FAILURE_KIND.SERVER_ERROR)
  assert.equal(classifyFailure({ status: 'invalid_output' }), FAILURE_KIND.UNPARSABLE_OUTPUT)
  assert.equal(classifyFailure({ status: 'unavailable', reason: 'advisor_emitted_tool_call' }), FAILURE_KIND.UNPARSABLE_OUTPUT)
  assert.equal(classifyFailure({ status: 'cancelled' }), FAILURE_KIND.CANCELLED)
  assert.equal(classifyFailure({ status: 'timeout' }), FAILURE_KIND.TIMEOUT)
  assert.equal(classifyFailure({ status: 'unavailable', reason: 'route_redispatched' }), FAILURE_KIND.ROUTE_UNAVAILABLE)
  assert.equal(classifyFailure({ status: 'unavailable', reason: 'route_unobserved' }), FAILURE_KIND.ROUTE_UNAVAILABLE)
  assert.equal(classifyFailure({ status: 'unavailable', reason: 'advisor_used_native_tool' }), FAILURE_KIND.ROUTE_UNAVAILABLE)
})

test('失败分类：超时优先于取消（两者对用户意义完全不同）', () => {
  // 阶段超时：带 phaseTimeout 标记，即便状态码是 cancelled 也判成超时。
  assert.equal(classifyFailure({ status: 'cancelled', phaseTimeout: true }), FAILURE_KIND.TIMEOUT)
  assert.equal(classifyFailure({ status: 'timeout', cancelled: true }), FAILURE_KIND.TIMEOUT)
  assert.equal(classifyFailure({ status: 'cancelled', cancelled: true }), FAILURE_KIND.CANCELLED)
})

test('失败分类：认不出来的失败也落到 unknown（绝不静默）', () => {
  assert.equal(classifyFailure({ status: 'unavailable', reason: 'something_new' }), FAILURE_KIND.ROUTE_UNAVAILABLE)
  assert.equal(classifyFailure({ status: 'weird_status', reason: 'x' }), FAILURE_KIND.UNKNOWN)
  assert.equal(classifyFailure({}), FAILURE_KIND.UNKNOWN)
})

test('失败分类：HTTP 状态码优先于原因文本', () => {
  // 429 的稳定码就是限流，哪怕原因串里同时有 timeout 字样。
  assert.equal(
    classifyFailure({ status: 'unavailable', reason: 'provider_error', code: 'TIMEOUT', httpStatus: 429 }),
    FAILURE_KIND.RATE_LIMITED,
  )
})

test('失败文案：每一类都明说「本轮没有给出意见」（不误读成「顾问认为没问题」）', () => {
  for (const kind of FAILURE_KINDS) {
    const text = failureText(kind)
    assert.ok(text.length > 0, `${kind} 应有文案`)
    assert.ok(text.includes('本轮没有给出意见'), `${kind} 文案应点明本轮没有给出意见：${text}`)
    assert.equal(failureCode(kind), kind === FAILURE_KIND.UNKNOWN ? 'UNKNOWN_FAILURE' : kind.toUpperCase())
    assert.ok(describeFailure(kind).includes('（'))
  }
  // 英文文案同样点明「没有给出意见」。
  assert.ok(failureText(FAILURE_KIND.RATE_LIMITED, 'en').includes('no advice was given'))
})

test('降级资格：只有限流 / 5xx / 路由不可用可以换路由重试', () => {
  assert.equal(isFallbackEligible(FAILURE_KIND.RATE_LIMITED), true)
  assert.equal(isFallbackEligible(FAILURE_KIND.SERVER_ERROR), true)
  assert.equal(isFallbackEligible(FAILURE_KIND.ROUTE_UNAVAILABLE), true)
  assert.equal(isFallbackEligible(FAILURE_KIND.TIMEOUT), false)
  assert.equal(isFallbackEligible(FAILURE_KIND.UNPARSABLE_OUTPUT), false)
  // 截断不可降级：同一份请求换个上游，还是会撞同一个长度上限。
  assert.equal(isFallbackEligible(FAILURE_KIND.TRUNCATED_OUTPUT), false)
  assert.equal(isFallbackEligible(FAILURE_KIND.CANCELLED), false)
  assert.equal(isFallbackEligible(FAILURE_KIND.UNKNOWN), false)
})

test('截断分类：status=truncated 单列一类，且不被 marker 正则抢走', () => {
  // 撞长度上限 → 截断（不是服务错误、不是超时、不是 unknown）。
  assert.equal(classifyFailure({ status: 'truncated', reason: 'max_tokens' }), FAILURE_KIND.TRUNCATED_OUTPUT)
  assert.equal(classifyFailure({ status: 'truncated', reason: 'response_too_large' }), FAILURE_KIND.TRUNCATED_OUTPUT)
  // reason 里带 5xx 形状的字符也不能把它带偏（分类顺序在 marker 扫描之前）。
  assert.equal(classifyFailure({ status: 'truncated', reason: 'max_tokens', code: '503' }), FAILURE_KIND.TRUNCATED_OUTPUT)
  // 文案要说「本轮没有给出意见」（顾问一个字都没产出），但**不说「调用失败」**。
  const text = failureText(FAILURE_KIND.TRUNCATED_OUTPUT)
  assert.ok(text.includes('本轮没有给出意见'))
  assert.ok(!text.includes('调用失败'))
  assert.ok(text.includes('截断'))
  // 机器码可统计：截断要能与 5xx / 限流分开计数。
  assert.equal(failureCode(FAILURE_KIND.TRUNCATED_OUTPUT), 'TRUNCATED_OUTPUT')
})

test('顾问输出超长：已收集到的正文要保留（不能整段丢掉）', async () => {
  // 造一条超过 MAX_COLLECTED_CHARS（65536）的顾问回复。
  const long = 'x'.repeat(70000)
  const ctx = {
    get: () => undefined,
    logger: { info() {}, warn() {}, error() {} },
    llm: {
      async prepareCall(config) {
        return {
          config: { ...config },
          async *stream() {
            yield { type: 'text-delta', index: 0, text: long }
            yield { type: 'finish', reason: { kind: 'stop' } }
          },
        }
      },
    },
  }
  const response = await requestAdvisor(ctx, {
    provider: 'p',
    model: 'm',
    maxTokens: 1000,
    payloadText: 'hi',
    images: [],
    signal: new AbortController().signal,
  })
  // 之前这里整段丢弃 → 用户只看到「失败，本轮没有给出意见」。
  // 现在：正文保留、标为截断。
  assert.equal(response.status, 'ok')
  assert.equal(response.truncated, true)
  assert.ok(response.text.length > 0, '已收集到的正文必须保留')
})

test('降级路由归一化：只认 provider/model，写坏了就当没配', () => {
  assert.deepEqual(normalizeFallbackRoute('a/b'), { provider: 'a', model: 'b' })
  assert.deepEqual(normalizeFallbackRoute(' a / b '), { provider: 'a', model: 'b' })
  assert.equal(normalizeFallbackRoute(''), undefined)
  assert.equal(normalizeFallbackRoute('   '), undefined)
  assert.equal(normalizeFallbackRoute('noslash'), undefined)
  assert.equal(normalizeFallbackRoute('/b'), undefined)
  assert.equal(normalizeFallbackRoute('a/'), undefined)
  assert.equal(normalizeFallbackRoute(undefined), undefined)
})

// --- 顾问客户端：失败带类别 + 降级路由 ---

function ctxWithStreams(streams) {
  let index = 0
  return {
    get: () => undefined,
    llm: {
      async prepareCall(config) {
        const current = index
        return {
          config: { ...config },
          async *stream() {
            const events = streams[current] ?? streams[streams.length - 1]
            for (const event of events) yield event
          },
        }
      },
    },
    prepare: () => { index += 1 },
  }
}

const BASE_REQUEST = {
  provider: 'custom-gpt',
  model: 'gpt-6.2-sol',
  maxTokens: 256,
  payloadText: 'hello',
  signal: new AbortController().signal,
}

test('顾问客户端：失败结果带 failureKind 与用户可见文案', async () => {
  const ctx = ctxWithStreams([[{ type: 'finish', reason: { kind: 'error', failure: { status: 503, code: 'UNAVAILABLE' } } }]])
  const result = await requestAdvisor(ctx, { ...BASE_REQUEST })
  assert.equal(result.status, 'unavailable')
  assert.equal(result.failureKind, FAILURE_KIND.SERVER_ERROR)
  assert.ok(result.failureText.includes('本轮没有给出意见'))
})

test('顾问客户端：429 归类为限流', async () => {
  const ctx = ctxWithStreams([[{ type: 'finish', reason: { kind: 'error', failure: { status: 429, code: 'RATE_LIMIT' } } }]])
  const result = await requestAdvisor(ctx, { ...BASE_REQUEST })
  assert.equal(result.failureKind, FAILURE_KIND.RATE_LIMITED)
})

test('P1-10 回归：带 activity 句柄时 429 仍归类为限流、保留备用路由换路，且无 HTTP 状态时不写 undefined 键', async () => {
  const runtime = createRuntime()
  const activity = runtime.beginAdvisorActivity({ sessionId: 's-p1-10', channel: 'tool', route: 'custom-gpt/gpt-6.2-sol' })
  const ctx = ctxWithStreams([[{ type: 'finish', reason: { kind: 'error', failure: { status: 429, code: 'RATE_LIMIT' } } }]])
  const result = await requestAdvisor(ctx, { ...BASE_REQUEST, activity })
  assert.equal(result.reason, 'provider_error')
  assert.equal(result.failureKind, FAILURE_KIND.RATE_LIMITED)
  const snap = runtime.activeRequestStats('s-p1-10')[0]
  assert.equal(snap.outcome, 'failed')
  assert.equal(snap.counts.routeStart, 1)
  assert.equal(snap.counts.finish, 1)
  assert.equal(snap.streamEventCount, 1)

  const ctxNoStatus = ctxWithStreams([[{ type: 'finish', reason: { kind: 'error', failure: { code: 'AUX_DISABLED' } } }]])
  const noStatus = await requestAdvisor(ctxNoStatus, { ...BASE_REQUEST })
  assert.equal(Object.prototype.hasOwnProperty.call(noStatus, 'httpStatus'), false)
})

test('P1-9 回归：antigravity 路由的 agyOnEvent 刷新在途活动计数而不伪计流事件', async () => {
  let now = 1000
  const runtime = createRuntime({ now: () => now })
  const activity = runtime.beginAdvisorActivity({ sessionId: 's-agy', channel: 'tool', route: 'antigravity/gemini-4-neon' })
  const ctx = {
    get: () => undefined,
    llm: {
      async prepareCall(config) {
        return {
          config: { ...config },
          async *stream(input) {
            now = 2500
            input.agyOnEvent?.({ kind: 'init' })
            input.agyOnEvent?.({ kind: 'result' })
            yield { type: 'block-start', index: 0, block: { type: 'text' } }
            yield { type: 'text-delta', index: 0, text: 'ok' }
            yield { type: 'finish', reason: { kind: 'stop' } }
          },
        }
      },
    },
  }
  const result = await requestAdvisor(ctx, {
    ...BASE_REQUEST,
    provider: 'antigravity',
    model: 'gemini-4-neon',
    routeContract: 'single-dispatch',
    routeTransport: 'cli',
    activity,
  })
  assert.equal(result.status, 'ok')
  const snap = runtime.activeRequestStats('s-agy')[0]
  assert.equal(snap.counts.agy, 2)
  assert.equal(snap.counts.routeStart, 1)
  assert.equal(snap.counts.blockStart, 1)
  assert.equal(snap.streamEventCount, 3)
})

test('降级路由：限流时换备用路由重试一次并成功', async () => {
  const seen = []
  const ctx = {
    get: () => undefined,
    llm: {
      async prepareCall(config) {
        seen.push(`${config.provider}/${config.model}`)
        const ok = seen.length > 1
        return {
          config: { ...config },
          async *stream() {
            if (!ok) {
              yield { type: 'finish', reason: { kind: 'error', failure: { status: 429, code: 'RATE_LIMIT' } } }
              return
            }
            yield { type: 'text-delta', index: 0, text: 'advice from fallback' }
            yield { type: 'finish', reason: { kind: 'stop' } }
          },
        }
      },
    },
  }
  const result = await requestAdvisor(ctx, {
    ...BASE_REQUEST,
    fallbackRoute: 'other-provider/other-model',
  })
  assert.equal(result.status, 'ok')
  assert.equal(result.text, 'advice from fallback')
  assert.deepEqual(seen, ['custom-gpt/gpt-6.2-sol', 'other-provider/other-model'])
  assert.deepEqual(result.fallbackUsed, { provider: 'other-provider', model: 'other-model' })
})

test('降级路由：超时与被取消不换路（不把用户等待时间翻倍）', async () => {
  const seen = []
  const ctx = {
    get: () => undefined,
    llm: {
      async prepareCall(config) {
        seen.push(`${config.provider}/${config.model}`)
        return {
          config: { ...config },
          async *stream() {
            yield { type: 'finish', reason: { kind: 'aborted' } }
          },
        }
      },
    },
  }
  const aborted = new AbortController()
  aborted.abort()
  const result = await requestAdvisor(ctx, {
    ...BASE_REQUEST,
    signal: aborted,
    fallbackRoute: 'other-provider/other-model',
  })
  assert.notEqual(result.status, 'ok')
  assert.equal(seen.length, 1, '被取消时不应换路由重试')
})

test('降级路由：没配置就不换路（绝不临时挑一条路由兜底）', async () => {
  const seen = []
  const ctx = {
    get: () => undefined,
    llm: {
      async prepareCall(config) {
        seen.push(`${config.provider}/${config.model}`)
        return {
          config: { ...config },
          async *stream() {
            yield { type: 'finish', reason: { kind: 'error', failure: { status: 503 } } }
          },
        }
      },
    },
  }
  const result = await requestAdvisor(ctx, { ...BASE_REQUEST })
  assert.equal(result.status, 'unavailable')
  assert.equal(seen.length, 1)
  assert.equal(result.fallbackUsed, undefined)
})

test('降级路由：备用路由也失败时，报的仍是主路由的失败类别', async () => {
  let index = 0
  const ctx = {
    get: () => undefined,
    llm: {
      async prepareCall(config) {
        const current = index
        index += 1
        return {
          config: { ...config },
          async *stream() {
            yield {
              type: 'finish',
              reason: { kind: 'error', failure: { status: current === 0 ? 429 : 500 } },
            }
          },
        }
      },
    },
  }
  const result = await requestAdvisor(ctx, {
    ...BASE_REQUEST,
    fallbackRoute: 'other-provider/other-model',
  })
  assert.equal(result.status, 'unavailable')
  assert.equal(result.failureKind, FAILURE_KIND.RATE_LIMITED, '主路由的类别（限流）应保留')
  assert.equal(result.fallbackTried.provider, 'other-provider')
})

// --- 工具结果：失败可见 ---

test('工具结果：失败结果带 failureKind 与 failureText（用户看得见）', () => {
  const result = buildResult('unavailable', {
    reason: 'provider_error',
    code: 'UNAVAILABLE',
    failureKind: FAILURE_KIND.SERVER_ERROR,
    route: 'custom-gpt/gpt-6.2-sol',
    durationMs: 120,
  })
  assert.equal(result.status, 'unavailable')
  assert.equal(result.failureKind, FAILURE_KIND.SERVER_ERROR)
  assert.ok(result.failureText.includes('本轮没有给出意见'))
})

test('工具结果渲染：失败时给的是人话 + 机器码，不是裸 JSON', () => {
  const rendered = renderResult({}, {
    status: 'unavailable',
    reason: 'provider_error',
    code: 'UNAVAILABLE',
    failureKind: FAILURE_KIND.SERVER_ERROR,
    failureText: failureText(FAILURE_KIND.SERVER_ERROR),
    route: 'custom-gpt/gpt-6.2-sol',
    durationMs: 120,
  })
  const text = rendered[0].text
  assert.ok(text.includes('本轮没有给出意见'))
  assert.ok(text.includes('kind=server_error'))
  assert.ok(!text.startsWith('{'), '失败不应渲染成裸 JSON')
})

test('工具结果渲染：成功时仍然直接给出顾问建议正文', () => {
  const rendered = renderResult({}, {
    status: 'ok',
    verdict: 'issues_found',
    advice: '1. Check the cache.',
    route: 'p/m',
    durationMs: 2000,
  })
  assert.ok(rendered[0].text.startsWith('[advisor — p/m · 2s]'))
  assert.ok(rendered[0].text.includes('1. Check the cache.'))
})

// --- 决策日志：降级路由切换要留痕 ---

/**
 * 建一个临时目录。
 * @returns {string} 目录路径。
 */
function tempDir() {
  return mkdtempSync(join(tmpdir(), 'advisor-failure-'))
}

/**
 * 建一个把决策日志写到临时文件的观测层。
 * @returns {{insights: object, file: string, dir: string, read: () => object[]}} 观测层与读取助手。
 */
function insightsWithTempLog() {
  const dir = tempDir()
  const file = join(dir, 'decisions.jsonl')
  const insights = createInsights({
    readConfig: () => ({ decisionLogEnabled: true, decisionLogPath: file }),
    now: () => 1_700_000_000_000,
  })
  return {
    insights,
    file,
    dir,
    read: () => {
      if (!existsSync(file)) return []
      return readFileSync(file, 'utf8')
        .split(/\r?\n/)
        .filter(line => line.trim() !== '')
        .map(line => JSON.parse(line))
    },
  }
}

test('决策日志：降级路由切换写一条 fallback 记录（只有路由名与类别，无正文）', () => {
  const { insights, read, dir } = insightsWithTempLog()
  try {
    insights.recordFallback({
      sessionId: 's1',
      channel: CHANNEL.TOOL,
      from: 'custom-gpt/gpt-6.2-sol',
      to: 'other-provider/other-model',
      reason: FAILURE_KIND.RATE_LIMITED,
    })
    const records = read()
    assert.equal(records.length, 1)
    assert.equal(records[0].kind, 'fallback')
    assert.equal(records[0].from, 'custom-gpt/gpt-6.2-sol')
    assert.equal(records[0].to, 'other-provider/other-model')
    assert.equal(records[0].reason, FAILURE_KIND.RATE_LIMITED)
    assert.equal(JSON.stringify(records[0]).includes('advice'), false, '不应带建议正文')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('运行时：recordAdvisorFallback 透传到观测层', () => {
  const recorded = []
  const runtime = createRuntime({
    insights: {
      record: () => {},
      recordFallback: entry => { recorded.push(entry); return 'id' },
      noteResponse: () => {},
      observeEvent: () => {},
      settleTurn: () => {},
      budget: { snapshot: () => undefined, check: () => ({ allowed: true }) },
    },
  })
  runtime.recordAdvisorFallback({ sessionId: 's1', channel: 'tool', from: 'a/b', to: 'c/d', reason: 'rate_limited' })
  assert.equal(recorded.length, 1)
  assert.equal(recorded[0].to, 'c/d')
})

test('决策日志：失败类别进 decision 记录（固定枚举，不含上游原文）', () => {
  const { insights, read, dir } = insightsWithTempLog()
  try {
    insights.record({
      sessionId: 's1',
      channel: CHANNEL.TOOL,
      status: 'unavailable',
      failureKind: FAILURE_KIND.RATE_LIMITED,
    })
    const decision = read().find(entry => entry.kind === 'decision')
    assert.ok(decision, '应有 decision 记录')
    assert.equal(decision.failureKind, FAILURE_KIND.RATE_LIMITED)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('采纳语义：none/rewrite 不受失败分类改动影响', () => {
  assert.equal(RESPONSE.NONE, 'none')
  assert.equal(RESPONSE.REWRITE, 'rewrite')
  assert.equal(RESPONSE.WRITE, 'write')
})

test('被拒绝的图片路线在本进程内记住：后续直接发纯文本，不重复发送被拒图片', async () => {
  const calls = []
  const ctx = {
    llm: {
      async prepareCall() {
        return {
          config: {},
          stream(req) {
            calls.push(req)
            return (async function* () {
              if (req.messages[0].content.length > 1) {
                yield { type: 'finish', reason: { kind: 'error', failure: { code: 'ATTACHMENT_CORRUPT' } } }
                return
              }
              yield { type: 'text-delta', index: 0, text: 'Text-only advice.' }
              yield { type: 'finish', reason: { kind: 'stop' } }
            })()
          },
        }
      },
    },
  }
  const request = {
    ...BASE_REQUEST,
    provider: 'custom-pic',
    model: 'vision-one',
    images: [{ type: 'image', mediaType: 'image/png', data: 'AAAA' }],
  }
  const first = await requestAdvisor(ctx, request)
  assert.equal(first.status, 'ok')
  assert.equal(first.imagesOmitted, true)
  assert.equal(calls.length, 2, '第一次先带图被拒，再去图重试')
  assert.equal(calls[0].messages[0].content.length, 2)
  assert.equal(calls[1].messages[0].content.length, 1)

  const beforeSecond = calls.length
  const second = await requestAdvisor(ctx, request)
  assert.equal(second.status, 'ok')
  assert.equal(second.imagesOmitted, true)
  assert.equal(calls.length, beforeSecond + 1, '同一路线第二次直接去图，不再发一次必然失败的带图请求')
  assert.equal(calls.at(-1).messages[0].content.length, 1)
  assert.match(calls.at(-1).messages[0].content[0].text, /image\(s\) from the conversation were omitted/)

  const beforeOther = calls.length
  const other = await requestAdvisor(ctx, { ...request, model: 'vision-two' })
  assert.equal(other.status, 'ok')
  assert.equal(calls.length, beforeOther + 2, '换模型后重新尝试图片，不沿用其他模型的拒绝状态')
  assert.equal(calls[beforeOther].messages[0].content.length, 2)
})

test('安全审查回归 #13：字符串状态码 401、无数字状态码鉴权/未知错误不换备用路由，去图重试要求明确 400 或明确错误码', async () => {
  const noFallbackFailures = [
    ['string-401', { status: '401', message: 'invalid key' }],
    ['string-403', { statusCode: '403' }],
    ['msg-unauthorized', { message: 'unauthorized' }],
    ['code-forbidden', { code: 'FORBIDDEN' }],
    ['no-status-provider-error', { message: 'opaque upstream failure' }],
  ]
  for (const [label, failure] of noFallbackFailures) {
    const seen = []
    const ctx = {
      get: () => undefined,
      llm: {
        async prepareCall(config) {
          seen.push(`${config.provider}/${config.model}`)
          return {
            config: { ...config },
            async *stream() {
              yield { type: 'finish', reason: { kind: 'error', failure } }
            },
          }
        },
      },
    }
    const result = await requestAdvisor(ctx, {
      ...BASE_REQUEST,
      fallbackRoute: 'other-provider/other-model',
    })
    assert.equal(result.status, 'unavailable', `${label} 应返回 unavailable`)
    assert.equal(seen.length, 1, `${label} 不得触发备用路由整包重发，实际调用：${seen.join(',')}`)
    assert.equal(result.fallbackUsed, undefined)
  }

  // 字符串状态码 '503' 与 '429' 仍可正确识别并触发已配置备用路由
  for (const [label, failure] of [
    ['string-429', { status: '429' }],
    ['string-503', { status: '503' }],
  ]) {
    const seen = []
    const ctx = {
      get: () => undefined,
      llm: {
        async prepareCall(config) {
          seen.push(`${config.provider}/${config.model}`)
          return {
            config: { ...config },
            async *stream() {
              if (seen.length === 1) {
                yield { type: 'finish', reason: { kind: 'error', failure } }
                return
              }
              yield { type: 'text-delta', index: 0, text: 'ok' }
              yield { type: 'finish', reason: { kind: 'stop' } }
            },
          }
        },
      },
    }
    const result = await requestAdvisor(ctx, {
      ...BASE_REQUEST,
      fallbackRoute: 'other-provider/other-model',
    })
    assert.equal(result.status, 'ok', `${label} 应允许换备用路由恢复`)
    assert.equal(seen.length, 2)
  }

  // 去图重试要求明确 400 或明确不支持图片错误码；无状态码且无错误码的普通错误不得去图重试
  let ambiguousCalls = 0
  const ambiguousCtx = {
    get: () => undefined,
    llm: {
      async prepareCall(config) {
        ambiguousCalls += 1
        return {
          config: { ...config },
          async *stream() {
            yield { type: 'finish', reason: { kind: 'error', failure: { message: 'image input not supported' } } }
          },
        }
      },
    },
  }
  const ambRes = await requestAdvisor(ambiguousCtx, {
    ...BASE_REQUEST,
    images: [{ type: 'image', mediaType: 'image/png', data: 'AAAA' }],
  })
  assert.equal(ambRes.status, 'unavailable')
  assert.equal(ambiguousCalls, 1, '无明确 400 且无明确错误码时不得自动去图重试')

  // 有明确字符串 '400' 或明确错误码 UNSUPPORTED_IMAGE 时允许去图重试一次
  let explicitCalls = 0
  const explicitCtx = {
    get: () => undefined,
    llm: {
      async prepareCall(config) {
        explicitCalls += 1
        return {
          config: { ...config },
          async *stream() {
            if (explicitCalls === 1) {
              yield { type: 'finish', reason: { kind: 'error', failure: { status: '400', message: 'vision not supported' } } }
              return
            }
            yield { type: 'text-delta', index: 0, text: 'ok-text-only' }
            yield { type: 'finish', reason: { kind: 'stop' } }
          },
        }
      },
    },
  }
  const expRes = await requestAdvisor(explicitCtx, {
    ...BASE_REQUEST,
    images: [{ type: 'image', mediaType: 'image/png', data: 'AAAA' }],
  })
  assert.equal(expRes.status, 'ok')
  assert.equal(expRes.imagesOmitted, true)
  assert.equal(explicitCalls, 2)
})

test('复核回归 #1：prepareCall / prepared.stream / stream 迭代三条抛错出口均拦截无状态码 4xx 与小写错误码换路', async () => {
  const clientErrors = [
    ['msg-unauthorized', () => Object.assign(new Error('unauthorized'), {})],
    ['code-forbidden-lower', () => Object.assign(new Error('denied'), { code: 'forbidden' })],
    ['code-invalid-api-key-lower', () => Object.assign(new Error('bad key'), { code: 'invalid_api_key' })],
    ['nested-error-forbidden', () => Object.assign(new Error('req failed'), { error: { code: 'forbidden', message: 'access denied' } })],
  ]

  for (const exit of ['prepareCall', 'dispatch', 'stream']) {
    for (const [label, makeErr] of clientErrors) {
      const seen = []
      const ctx = {
        get: () => undefined,
        llm: {
          async prepareCall(config) {
            seen.push(`${config.provider}/${config.model}`)
            if (exit === 'prepareCall') throw makeErr()
            return {
              config: { ...config },
              stream() {
                if (exit === 'dispatch') throw makeErr()
                return (async function* () {
                  throw makeErr()
                })()
              },
            }
          },
        },
      }
      const res = await requestAdvisor(ctx, {
        ...BASE_REQUEST,
        fallbackRoute: 'backup/model-b',
      })
      assert.equal(seen.length, 1, `${exit}/${label} 不得触发备用路由整包重发`)
      assert.equal(res.fallbackUsed, undefined, `${exit}/${label} 不得使用备用路由`)
      assert.equal(res.failureKind, FAILURE_KIND.UNKNOWN, `${exit}/${label} 应归类为不可换路`)
    }
  }

  // 对照：真正的 503 服务错误抛错仍允许换备用路由一次
  let calls = 0
  const retryCtx = {
    get: () => undefined,
    llm: {
      async prepareCall(config) {
        calls += 1
        if (calls === 1) throw Object.assign(new Error('service unavailable'), { status: 503 })
        return {
          config: { ...config },
          async *stream() {
            yield { type: 'text-delta', index: 0, text: 'ok-from-fallback' }
            yield { type: 'finish', reason: { kind: 'stop' } }
          },
        }
      },
    },
  }
  const okRes = await requestAdvisor(retryCtx, { ...BASE_REQUEST, fallbackRoute: 'backup/model-b' })
  assert.equal(okRes.status, 'ok')
  assert.equal(calls, 2)
})
