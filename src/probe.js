/**
 * 顾问路由连通性测活（供设置页「测试应答」按钮与 `/advisor test` 共用）。
 *
 * 复用真实 `requestAdvisor` 路由（含 antigravity 单次派发与零工具契约观测），
 * 发一条极短探活提示词，返回通/不通、耗时、简短回显或稳定错误码。
 */

import { requestAdvisor } from './advisor-client.js'
import { normalizeModelKey } from './config.js'
import { dayKey } from './decision-log.js'
import { normalizeFallbackRoute } from './failure.js'
import { MAX_BODY_BYTES, READ_RATE_MAX_REQUESTS, READ_RATE_WINDOW_MS, createRateLimiter, readJsonBody, rejectIfUntrusted, sendJson, sendRateLimited } from './http-route.js'
import { makePhaseSignal } from './runtime.js'

/** 测活 HTTP 路由路径。 */
export const PROBE_ROUTE_PATH = '/plugins/consult-advisor/test'

/** 轻量统计 HTTP 路由路径（只读元数据，绝不返回正文）。 */
export const STATS_ROUTE_PATH = '/plugins/consult-advisor/stats'

/** 测活默认超时（毫秒）。 */
export const DEFAULT_PROBE_TIMEOUT_MS = 45_000

/** 测活 HTTP 端点的默认限流窗口（毫秒）、窗口内最大次数与独立每日上限。 */
export const PROBE_RATE_WINDOW_MS = 60_000
export const PROBE_RATE_MAX_REQUESTS = 5
export const PROBE_DAILY_MAX_REQUESTS = 30

/** 允许的推理强度标准枚举（客户端/目录常见取值）与长度上限。 */
export const ALLOWED_PROBE_EFFORTS = Object.freeze(['', 'none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'])
const ALLOWED_PROBE_EFFORT_SET = new Set(ALLOWED_PROBE_EFFORTS)
const MAX_PROBE_EFFORT_LEN = 32
const SAFE_EFFORT_TOKEN_RE = /^[A-Za-z0-9._-]{0,32}$/

/**
 * 校验测活请求的 `reasoningEffort`：只接受空串、目录枚举或当前已配置值，并限制长度。
 * @param {unknown} value 请求值。
 * @param {string} [configured=''] 当前配置中的 reasoningEffort。
 * @returns {{ok: boolean, value: string}} 校验结果。
 */
export function validateProbeReasoningEffort(value, configured = '') {
  if (value === undefined || value === null) return { ok: true, value: '' }
  if (typeof value !== 'string') return { ok: false, value: '' }
  const trimmed = value.trim()
  if (trimmed.length > MAX_PROBE_EFFORT_LEN || !SAFE_EFFORT_TOKEN_RE.test(trimmed)) {
    return { ok: false, value: '' }
  }
  const normalizedConfigured = typeof configured === 'string' ? configured.trim() : ''
  if (ALLOWED_PROBE_EFFORT_SET.has(trimmed.toLowerCase())) {
    return { ok: true, value: trimmed.toLowerCase() }
  }
  if (normalizedConfigured !== '' && trimmed === normalizedConfigured) {
    return { ok: true, value: trimmed }
  }
  return { ok: false, value: '' }
}

/**
 * 发一次真实极短探活请求，验证顾问模型能否正常应答。
 * @param {object} ctx 宿主上下文（需要 ctx.llm）。
 * @param {{
 *   provider: string,
 *   model: string,
 *   reasoningEffort?: string,
 *   routeContract?: string,
 *   routeTransport?: string,
 *   routeSandbox?: boolean,
 *   timeoutMs?: number,
 *   signal?: AbortSignal,
 * }} options 测活参数。
 * @returns {Promise<{
 *   ok: boolean,
 *   status: string,
 *   route: string,
 *   durationMs: number,
 *   replyPreview?: string,
 *   reason?: string,
 *   code?: string,
 *   httpStatus?: number,
 * }>} 测活结果。
 */
