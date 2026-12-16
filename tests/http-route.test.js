import test from 'node:test'
import assert from 'node:assert/strict'

import {
  READ_RATE_MAX_REQUESTS,
  READ_RATE_WINDOW_MS,
  WRITE_RATE_MAX_REQUESTS,
  WRITE_RATE_WINDOW_MS,
  createRateLimiter,
  isLoopbackAddress,
  rejectIfUntrusted,
  sendRateLimited,
} from '../src/http-route.js'
import { PROBE_ROUTE_PATH, STATS_ROUTE_PATH, registerProbeRoute, registerStatsRoute } from '../src/probe.js'
import { REVIEW_ACTION_ROUTE_PATH, registerReviewActionRoute, validateRouteShape } from '../src/review-action.js'

test('createRateLimiter：窗口内放行 max 次，超出拒绝，最早的请求滑出窗口后恢复', () => {
  let clock = 1_700_000_000_000
  const limiter = createRateLimiter({ windowMs: 60_000, max: 2, now: () => clock })
  assert.equal(limiter.take(), true)
  assert.equal(limiter.take(), true)
  assert.equal(limiter.take(), false, '窗口内已满应拒绝')
  clock += 59_999
  assert.equal(limiter.take(), false, '窗口未滑过不应放行')
  clock += 1
  assert.equal(limiter.take(), true, '最早的请求滑出窗口后应恢复')
  limiter.reset()
  assert.equal(limiter.take(), true, 'reset 后应立即放行')
})

test('createRateLimiter：非法参数退回只读端点默认值，写端点默认更严', () => {
  const limiter = createRateLimiter({ windowMs: 0, max: -1 })
  for (let i = 0; i < READ_RATE_MAX_REQUESTS; i += 1) {
    assert.equal(limiter.take(), true, `第 ${i + 1} 次应在默认额度内`)
  }
  assert.equal(limiter.take(), false, '超过默认额度应拒绝')
  assert.equal(READ_RATE_WINDOW_MS, 60_000)
  assert.equal(WRITE_RATE_WINDOW_MS, 60_000)
  assert.ok(WRITE_RATE_MAX_REQUESTS < READ_RATE_MAX_REQUESTS, '写元数据端点的默认额度应严于只读端点')
})

test('sendRateLimited：429 与三个端点统一的响应体，且附带 Retry-After 头', () => {
  let statusCode = 0
  let headers = {}
  let raw = ''
  const res = {
    writeHead(code, h) { statusCode = code; headers = h ?? {} },
    end(body) { raw = body },
  }
  sendRateLimited(res)
  assert.equal(statusCode, 429)
  assert.equal(headers['Retry-After'], '1')
  assert.deepEqual(JSON.parse(raw), { ok: false, status: 'rate_limited', reason: 'rate_limited' })
  sendRateLimited(res, 'probe_in_progress', 5)
  assert.equal(statusCode, 429)
  assert.equal(headers['Retry-After'], '5')
  assert.deepEqual(JSON.parse(raw), { ok: false, status: 'rate_limited', reason: 'probe_in_progress' })
})

