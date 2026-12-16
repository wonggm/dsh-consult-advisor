/**
 * 宿主 HTTP 端点的共用小工具（来源校验、请求体读取、JSON 响应）。
 *
 * 单独成文件是因为插件有两个端点（测活 / 统计 / 审阅动作）都要用同一套
 * 「只信本机、只信自家客户端」的规则——写成两份迟早会漂移。
 */

/** 请求体上限（字节）。 */
export const MAX_BODY_BYTES = 8192

/** 只读端点（`/stats`）默认限流：每分钟 120 次。 */
export const READ_RATE_WINDOW_MS = 60_000
export const READ_RATE_MAX_REQUESTS = 120

/** 写元数据端点（`/review-action`）默认限流：每分钟 30 次。 */
export const WRITE_RATE_WINDOW_MS = 60_000
export const WRITE_RATE_MAX_REQUESTS = 30

/**
 * 读一个请求头。
 * @param {object} headers 请求头对象。
 * @param {string} name 头名。
 * @returns {string} 头的值（取不到是空串）。
 */
export function headerValue(headers, name) {
  if (!headers || typeof headers !== 'object') return ''
  const target = name.toLowerCase()
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() !== target || value === undefined) continue
    const first = Array.isArray(value) ? value[0] : value
    return typeof first === 'string' ? first.trim() : ''
  }
  return ''
}

function isLoopbackIpv4(ip) {
  const match = /^127\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip)
  if (!match) return false
  return Number(match[1]) <= 255 && Number(match[2]) <= 255 && Number(match[3]) <= 255
}

/**
 * 判断一个对端 IP 地址是不是回环地址（127.0.0.0/8、::1、::ffff:127.*）。
 * @param {unknown} addr 对端地址。
 * @returns {boolean} 是否回环地址。
 */
export function isLoopbackAddress(addr) {
  if (typeof addr !== 'string') return false
  const bare = addr.trim().toLowerCase().replace(/^\[|\]$/g, '')
  if (bare === '::1' || bare === '0:0:0:0:0:0:0:1') return true
  if (isLoopbackIpv4(bare)) return true
  if (bare.startsWith('::ffff:')) return isLoopbackIpv4(bare.slice(7))
  return false
}

function remoteAddressOf(req) {
  const candidate = req?.socket?.remoteAddress ?? req?.connection?.remoteAddress ?? req?.remoteAddress
  return typeof candidate === 'string' ? candidate.trim() : ''
}

const TRUSTED_APP_ORIGIN_RE = /^(?:dsh-app:\/\/(?:localhost|local|dsh|\.)(?:\/|$)|app:\/\/(?:localhost|dsh|deepseek-harness|\.)(?:\/|$)|vscode-webview:\/\/[a-z0-9-]+$)/i

/**
 * 判断一个 host 是不是回环地址。
 * @param {string} host 主机名（可带端口）。
 * @returns {boolean} 是否回环地址。
 */
export function isLoopbackHost(host) {
  if (typeof host !== 'string') return false
  const bare = host.trim().toLowerCase().replace(/:\d+$/, '')
  return bare === 'localhost' || isLoopbackAddress(bare)
}

/**
 * Map an admitted host peer to a rejection status.
 * Only a live owner peer may use these local endpoints.
 * @param {unknown} peer Host Peer, or a service proxy exposing its principal and signal.
 * @returns {number|undefined} Rejection status, or undefined for a live owner peer.
 */
function peerRejectionStatus(peer) {
  if (peer === null || typeof peer !== 'object') return 403
  const principal = peer.principal
  const kind = typeof principal === 'string' ? principal : principal?.kind
  if (kind !== 'owner') return 403
  if (peer.signal?.aborted === true) return 401
  return undefined
}

/**
 * 来源校验：只接受宿主自己的连接与自家客户端。
 *
 * 有连接服务时以它的判定为准：旧宿主用 requestRejection，DSH 0.3 起用 admit，
 * 且 Web 服务器交给路由处理器的已准入 peer 可直接复用。没有连接服务时退回到
 * 「对端回环 + Host 必为回环 + 非跨站 + 收窄 Origin」的保守判断。
 * @param {object} ctx 宿主上下文。
 * @param {object} req 请求。
 * @param {object} [admittedPeer] Web 服务器已准入的 Peer（DSH 0.3 起由处理器传入）。
 * @returns {number|undefined} 需要拒绝时的 HTTP 状态码；通过时是 undefined。
 */