export async function probeAdvisorRoute(ctx, options = {}) {
  const provider = typeof options.provider === 'string' ? options.provider.trim() : ''
  const model = typeof options.model === 'string' ? options.model.trim() : ''
  const effortCheck = validateProbeReasoningEffort(options.reasoningEffort, options.configuredReasoningEffort)
  if (!effortCheck.ok) {
    return {
      ok: false,
      status: 'bad_request',
      route: provider !== '' && model !== '' ? `${provider}/${model}` : '',
      durationMs: 0,
      reason: 'invalid_reasoning_effort',
    }
  }
  const reasoningEffort = effortCheck.value
  const route = provider !== '' && model !== '' ? `${provider}/${model}` : ''

  if (provider === '' || model === '') {
    return {
      ok: false,
      status: 'not_configured',
      route,
      durationMs: 0,
      reason: 'advisor_route_not_configured',
    }
  }
  if (typeof ctx?.llm?.prepareCall !== 'function') {
    return {
      ok: false,
      status: 'unavailable',
      route,
      durationMs: 0,
      reason: 'llm_service_unavailable',
    }
  }

  const timeoutMs = Number.isSafeInteger(options.timeoutMs) && options.timeoutMs > 0
    ? options.timeoutMs
    : DEFAULT_PROBE_TIMEOUT_MS
  const window = makePhaseSignal(options.signal ? [options.signal] : [], timeoutMs, 'probe')
  const startedAt = Date.now()
  try {
    const response = await requestAdvisor(ctx, {
      provider,
      model,
      reasoningEffort,
      maxTokens: 64,
      payloadText: 'Connectivity check from DSH advisor settings. Reply with: OK',
      images: [],
      reviewProfile: 'probe',
      advisorMode: 'probe',
      routeContract: options.routeContract,
      routeTransport: options.routeTransport,
      routeSandbox: options.routeSandbox,
      signal: window.signal,
    })
    const durationMs = Date.now() - startedAt
    const rawCode = response.code ?? response.failure?.code
    const code = typeof rawCode === 'string' && /^[A-Z0-9_]{1,64}$/.test(rawCode) ? rawCode : undefined
    const httpStatus = Number.isInteger(response.failure?.status) ? response.failure.status : undefined
    if (response.status === 'ok' && response.incompleteOutput !== true) {
      const replyPreview = String(response.text ?? '').trim().replace(/\s+/g, ' ').slice(0, 80)
      return {
        ok: true,
        status: 'ok',
        route,
        durationMs,
        replyPreview: replyPreview || 'OK',
      }
    }
    if (response.status === 'ok' && response.incompleteOutput === true) {
      return {
        ok: false,
        status: 'incomplete',
        route,
        durationMs,
        reason: response.outputIncompleteReason ?? 'incomplete_probe_output',
        ...(code === undefined ? {} : { code }),
        ...(httpStatus === undefined ? {} : { httpStatus }),
      }
    }
    return {
      ok: false,
      status: response.status,
      route,
      durationMs,
      reason: response.reason ?? 'probe_failed',
      ...(code === undefined ? {} : { code }),
      ...(httpStatus === undefined ? {} : { httpStatus }),
    }
  } catch {
    return {
      ok: false,
      status: window.signal.aborted ? 'timeout' : 'unavailable',
      route,
      durationMs: Date.now() - startedAt,
      reason: window.signal.aborted ? 'probe_timeout' : 'probe_error',
    }
  } finally {
    window.dispose()
  }
}


/**
 * 在宿主 webServer 上注册测活路由（`POST /plugins/consult-advisor/test`）。
 * 若当前环境没有 webServer，则静默跳过并返回空清理函数。
 * @param {object} ctx 宿主上下文。
 * @param {() => object} readConfig 读取当前归一化配置。
 * @returns {() => void} 清理函数。
 */
