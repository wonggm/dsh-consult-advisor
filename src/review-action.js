/**
 * 审阅行的用户动作端点（`POST /plugins/consult-advisor/review-action`）。
 *
 * 客户端的审阅行有两个动作：
 * - **忽略**：把「用户明说不采纳这条建议」写进决策日志；
 * - **引用到输入框**：纯客户端行为（把建议正文放进输入框，不自动发送），
 *   不经过这个端点。
 *
 * 「忽略」的语义与 `src/adoption.js` 对齐
 * --------------------------------------
 * 采纳推断会为每条**已送达**的建议登记一条待确认记录，回合结束时按观察到的
 * 信号结成 `write` / `rewrite` / `none`。用户点「忽略」是比推断**更强**的信号：
 * 用户亲口说了「这条我不采纳」。所以它单独记一条 `kind:'ignore'` 记录，
 * 而不是改写推断写出的 `response` 记录——
 *
 *   - 决策日志是**只追加**的：`response` 记录由推断独占写入，用户动作另起一种
 *     记录类型，两者互不覆盖，事后可以分别统计；
 *   - 汇总时（`scripts/report.mjs`）**用户显式忽略优先于推断**：被忽略的建议计为
 *     未采纳，同时单独统计忽略条数。这样「顾问到底有没有用」既看得到推断，
 *     也看得到用户的明确表态。
 *
 * 端点只写**元数据**：决策 id、会话 id、路由、日期。建议正文一个字节都不进盘
 * （正文只在客户端与宿主之间流动，见 `src/decision-log.js` 的说明）。
 */

import { WRITE_RATE_MAX_REQUESTS, WRITE_RATE_WINDOW_MS, createRateLimiter, readJsonBody, rejectIfUntrusted, sendJson, sendRateLimited } from './http-route.js'

/** 审阅动作 HTTP 路由路径。 */
export const REVIEW_ACTION_ROUTE_PATH = '/plugins/consult-advisor/review-action'

/** 决策 id 的形状：`d-<base36 时间>-<base36 序号>`。 */
const DECISION_ID_PATTERN = /^d-[0-9a-z]+-[0-9a-z]+$/
const SESSION_ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/
const ROUTE_PATTERN = /^[A-Za-z0-9._-]{1,64}\/[A-Za-z0-9._:@/-]{1,128}$/

/**
 * 校验一个决策 id。
 * @param {unknown} value 原始值。
 * @returns {string} 合法则返回原值，否则空串。
 */
export function normalizeDecisionId(value) {
  if (typeof value !== 'string') return ''
  const trimmed = value.trim()
  if (trimmed === '' || trimmed.length > 64) return ''
  return DECISION_ID_PATTERN.test(trimmed) ? trimmed : ''
}

/**
 * 校验 sessionId（允许空串，非空必须符合字符集与长度上限）。
 * @param {unknown} value 原始值。
 * @returns {{ok: boolean, value: string}} 校验结果。
 */
export function validateSessionId(value) {
  if (value === undefined || value === null || value === '') return { ok: true, value: '' }
  if (typeof value !== 'string') return { ok: false, value: '' }
  const trimmed = value.trim()
  if (trimmed === '') return { ok: true, value: '' }
  return SESSION_ID_PATTERN.test(trimmed) ? { ok: true, value: trimmed } : { ok: false, value: '' }
}

/**
 * 校验 route（允许空串，非空必须符合 `provider/model` 形状）。
 * @param {unknown} value 原始值。
 * @returns {{ok: boolean, value: string}} 校验结果。
 */
export function validateRouteShape(value) {
  if (value === undefined || value === null || value === '') return { ok: true, value: '' }
  if (typeof value !== 'string') return { ok: false, value: '' }
  const trimmed = value.trim()
  if (trimmed === '') return { ok: true, value: '' }
  if (/\/\/|\.\.|\/$/.test(trimmed)) return { ok: false, value: '' }
  return ROUTE_PATTERN.test(trimmed) ? { ok: true, value: trimmed } : { ok: false, value: '' }
}

/**
 * 处理一次审阅行动作。
 *
 * 目前只支持 `ignore`（忽略）。引用到输入框是纯客户端行为，不写日志。
 * @param {object} deps 依赖。
 * @param {object} deps.insights 观测层（需要 recordIgnore）。
 * @param {object} body 请求体。
 * @returns {{ok: boolean, status: string, id?: string, reason?: string}} 处理结果。
 */
export function handleReviewAction(deps, body) {
  const action = typeof body?.action === 'string' ? body.action.trim() : ''
  if (action !== 'ignore') {
    return { ok: false, status: 'unsupported_action', reason: 'only_ignore_supported' }
  }
  const decisionId = normalizeDecisionId(body?.decisionId)
  if (decisionId === '') {
    return { ok: false, status: 'bad_request', reason: 'invalid_decision_id' }
  }
  const sessionCheck = validateSessionId(body?.sessionId)
  if (!sessionCheck.ok) {
    return { ok: false, status: 'bad_request', reason: 'invalid_session_id' }
  }
  const routeCheck = validateRouteShape(body?.route)
  if (!routeCheck.ok) {
    return { ok: false, status: 'bad_request', reason: 'invalid_route' }
  }
  const sessionId = sessionCheck.value
  const route = routeCheck.value
  const result = deps?.insights?.recordIgnore?.({
    sessionId,
    decisionId,
    ...route === '' ? {} : { route },
  })
  if (!result || typeof result !== 'object') {
    return { ok: false, status: 'unavailable', reason: 'ignore_not_recorded' }
  }
  if (result.recorded !== true) {
    // 决策日志关着：用户动作本身生效（界面已标记为忽略），但没有落盘。
    return { ok: true, status: 'not_recorded', id: result.id, reason: 'decision_log_disabled' }
  }
  return { ok: true, status: 'ok', id: result.id }
}

/**
 * 在宿主 webServer 上注册审阅动作路由。
 * 若当前环境没有 webServer，则静默跳过并返回空清理函数。
 * @param {object} ctx 宿主上下文。
 * @param {{insights: object}} deps 依赖（观测层）。
 * @param {{rateWindowMs?: number, rateMax?: number, now?: () => number}} [options] 限流参数（默认每分钟 30 次）。
 * @returns {() => void} 清理函数。
 */
export function registerReviewActionRoute(ctx, deps, options = {}) {
  if (typeof ctx?.inject !== 'function') return () => {}
  let disposed = false
  let disposeRoute
  let disposeInject
  const limiter = createRateLimiter({
    windowMs: Number.isSafeInteger(options.rateWindowMs) && options.rateWindowMs > 0
      ? options.rateWindowMs
      : WRITE_RATE_WINDOW_MS,
    max: Number.isSafeInteger(options.rateMax) && options.rateMax > 0
      ? options.rateMax
      : WRITE_RATE_MAX_REQUESTS,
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
        path: REVIEW_ACTION_ROUTE_PATH,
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
          if (!limiter.take()) {
            sendRateLimited(res)
            return
          }
          let body
          try {
            body = await readJsonBody(req)
          } catch (error) {
            const status = error?.status ?? 400
            sendJson(res, status, { ok: false, status: 'bad_request', reason: error?.message ?? 'invalid_body' })
            return
          }
          const result = handleReviewAction(deps, body)
          sendJson(res, result.ok ? 200 : 400, result)
        },
      })
    })
  } catch (error) {
    ctx.logger?.warn?.('consult-advisor: 注册审阅动作路由失败：%s', String(error))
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
