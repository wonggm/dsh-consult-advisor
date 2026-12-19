import test from 'node:test'
import assert from 'node:assert/strict'

import { advisorRouteBlockReason, isObservableRoute, requestAdvisor } from '../src/advisor-client.js'

const GOOD = JSON.stringify({ verdict: 'on_track', findings: [] })

const BASE = {
  provider: 'antigravity',
  model: 'gemini-4-hydrogen-medium',
  maxTokens: 768,
  payloadText: 'U1: hi',
  signal: new AbortController().signal,
  routeContract: 'single-dispatch',
  routeTransport: 'cli',
}

/**
 * 构造一个把 agy 事件喂进观测钩子的假 llm 运行时。
 * @param {object[]} events 派发期间要回放的适配器事件。
 * @param {{text?: string, finish?: object, throwInStream?: boolean}} [options] 流行为。
 * @returns {{ctx: object, input: () => object|undefined, prepares: () => number}} 假运行时。
 */
function makeCtx(events = [{ kind: 'init' }], options = {}) {
  let streamInput
  let prepares = 0
  const ctx = {
    llm: {
      async prepareCall(config) {
        prepares += 1
        return {
          config: { ...config },
          async *stream(input) {
            streamInput = input
            for (const event of events) input.agyOnEvent?.(event)
            if (options.throwInStream === true) throw new Error('stream blew up')
            if (options.finish !== undefined) {
              yield { type: 'finish', reason: options.finish }
              return
            }
            yield { type: 'text-delta', index: 0, text: options.text ?? GOOD }
            yield { type: 'finish', reason: { kind: 'stop' } }
          },
        }
      },
    },
  }
  return { ctx, input: () => streamInput, prepares: () => prepares }
}

test('闸门只拦 antigravity，且只在 single-dispatch 契约下要求 cli 传输', () => {
  assert.equal(advisorRouteBlockReason('antigravity', 'single-dispatch'), 'antigravity_requires_cli_transport')
  assert.equal(advisorRouteBlockReason('antigravity', 'single-dispatch', ''), 'antigravity_requires_cli_transport')
  assert.equal(advisorRouteBlockReason('antigravity', 'single-dispatch', 'cli'), undefined)
  assert.equal(advisorRouteBlockReason('antigravity', 'allow-unverified'), undefined)
  assert.equal(advisorRouteBlockReason('custom-claude', 'single-dispatch'), undefined)
  assert.equal(isObservableRoute('antigravity'), true)
  assert.equal(isObservableRoute('Antigravity'), true)
  assert.equal(isObservableRoute('custom-claude'), false)
})

test('默认传输下零派发', async () => {
  const { ctx, prepares } = makeCtx()
  const result = await requestAdvisor(ctx, { ...BASE, routeTransport: '' })
  assert.equal(result.status, 'unavailable')
  assert.equal(result.reason, 'antigravity_requires_cli_transport')
  assert.equal(prepares(), 0)
})

test('cli 传输放行，并按调用注入 agyTransport 与观测钩子', async () => {
  const { ctx, input } = makeCtx([{ kind: 'init' }, { kind: 'result', ok: true, response: 'x' }])
  const result = await requestAdvisor(ctx, BASE)
  assert.equal(result.status, 'ok')
  assert.equal(result.text, GOOD)
  assert.equal(input().agyTransport, 'cli')
  assert.equal(typeof input().agyOnEvent, 'function')
  assert.equal(input().agySandbox, undefined)
  assert.equal(input().purpose, undefined)
  assert.deepEqual(result.observation, {
    events: 2,
    attempts: 1,
    results: 1,
    toolSteps: 0,
    garbage: 0,
    toolNames: [],
  })
})

test('routeSandbox 打开时按调用注入 agySandbox', async () => {
  const { ctx, input } = makeCtx()
  const result = await requestAdvisor(ctx, { ...BASE, routeSandbox: true })
  assert.equal(result.status, 'ok')
  assert.equal(input().agySandbox, true)
})

test('两次真实尝试判为重派发，整份顾问输出作废', async () => {
  const { ctx } = makeCtx([{ kind: 'init' }, { kind: 'result', ok: false }, { kind: 'init' }, { kind: 'result', ok: true }])
  const result = await requestAdvisor(ctx, BASE)
  assert.equal(result.status, 'unavailable')
  assert.equal(result.reason, 'route_redispatched')
  assert.equal(result.text, undefined)
  assert.equal(result.observation.attempts, 2)
})

test('顾问调用了适配器自带工具判为 invalid_output', async () => {
  const { ctx } = makeCtx([
    { kind: 'init' },
    { kind: 'step', stepKind: 'tool', tool: { name: 'read', args: { path: 'x' } } },
    { kind: 'result', ok: true },
  ])
  const result = await requestAdvisor(ctx, BASE)
  assert.equal(result.status, 'invalid_output')
  assert.equal(result.reason, 'advisor_used_native_tool')
  assert.equal(result.text, undefined)
  assert.deepEqual(result.observation.toolNames, ['read'])
})

test('流正常结束却没有任何可观测尝试判为不可观测', async () => {
  const { ctx } = makeCtx([])
  const result = await requestAdvisor(ctx, BASE)
  assert.equal(result.status, 'unavailable')
  assert.equal(result.reason, 'route_unobserved')
  assert.equal(result.text, undefined)
})

test('错误终态且零尝试时保留原始错误码', async () => {
  const { ctx } = makeCtx([], { finish: { kind: 'error', failure: { code: 'TRANSPORT' } } })
  const result = await requestAdvisor(ctx, BASE)
  assert.equal(result.status, 'unavailable')
  assert.equal(result.reason, 'provider_error')
})

test('流抛错但已出现原生工具步骤时仍判 invalid_output', async () => {
  const { ctx } = makeCtx([{ kind: 'init' }, { kind: 'step', stepKind: 'tool', tool: { name: 'bash' } }], { throwInStream: true })
  const result = await requestAdvisor(ctx, BASE)
  assert.equal(result.status, 'invalid_output')
  assert.equal(result.reason, 'advisor_used_native_tool')
})

test('allow-unverified 仍然观测但不据此丢弃结果', async () => {
  const { ctx } = makeCtx([{ kind: 'init' }, { kind: 'init' }])
  const result = await requestAdvisor(ctx, { ...BASE, routeContract: 'allow-unverified' })
  assert.equal(result.status, 'ok')
  assert.equal(result.observation.attempts, 2)
})

test('非 antigravity 路由不注入任何 agy 字段，也不做观测判定', async () => {
  const { ctx, input } = makeCtx([{ kind: 'init' }, { kind: 'init' }])
  const result = await requestAdvisor(ctx, { ...BASE, provider: 'custom-claude', routeTransport: '' })
  assert.equal(result.status, 'ok')
  assert.equal(input().agyTransport, undefined)
  assert.equal(input().agyOnEvent, undefined)
  assert.equal(result.observation, undefined)
})

test('派发后被取消时不因零尝试改判', async () => {
  const controller = new AbortController()
  const { ctx } = makeCtx([{ kind: 'init' }])
  const result = await requestAdvisor(ctx, { ...BASE, signal: controller.signal })
  assert.equal(result.status, 'ok')
  controller.abort()
  const cancelled = await requestAdvisor(ctx, { ...BASE, signal: controller.signal })
  assert.equal(cancelled.status, 'cancelled')
})