export function registerProbeRoute(ctx, readConfig, options = {}) {
  if (typeof ctx?.inject !== 'function') return () => {}
  const now = typeof options.now === 'function' ? options.now : () => Date.now()
  const rateWindowMs = Number.isSafeInteger(options.rateWindowMs) && options.rateWindowMs > 0
    ? options.rateWindowMs
    : PROBE_RATE_WINDOW_MS
  const rateMax = Number.isSafeInteger(options.rateMax) && options.rateMax > 0
    ? options.rateMax
    : PROBE_RATE_MAX_REQUESTS
  const dailyMax = Number.isSafeInteger(options.dailyMax) && options.dailyMax > 0
    ? options.dailyMax
    : PROBE_DAILY_MAX_REQUESTS
  let disposed = false
  let disposeRoute
  let disposeInject
  let inFlight = false
  let dailyDay = ''
  let dailyUsed = 0
  const limiter = createRateLimiter({ windowMs: rateWindowMs, max: rateMax, now })
  try {
    disposeInject = ctx.inject(['webServer'], scope => {
      if (disposed) return
      const webServer = scope?.webServer ?? (typeof scope?.get === 'function' ? scope.get('webServer') : undefined)
      if (typeof webServer?.register !== 'function') return
      disposeRoute?.()
      disposeRoute = webServer.register({
        kind: 'exact',
        path: PROBE_ROUTE_PATH,
        handler: async (req, res, admittedPeer) => {
          const rejected = rejectIfUntrusted(ctx, req, admittedPeer)
          if (rejected !== undefined) {
            sendJson(res, rejected, { ok: false, status: 'forbidden', reason: 'untrusted_request' })
            return
          }
          if (req.method !== 'POST') {
            sendJson(res, 405, { ok: false, status: 'method_not_allowed', reason: 'post_required' })
            return
          }
          // 限流、独立日上限与在途并发闸门前移至读 body 之前，且 inFlight 同步占位、finally 释放。
          if (inFlight) {
            sendRateLimited(res, 'probe_in_progress', 1)
            return
          }
          const today = dayKey(now())
          if (dailyDay !== today) {
            dailyDay = today
            dailyUsed = 0
          }
          if (dailyUsed >= dailyMax) {
            sendRateLimited(res, 'probe_daily_limit', 60)
            return
          }
          if (typeof options.budgetCheck === 'function') {
            const budget = options.budgetCheck()
            if (budget && budget.allowed === false) {
              sendRateLimited(res, 'budget_exhausted', 60)
              return
            }
          }
          if (!limiter.take()) {
            sendRateLimited(res, 'rate_limited', limiter.retryAfterSeconds())
            return
          }
          inFlight = true
          const controller = new AbortController()
          const onClose = () => {
            if (!res.writableEnded) controller.abort(new Error('client_disconnected'))
          }
          try {
            let body
            try {
              body = await readJsonBody(req)
            } catch (error) {
              const status = error?.status ?? 400
              sendJson(res, status, { ok: false, status: 'bad_request', reason: error?.message ?? 'invalid_body' })
              return
            }
            const config = readConfig()
            const reqProvider = typeof body.provider === 'string' ? body.provider.trim() : ''
            const reqModel = typeof body.model === 'string' ? body.model.trim() : ''
            const provider = reqProvider !== '' ? reqProvider : config.provider
            const model = reqModel !== '' ? reqModel : config.model
            // 路由白名单：只允许探测当前已配置的顾问路由（或已配置的降级路由），
            // 防止本机未授权方借助宿主凭据探测任意 provider/model。
            if (reqProvider !== '' || reqModel !== '') {
              const requestedKey = normalizeModelKey(provider, model)
              const configuredKey = normalizeModelKey(config.provider, config.model)
              const fallback = normalizeFallbackRoute(config.fallbackRoute)
              const fallbackKey = fallback ? normalizeModelKey(fallback.provider, fallback.model) : ''
              const allowed = requestedKey !== ''
                && (requestedKey === configuredKey || (fallbackKey !== '' && requestedKey === fallbackKey))
              if (!allowed) {
                sendJson(res, 403, { ok: false, status: 'forbidden', reason: 'route_not_allowed' })
                return
              }
            }
            const effortInput = body.reasoningEffort !== undefined ? body.reasoningEffort : config.reasoningEffort
            const effortCheck = validateProbeReasoningEffort(effortInput, config.reasoningEffort)
            if (!effortCheck.ok) {
              sendJson(res, 400, { ok: false, status: 'bad_request', reason: 'invalid_reasoning_effort' })
              return
            }
            dailyUsed += 1
            // `req` 在 readJsonBody 后已读完销毁（Node 20+ autoDestroy），断连信号需绑在 `res` 上。
            res.on?.('close', onClose)
            const result = await probeAdvisorRoute(ctx, {
              provider,
              model,
              reasoningEffort: effortCheck.value,
              configuredReasoningEffort: config.reasoningEffort,
              routeContract: config.routeContract,
              routeTransport: config.routeTransport,
              routeSandbox: config.routeSandbox,
              signal: controller.signal,
            })
            if (!res.writableEnded) sendJson(res, 200, result)
          } finally {
            inFlight = false
            res.off?.('close', onClose)
          }
        },
      })
    })
  } catch (error) {
    ctx.logger?.warn?.('consult-advisor: 注册测活路由失败：%s', String(error))
  }
  return () => {
    disposed = true
    if (typeof disposeInject === 'function') disposeInject()
    else if (typeof disposeInject?.dispose === 'function') disposeInject.dispose()
    disposeInject = undefined
    disposeRoute?.()
    disposeRoute = undefined
  }
}