test('registerStatsRoute：超限返回 429 且不回任何统计，窗口滑过后恢复', async () => {
  let registeredRoute
  const ctx = {
    inject(deps, cb) {
      if (deps.includes('webServer')) {
        cb({
          webServer: {
            register(route) {
              registeredRoute = route
              return () => {}
            },
          },
        })
      }
    },
  }
  let clock = 1_700_000_000_000
  const runtime = {
    globalStats: () => ({ totalCalls: 3 }),
    statsOf: () => ({ totalCalls: 1 }),
  }
  const dispose = registerStatsRoute(ctx, runtime, { now: () => clock, rateMax: 1, rateWindowMs: 60_000 })
  assert.equal(registeredRoute.path, STATS_ROUTE_PATH)

  const invoke = async () => {
    let statusCode = 0
    let raw = ''
    const res = {
      writableEnded: false,
      writeHead(code) { statusCode = code },
      end(chunk) { raw += chunk ?? ''; this.writableEnded = true },
    }
    await registeredRoute.handler(
      { method: 'GET', url: `${STATS_ROUTE_PATH}?sessionId=s1`, headers: { host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000' } },
      res,
    )
    return { statusCode, body: JSON.parse(raw) }
  }

  const okRes = await invoke()
  assert.equal(okRes.statusCode, 200)
  assert.equal(okRes.body.global.totalCalls, 3)

  const limitedRes = await invoke()
  assert.equal(limitedRes.statusCode, 429)
  assert.equal(limitedRes.body.reason, 'rate_limited')
  assert.equal(limitedRes.body.global, undefined, '限流响应不得带出统计')
  assert.equal(limitedRes.body.session, undefined, '限流响应不得带出会话统计')

  clock += 60_000
  const recoveredRes = await invoke()
  assert.equal(recoveredRes.statusCode, 200)

  dispose()
})

test('registerReviewActionRoute：超限返回 429 且不写决策日志，窗口滑过后恢复', async () => {
  let recorded = 0
  const insights = {
    recordIgnore() {
      recorded += 1
      return { recorded: true, id: 'd-a-1' }
    },
  }
  const registered = []
  const ctx = {
    get: () => undefined,
    logger: { info() {}, warn() {}, error() {} },
    inject: (deps, cb) => {
      cb({ webServer: { register: (route) => { registered.push(route); return () => {} } } })
    },
  }
  let clock = 1_700_000_000_000
  const dispose = registerReviewActionRoute(ctx, { insights }, { now: () => clock, rateMax: 1, rateWindowMs: 60_000 })
  assert.equal(registered.length, 1)
  assert.equal(registered[0].path, REVIEW_ACTION_ROUTE_PATH)

  const invoke = async () => {
    let statusCode = 0
    let raw = ''
    const res = {
      statusCode: 0,
      writeHead(code) { statusCode = code },
      end(body) { raw = body ?? '' },
    }
    const req = {
      method: 'POST',
      socket: { remoteAddress: '127.0.0.1' },
      headers: { host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000' },
      on(event, handler) {
        if (event === 'data') handler(Buffer.from(JSON.stringify({ action: 'ignore', decisionId: 'd-a-1' })))
        if (event === 'end') handler()
      },
    }
    await registered[0].handler(req, res)
    return { statusCode, body: JSON.parse(raw) }
  }

  const okRes = await invoke()
  assert.equal(okRes.statusCode, 200)
  assert.equal(recorded, 1)

  const limitedRes = await invoke()
  assert.equal(limitedRes.statusCode, 429)
  assert.equal(limitedRes.body.reason, 'rate_limited')
  assert.equal(recorded, 1, '限流时不得写决策日志')

  clock += 60_000
  const recoveredRes = await invoke()
  assert.equal(recoveredRes.statusCode, 200)
  assert.equal(recorded, 2)

  dispose()
})

test('registerProbeRoute：客户端断连触发 res.close 时中止上游测活请求', async () => {
  let registeredRoute
  let capturedSignal
  const ctx = {
    logger: { info() {}, warn() {}, error() {} },
    llm: {
      async prepareCall(_cfg, signal) {
        capturedSignal = signal
        return new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true })
        })
      },
    },
    inject(deps, cb) {
      if (deps.includes('webServer')) {
        cb({
          webServer: {
            register(route) {
              registeredRoute = route
              return () => {}
            },
          },
        })
      }
    },
  }
  const dispose = registerProbeRoute(ctx, () => ({
    provider: 'custom-gpt',
    model: 'gpt-6.2-sol',
    reasoningEffort: '',
    fallbackRoute: '',
    routeContract: 'allow-unverified',
    routeTransport: '',
    routeSandbox: false,
  }))
  assert.equal(registeredRoute.path, PROBE_ROUTE_PATH)

  const resListeners = new Map()
  const res = {
    writableEnded: false,
    on(event, fn) { resListeners.set(event, fn) },
    off(event) { resListeners.delete(event) },
    writeHead() {},
    end() { this.writableEnded = true },
  }
  const req = {
    method: 'POST',
    socket: { remoteAddress: '127.0.0.1' },
    headers: { host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000' },
    on(event, fn) {
      if (event === 'data') fn(Buffer.from('{}'))
      if (event === 'end') fn()
    },
  }
  const pending = registeredRoute.handler(req, res)
  await new Promise(resolve => setTimeout(resolve, 10))
  assert.ok(capturedSignal, '应已进入上游 prepareCall')
  assert.equal(capturedSignal.aborted, false)
  resListeners.get('close')?.()
  await pending
  assert.equal(capturedSignal.aborted, true, 'res.close 应中止上游测活请求')
  dispose()
})