export function rejectIfUntrusted(ctx, req, admittedPeer) {
  const connection = typeof ctx?.get === 'function' ? ctx.get('connection') : undefined
  if (typeof connection?.requestRejection === 'function') {
    const rejection = connection.requestRejection({ headers: req.headers ?? {} })
    if (typeof rejection === 'number') return rejection
    if (rejection && typeof rejection === 'object' && typeof rejection.status === 'number') return rejection.status
    return undefined
  }
  if (admittedPeer !== undefined) return peerRejectionStatus(admittedPeer)
  if (typeof connection?.admit === 'function') {
    let admission
    try {
      admission = connection.admit(req)
    } catch {
      return 503
    }
    if (admission === null || typeof admission !== 'object') return 403
    if (typeof admission.rejection === 'number') {
      const status = admission.rejection
      return status >= 400 && status <= 599 ? status : 403
    }
    if (admission.peer !== undefined) return peerRejectionStatus(admission.peer)
    return 403
  }
  const method = typeof req?.method === 'string' ? req.method.toUpperCase() : 'GET'
  const isWrite = method !== 'GET' && method !== 'HEAD'
  const remote = remoteAddressOf(req)
  if (remote !== '') {
    if (!isLoopbackAddress(remote)) return 403
  } else if (isWrite) {
    // 回退路径无法核实对端地址时，拒绝一切写端点（fail-closed）。
    return 403
  }
  if (headerValue(req.headers, 'sec-fetch-site').toLowerCase() === 'cross-site') return 403
  const host = headerValue(req.headers, 'host')
  if (host === '' || !isLoopbackHost(host)) return 403
  const origin = headerValue(req.headers, 'origin')
  if (isWrite && origin === '') return 403
  if (origin !== '' && !TRUSTED_APP_ORIGIN_RE.test(origin)) {
    try {
      const parsed = new URL(origin)
      if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || !isLoopbackHost(parsed.host)) {
        return 403
      }
    } catch {
      return 403
    }
  }
  return undefined
}

/**
 * 读一个 JSON 请求体。
 * @param {object} req 请求。
 * @returns {Promise<object>} 解析后的对象（空体是空对象）。
 */
export function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let total = 0
    let settled = false
    const fail = error => {
      if (settled) return
      settled = true
      reject(error)
    }
    req.on('data', chunk => {
      if (settled) return
      total += chunk.length
      if (total > MAX_BODY_BYTES) {
        const error = new Error('body_too_large')
        error.status = 413
        fail(error)
        req.pause?.()
        req.destroy?.()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (settled) return
      const raw = Buffer.concat(chunks).toString('utf8').trim()
      if (raw === '') {
        settled = true
        resolve({})
        return
      }
      try {
        const parsed = JSON.parse(raw)
        settled = true
        resolve(parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {})
      } catch {
        const error = new Error('invalid_json')
        error.status = 400
        fail(error)
      }
    })
    req.on('error', fail)
  })
}

/**
 * 回一个 JSON 响应。
 * @param {object} res 响应对象。
 * @param {number} statusCode HTTP 状态码。
 * @param {object} payload 响应体。
 */
export function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload)
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  })
  res.end(body)
}

/**
 * 创建一个滑窗限流器：窗口内最多放 `max` 次，超出即拒绝。
 *
 * 三个本机端点（测活 / 统计 / 审阅动作）共用这一个实现，避免各写一份后漂移。
 * 时间源可注入（`now`），便于离线测试；参数非法时退回只读端点的默认值。
 * @param {{windowMs?: number, max?: number, now?: () => number}} options 限流参数。
 * @returns {{take: () => boolean, retryAfterSeconds: () => number, reset: () => void}} 限流器：`take()` 放行返回 true。
 */
export function createRateLimiter(options = {}) {
  const windowMs = Number.isSafeInteger(options.windowMs) && options.windowMs > 0
    ? options.windowMs
    : READ_RATE_WINDOW_MS
  const max = Number.isSafeInteger(options.max) && options.max > 0
    ? options.max
    : READ_RATE_MAX_REQUESTS
  const now = typeof options.now === 'function' ? options.now : () => Date.now()
  const timestamps = []
  return {
    take() {
      const ts = now()
      while (timestamps.length > 0 && ts - timestamps[0] >= windowMs) {
        timestamps.shift()
      }
      if (timestamps.length >= max) return false
      timestamps.push(ts)
      return true
    },
    retryAfterSeconds() {
      if (timestamps.length === 0) return 1
      const remainingMs = Math.max(0, windowMs - (now() - timestamps[0]))
      return Math.max(1, Math.ceil(remainingMs / 1000))
    },
    reset() {
      timestamps.length = 0
    },
  }
}

/**
 * 回一个 429 限流响应（三个端点统一口径，附带标准 `Retry-After` 头）。
 * @param {object} res 响应对象。
 * @param {string} [reason] 细分原因（默认 `rate_limited`）。
 * @param {number} [retryAfterSeconds=1] 建议重试等待秒数。
 */
export function sendRateLimited(res, reason = 'rate_limited', retryAfterSeconds = 1) {
  const seconds = Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0
    ? Math.max(1, Math.ceil(retryAfterSeconds))
    : 1
  sendJson(res, 429, { ok: false, status: 'rate_limited', reason }, { 'Retry-After': String(seconds) })
}