/**
 * 在宿主 webServer 上注册轻量统计只读路由（`GET /plugins/consult-advisor/stats`）。
 * 仅返回元数据（调用次数、成败、耗时、累计 token 与最近状态），绝不返回任何正文。
 * @param {object} ctx 宿主上下文。
 * @param {{globalStats?: () => object, statsOf?: (sessionId: string) => object|undefined}} runtime 运行时对象。
 * @param {{rateWindowMs?: number, rateMax?: number, now?: () => number}} [options] 限流参数（默认每分钟 120 次）。
 * @returns {() => void} 清理函数。
 */
export function registerStatsRoute(ctx, runtime, options = {}) {
  if (typeof ctx?.inject !== 'function') return () => {}
  let disposed = false
  let disposeRoute
  let disposeInject
  const limiter = createRateLimiter({
    windowMs: Number.isSafeInteger(options.rateWindowMs) && options.rateWindowMs > 0
      ? options.rateWindowMs
      : READ_RATE_WINDOW_MS,
    max: Number.isSafeInteger(options.rateMax) && options.rateMax > 0
      ? options.rateMax
      : READ_RATE_MAX_REQUESTS,
    now: options.now,
  })
  try {
    disposeInject = ctx.inject(['webServer'], scope => {
      if (disposed) return
      const webServer = scope?.webServer ?? (typeof scope?.get === 'function' ? scope.get('webServer') : undefined)
      if (typeof webServer?.register !== 'function') return
      disposeRoute?.()
      disposeRoute = webServer.register({
        kind: 'exact',
        path: STATS_ROUTE_PATH,
        handler: async (req, res, admittedPeer) => {
          const rejected = rejectIfUntrusted(ctx, req, admittedPeer)
          if (rejected !== undefined) {
            sendJson(res, rejected, { ok: false, status: 'forbidden', reason: 'untrusted_request' })
            return
          }
          if (req.method !== 'GET') {
            sendJson(res, 405, { ok: false, status: 'method_not_allowed', reason: 'get_required' })
            return
          }
          if (!limiter.take()) {
            sendRateLimited(res)
            return
          }
          let sessionId = ''
          try {
            const parsedUrl = new URL(String(req.url ?? STATS_ROUTE_PATH), 'http://127.0.0.1')
            sessionId = (parsedUrl.searchParams.get('sessionId') ?? '').trim()
          } catch {
            sessionId = ''
          }
          const global = typeof runtime?.globalStats === 'function' ? runtime.globalStats() : null
          const session = sessionId !== '' && typeof runtime?.statsOf === 'function'
            ? runtime.statsOf(sessionId)
            : undefined
          sendJson(res, 200, {
            ok: true,
            global,
            ...(session === undefined ? {} : { session }),
          })
        },
      })
    })
  } catch (error) {
    ctx.logger?.warn?.('consult-advisor: 注册统计路由失败：%s', String(error))
  }
  return () => {
    disposed = true
    if (typeof disposeInject === 'function') disposeInject()
    else if (typeof disposeInject?.dispose === 'function') disposeInject.dispose()
    disposeInject = undefined
    disposeRoute?.()
    disposeRoute = undefined
  }
}