test('registerProbeRoute：限流前移至读 body 之前并附带 Retry-After，且拦截非回环 Host / 跨站 Origin', async () => {
  let registeredRoute
  let clock = 1_700_000_000_000
  const ctx = {
    logger: { info() {}, warn() {}, error() {} },
    llm: {
      async prepareCall() {
        return {
          config: {},
          stream: async function* () {
            yield { type: 'text-delta', index: 0, text: 'OK' }
            yield { type: 'finish', reason: { kind: 'stop' } }
          },
        }
      },
    },
    inject(deps, cb) {
      if (deps.includes('webServer')) {
        cb({ webServer: { register(route) { registeredRoute = route; return () => {} } } })
      }
    },
  }
  const dispose = registerProbeRoute(ctx, () => ({
    provider: 'custom-gpt',
    model: 'gpt-6.2-sol',
    reasoningEffort: '',
    fallbackRoute: '',
    routeContract: 'allow-unverified',
    routeTransport: '',
    routeSandbox: false,
  }), { now: () => clock, rateMax: 1, rateWindowMs: 60_000 })

  const call = async (headers, trackBodyRead = false) => {
    let statusCode = 0
    let resHeaders = {}
    let raw = ''
    let bodyRead = false
    const res = {
      writableEnded: false,
      on() {},
      off() {},
      writeHead(code, h) { statusCode = code; resHeaders = h ?? {} },
      end(body) { raw = body ?? ''; this.writableEnded = true },
    }
    const req = {
      method: 'POST',
      socket: { remoteAddress: '127.0.0.1' },
      headers,
      on(event, fn) {
        if (trackBodyRead) bodyRead = true
        if (event === 'data') fn(Buffer.from('{}'))
        if (event === 'end') fn()
      },
    }
    await registeredRoute.handler(req, res)
    return { statusCode, headers: resHeaders, body: JSON.parse(raw), bodyRead }
  }

  // 1) 非回环 Host 与跨站 Origin 必须返回 403 且不读 body。
  const badHost = await call({ host: 'evil.example:3000', origin: 'http://127.0.0.1:3000' }, true)
  assert.equal(badHost.statusCode, 403)
  assert.equal(badHost.bodyRead, false)

  const badOrigin = await call({ host: '127.0.0.1:3000', origin: 'https://evil.example' }, true)
  assert.equal(badOrigin.statusCode, 403)
  assert.equal(badOrigin.bodyRead, false)

  // 2) 首次合法请求成功，第二发超限直接返回 429 + Retry-After，且不读取请求体。
  const ok = await call({ host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000' }, true)
  assert.equal(ok.statusCode, 200)
  assert.equal(ok.bodyRead, true)

  const limited = await call({ host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000' }, true)
  assert.equal(limited.statusCode, 429)
  assert.equal(limited.body.reason, 'rate_limited')
  assert.equal(limited.bodyRead, false, '超限必须在读 body 之前拦截')
  assert.ok(Number(limited.headers['Retry-After']) >= 1, '429 必须附带有效的 Retry-After 头')

  dispose()
})

test('安全审查回归 #6：HTTP 回退校验强制对端回环、缺失 Host 拒绝、app:// scheme 收窄', () => {
  // 对端回环地址校验：127/8、::1、::ffff:127.* 放行；公网/内网非回环一律拒绝
  assert.equal(isLoopbackAddress('127.0.0.1'), true)
  assert.equal(isLoopbackAddress('127.42.1.9'), true)
  assert.equal(isLoopbackAddress('::1'), true)
  assert.equal(isLoopbackAddress('::ffff:127.0.0.1'), true)
  assert.equal(isLoopbackAddress('10.0.0.5'), false)
  assert.equal(isLoopbackAddress('192.168.1.2'), false)
  assert.equal(isLoopbackAddress('::ffff:192.168.1.2'), false)

  // 非回环对端地址即使伪造回环 Host/Origin 也必须 403
  assert.equal(rejectIfUntrusted({}, {
    method: 'POST',
    socket: { remoteAddress: '10.0.0.9' },
    headers: { host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000' },
  }), 403)
  assert.equal(rejectIfUntrusted({}, {
    method: 'GET',
    socket: { remoteAddress: '192.168.1.10' },
    headers: { host: '127.0.0.1:3000' },
  }), 403)

  // 取不到对端地址时拒绝写端点（fail-closed）
  assert.equal(rejectIfUntrusted({}, {
    method: 'POST',
    headers: { host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000' },
  }), 403)

  // Host 缺失必须拒绝
  assert.equal(rejectIfUntrusted({}, {
    method: 'GET',
    socket: { remoteAddress: '127.0.0.1' },
    headers: {},
  }), 403)
  assert.equal(rejectIfUntrusted({}, {
    method: 'POST',
    socket: { remoteAddress: '127.0.0.1' },
    headers: { origin: 'http://127.0.0.1:3000' },
  }), 403)

  // app:// scheme 收窄：拒绝任意外域 app://evil.example，放行合法本地应用 origin
  assert.equal(rejectIfUntrusted({}, {
    method: 'POST',
    socket: { remoteAddress: '127.0.0.1' },
    headers: { host: '127.0.0.1:3000', origin: 'app://evil.example' },
  }), 403)
  assert.equal(rejectIfUntrusted({}, {
    method: 'POST',
    socket: { remoteAddress: '::ffff:127.0.0.1' },
    headers: { host: 'localhost:3000', origin: 'dsh-app://localhost' },
  }), undefined)
  assert.equal(rejectIfUntrusted({}, {
    method: 'POST',
    socket: { remoteAddress: '::1' },
    headers: { host: '[::1]:3000', origin: 'app://dsh' },
  }), undefined)
})

test('DSH 0.3 准入：requestRejection 移除后改用 connection.admit，只放行存活 owner', () => {
  const live = new AbortController()
  const owner = { principal: { kind: 'owner' }, signal: live.signal }
  const req = { method: 'POST', headers: { host: '127.0.0.1:3000' } }
  let admittedRequest
  const ctxWith = admission => ({
    get(name) {
      assert.equal(name, 'connection')
      return {
        admit(request) {
          admittedRequest = request
          return admission
        },
      }
    },
  })

  assert.equal(rejectIfUntrusted(ctxWith({ peer: owner }), req, undefined), undefined)
  assert.equal(admittedRequest, req)
  // 非 owner、已中止或无法核实的 peer 必须拒绝
  assert.equal(rejectIfUntrusted(ctxWith({ peer: { principal: { kind: 'guest' }, signal: live.signal } }), req), 403)
  assert.equal(rejectIfUntrusted(ctxWith({ peer: { principal: {}, signal: live.signal } }), req), 403)
  assert.equal(rejectIfUntrusted(ctxWith({ peer: null }), req), 403)
  live.abort()
  assert.equal(rejectIfUntrusted(ctxWith({ peer: owner }), req), 401)
  assert.equal(rejectIfUntrusted(ctxWith({ rejection: 401 }), req), 401)
  assert.equal(rejectIfUntrusted(ctxWith({ rejection: 403 }), req), 403)
  assert.equal(rejectIfUntrusted(ctxWith({ rejection: 503 }), req), 503)
  assert.equal(rejectIfUntrusted(ctxWith({}), req), 403)
  assert.equal(rejectIfUntrusted(ctxWith(undefined), req), 403)
  assert.equal(rejectIfUntrusted({ get() { return { admit() { throw new Error('verifier failed') } } } }, req), 503)
})

test('DSH 0.3 路由：复用 Web 服务器已准入的 owner peer，不重复核验凭证', async () => {
  let registeredRoute
  let admitCalls = 0
  const ctx = {
    get(name) {
      assert.equal(name, 'connection')
      return {
        admit() {
          admitCalls += 1
          return { rejection: 401 }
        },
      }
    },
    inject(deps, cb) {
      if (deps.includes('webServer')) {
        cb({ webServer: { register(route) { registeredRoute = route; return () => {} } } })
      }
    },
  }
  const runtime = { globalStats: () => ({ totalCalls: 3 }) }
  const dispose = registerStatsRoute(ctx, runtime)

  const call = async (peer) => {
    let statusCode = 0
    let raw = ''
    const res = {
      writableEnded: false,
      writeHead(code) { statusCode = code },
      end(chunk) { raw += chunk ?? ''; this.writableEnded = true },
    }
    await registeredRoute.handler({ method: 'GET', url: STATS_ROUTE_PATH, headers: {} }, res, peer)
    return { statusCode, body: JSON.parse(raw) }
  }

  const live = new AbortController()
  const ok = await call({ principal: { kind: 'owner' }, signal: live.signal })
  assert.equal(ok.statusCode, 200)
  assert.equal(ok.body.global.totalCalls, 3)

  const guest = await call({ principal: { kind: 'guest' }, signal: live.signal })
  assert.equal(guest.statusCode, 403)
  assert.equal(guest.body.reason, 'untrusted_request')

  live.abort()
  const aborted = await call({ principal: { kind: 'owner' }, signal: live.signal })
  assert.equal(aborted.statusCode, 401)
  assert.equal(admitCalls, 0, '已有宿主准入结果时不应重复调用 admit')

  dispose()
})

test('安全审查回归 #20：probe 独立日上限、reasoningEffort 枚举与限长校验、inFlight 同步占位防并发读体', async () => {
  let registeredRoute
  let clock = 1_700_000_000_000
  let prepareCalls = 0
  const ctx = {
    logger: { info() {}, warn() {}, error() {} },
    llm: {
      async prepareCall() {
        prepareCalls += 1
        return {
          config: {},
          stream: async function* () {
            yield { type: 'text-delta', index: 0, text: 'OK' }
            yield { type: 'finish', reason: { kind: 'stop' } }
          },
        }
      },
    },
    inject(deps, cb) {
      if (deps.includes('webServer')) {
        cb({ webServer: { register(route) { registeredRoute = route; return () => {} } } })
      }
    },
  }
  const dispose = registerProbeRoute(ctx, () => ({
    provider: 'custom-gpt',
    model: 'gpt-6.2-sol',
    reasoningEffort: 'medium',
    fallbackRoute: '',
    routeContract: 'allow-unverified',
    routeTransport: '',
    routeSandbox: false,
  }), { now: () => clock, rateMax: 10, rateWindowMs: 60_000, dailyMax: 2 })

  const post = async bodyObj => {
    let statusCode = 0
    let raw = ''
    const res = {
      writableEnded: false,
      on() {},
      off() {},
      writeHead(code) { statusCode = code },
      end(chunk) { raw = chunk ?? ''; this.writableEnded = true },
    }
    const req = {
      method: 'POST',
      socket: { remoteAddress: '127.0.0.1' },
      headers: { host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000' },
      on(event, fn) {
        if (event === 'data') fn(Buffer.from(JSON.stringify(bodyObj)))
        if (event === 'end') fn()
      },
    }
    await registeredRoute.handler(req, res)
    return { statusCode, body: JSON.parse(raw) }
  }

  // 1) 非法/超长 reasoningEffort 必须拒绝且不消耗上游调用
  const badEffort = await post({ reasoningEffort: 'arbitrary-injected-effort' })
  assert.equal(badEffort.statusCode, 400)
  assert.equal(badEffort.body.reason, 'invalid_reasoning_effort')
  const longEffort = await post({ reasoningEffort: 'x'.repeat(64) })
  assert.equal(longEffort.statusCode, 400)
  assert.equal(prepareCalls, 0)

  // 2) inFlight 同步占位：第一发尚未发完 body 时，第二发并发进来必须立刻返回 429 probe_in_progress
  let releaseFirstBody
  let firstStatus = 0
  let firstRaw = ''
  const slowReq = {
    method: 'POST',
    socket: { remoteAddress: '127.0.0.1' },
    headers: { host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000' },
    on(event, fn) {
      if (event === 'end') releaseFirstBody = fn
      if (event === 'data') {
        setTimeout(() => fn(Buffer.from('{"reasoningEffort":"high"}')), 0)
      }
    },
  }
  const slowRes = {
    writableEnded: false,
    on() {},
    off() {},
    writeHead(code) { firstStatus = code },
    end(chunk) { firstRaw = chunk ?? ''; this.writableEnded = true },
  }
  const p1 = registeredRoute.handler(slowReq, slowRes)
  const concurrent = await post({ reasoningEffort: 'high' })
  assert.equal(concurrent.statusCode, 429)
  assert.equal(concurrent.body.reason, 'probe_in_progress')
  await new Promise(resolve => setTimeout(resolve, 10))
  releaseFirstBody()
  await p1
  assert.equal(firstStatus, 200)
  assert.equal(JSON.parse(firstRaw).ok, true)

  // 3) 独立日上限（dailyMax=2）：再成功 1 次后第 3 次返回 429 probe_daily_limit
  const ok2 = await post({ reasoningEffort: 'low' })
  assert.equal(ok2.statusCode, 200)
  const dailyBlocked = await post({ reasoningEffort: 'low' })
  assert.equal(dailyBlocked.statusCode, 429)
  assert.equal(dailyBlocked.body.reason, 'probe_daily_limit')

  dispose()
})

test('复核回归（顺手小修）：validateRouteShape 支持含 / 的模型名并拒绝畸形路径', () => {
  assert.deepEqual(validateRouteShape('openrouter/vendor/model-x'), { ok: true, value: 'openrouter/vendor/model-x' })
  assert.deepEqual(validateRouteShape('openai/gpt-5:latest'), { ok: true, value: 'openai/gpt-5:latest' })
  assert.equal(validateRouteShape('openrouter/vendor//model').ok, false)
  assert.equal(validateRouteShape('openrouter/../model').ok, false)
  assert.equal(validateRouteShape('openrouter/vendor/').ok, false)
})
