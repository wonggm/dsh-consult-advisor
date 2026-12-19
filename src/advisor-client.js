/**
 * 顾问路由调用（有界消费 + 结果校验）。
 *
 * 一次独立请求：不带工具、不带主会话上下文、不传 sessionId，
 * 只有一段固定 system 策略和一条无指令权的用户数据消息。
 */

import { sumDispatchUsage } from './batch-review.js'
import { buildAdvisorPolicy } from './policy.js'
import { createRouteObserver, evaluateRouteObservation } from './route-observer.js'
import { classifyFailure, failureText, httpStatusOf, isFallbackEligible, normalizeFallbackRoute, parseHttpStatus } from './failure.js'
import { isSameModel } from './config.js'
import { isPhaseTimeout } from './runtime.js'

/** 单次响应最多收集的字符数。 */
const MAX_COLLECTED_CHARS = 65536

// 每条顾问路线一旦拒绝过图片，本进程内后续请求直接发纯文本，避免每轮重复失败。
const imageRejectedRoutes = new WeakMap()

function rejectedImageRoutes(ctx) {
  const holder = ctx !== null && (typeof ctx === 'object' || typeof ctx === 'function') ? ctx : undefined
  if (holder === undefined) return undefined
  let routes = imageRejectedRoutes.get(holder)
  if (routes === undefined) {
    routes = new Set()
    imageRejectedRoutes.set(holder, routes)
  }
  return routes
}

function textOnlyRetryNote(imageCount) {
  return `\n\n[Note: ${imageCount} image(s) from the conversation were omitted because the advisor route rejected them.]`
}

function imageOffloadRetryNote(imageCount) {
  return `\n\n[Note: ${imageCount} oldest image(s) were omitted because this route's image budget was reached. Review the remaining text and images with that limit in mind.]`
}

// Adapters whose auxiliary path may re-dispatch below prepared.stream and whose
// native tool isolation is unattested. Config decides the contract explicitly,
// so adding a provider here does not silently reopen the boundary.
export const UNVERIFIED_ROUTE_CONTRACTS = Object.freeze(['allow-unverified'])

/**
 * 该路由是否由"可观测但可能重派发"的第三方适配器提供。
 *
 * 目前只有 dsh-agy-link 的 `antigravity`：它在 `prepared.stream` 之下仍可能
 * ACP→CLI 换路、effort 拒答重放、以及配额/鉴权失败时换账号重派发，并且自带
 * 原生工具（辅助调用强制 `--mode plan`，但只读工具未必被拒）。因此对它的
 * 单次派发与零工具只能"结构性收窄 + 事后观测强制"，不能靠信任。
 * @param {string} provider 顾问路由的 provider。
 * @returns {boolean} 是否需要按调用注入观测。
 */
export function isObservableRoute(provider) {
  return typeof provider === 'string' && provider.toLowerCase() === 'antigravity'
}

/**
 * 判断固定顾问路由在当前契约下是否必须拦下（零确认、零派发）。
 * @param {string} provider 顾问路由的 provider。
 * @param {string} routeContract 路由契约：`single-dispatch` 或 `allow-unverified`。
 * @param {string} [routeTransport] 顾问调用要用的传输（`cli` 表示按调用强制一次性 CLI）。
 * @returns {string|undefined} 拦截原因；undefined 表示放行。
 */
export function advisorRouteBlockReason(provider, routeContract, routeTransport = '') {
  if (routeContract === 'allow-unverified') return undefined
  if (!isObservableRoute(provider)) return undefined
  // 单次派发契约下必须按调用把传输钉成 cli：默认 acp 失败会自动换 cli，
  // 那就是同一次工具调用里的第二次派发。
  return routeTransport === 'cli' ? undefined : 'antigravity_requires_cli_transport'
}

/**
 * 把一个取消归类成状态码：阶段超时是 timeout，其余是 cancelled。
 * @param {AbortSignal} signal 取消信号。
 * @returns {string} 状态码。
 */
function abortStatus(signal) {
  return isPhaseTimeout(signal.reason) ? 'timeout' : 'cancelled'
}

/**
 * 读一个错误的稳定机器码（不含可能含上游原文的消息）。
 * @param {unknown} error 错误。
 * @returns {string|undefined} 错误码。
 */
/** 读取上游失败对象的 HTTP 状态码（兼容数字与数字字符串）。 */
function failureHttpStatus(failure) {
  return httpStatusOf(failure)
}

const EXPLICIT_IMAGE_UNSUPPORTED_CODES =
  /^(?:UNSUPPORTED_IMAGE|IMAGE_NOT_SUPPORTED|VISION_NOT_SUPPORTED|MULTIMODAL_NOT_SUPPORTED|UNSUPPORTED_MEDIA_TYPE|INVALID_IMAGE|INVALID_MODALITY|ATTACHMENT_CORRUPT|BAD_REQUEST|INVALID_REQUEST_ERROR|INVALID_ARGUMENT)$/i

function readStableCode(value) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value) ? value : undefined
}

function errorCode(error) {
  if (error !== null && typeof error === 'object') {
    return readStableCode(error.code)
      ?? readStableCode(error.error?.code)
      ?? readStableCode(error.cause?.code)
  }
  return undefined
}

/**
 * 从抛错对象提取用于失败分类的内部线索（不含向工具结果回显原文）。
 * 保证 prepareCall / prepared.stream / for-await 三条抛错出口均保留
 * 小写 code（如 `forbidden` / `invalid_api_key`）与 `message`（如 `unauthorized`），
 * 防止无状态码 4xx 穿透触发备用路由整包重发。
 */
function buildThrownFailure(error) {
  const code = errorCode(error)
  const rawOffload = error?.failure?.offloadImages ?? error?.offloadImages
  const offloadImages = Number.isSafeInteger(rawOffload) && rawOffload > 0 ? rawOffload : undefined
  const httpStatus = failureHttpStatus(error)
    ?? (error !== null && typeof error === 'object'
      ? failureHttpStatus(error.error) ?? failureHttpStatus(error.cause)
      : undefined)
  const rawMessage = error !== null && typeof error === 'object'
    ? (typeof error.message === 'string' && error.message.trim() !== ''
      ? error.message
      : (typeof error.error?.message === 'string' && error.error.message.trim() !== ''
        ? error.error.message
        : (typeof error.cause?.message === 'string' ? error.cause.message : '')))
    : (typeof error === 'string' ? error : '')
  const message = rawMessage.trim().slice(0, 512)
  const failure = (code !== undefined || message !== '' || httpStatus !== undefined)
    ? {
      ...(code === undefined ? {} : { code }),
      ...(message === '' ? {} : { message }),
      ...(httpStatus === undefined ? {} : { status: httpStatus }),
    }
    : undefined
  return { code, httpStatus, failure, ...(offloadImages === undefined ? {} : { offloadImages }) }
}

/**
 * 判断一次带图请求的失败是否可归因于图片附件被上游拒绝。
 * 必须具备明确 400 状态码或明确机器错误码，防止无状态码 401/403/普通错误误触发去图重发。
 * @param {object} result 首次调用结果。
 * @returns {boolean} 是否应降级纯文本重试一次。
 */
function isUnsupportedImageError(result) {
  if (!result || result.status !== 'unavailable') return false
  const status = parseHttpStatus(result.httpStatus) ?? failureHttpStatus(result.failure)
  if (status !== undefined && status !== 400) return false
  const codeCandidates = [result.code, result.failure?.code].filter(v => typeof v === 'string')
  const hasExplicitCode = codeCandidates.some(c => EXPLICIT_IMAGE_UNSUPPORTED_CODES.test(c.trim()))
  if (status !== 400 && !hasExplicitCode) return false
  const haystack = [
    result.reason,
    result.code,
    result.failure?.code,
    result.failure?.message,
  ].filter(v => typeof v === 'string').join(' ').toLowerCase()
  if (/(?:image|vision|multimodal|modality|input_image|image_url|attachment)/i.test(haystack)
    && /(?:unsupported|not support|invalid|cannot|does not accept|disallowed|400|bad_request|corrupt)/i.test(haystack)) {
    return true
  }
  return false
}

/**
 * 调用顾问路由并读完整个流。
 *
 * **降级路由重试在这一层做**，三个通道（工具 / 收尾审阅 / 巡检）因此共用同一套边界：
 *
 *   1. 只在用户**显式配置**了 `fallbackRoute` 时才换路，绝不「临时挑一条路由兜底」；
 *   2. 只重试一次，失败就照常报错；
 *   3. 只对限流 / 5xx / 路由不可用换路——超时、输出无法解析、被取消一律不换；
 *   4. 可观测路由（antigravity）**不换路**：那条路由的「单次派发」契约正是为了
 *      禁止多次派发，换路会绕过这个契约；
 *   5. 换路或去图是第二次外发，逐次确认开启时须另行确认。
 *      payloadBytes 只记最后一次提交给适配器的正文大小，不是多次派发的合计。
 *
 * 失败时结果带 `failureKind`（可判定类别）与 `failureText`（用户能看懂的一句话），
 * 见 `src/failure.js`。
 *
 * @param {object} ctx 宿主上下文（用到 ctx.llm）。
 * @param {{provider: string, model: string, reasoningEffort?: string, maxTokens: number, payloadText: string, images?: object[], signal: AbortSignal, routeContract?: string, routeTransport?: string, routeSandbox?: boolean, reviewProfile?: string, advisorMode?: string, fallbackRoute?: string}} request 请求参数。
 * @returns {Promise<{status: string, reason?: string, text?: string, usage?: object, observation?: object, imagesOmitted?: boolean, failureKind?: string, failureText?: string, fallbackUsed?: {provider: string, model: string}, fallbackTried?: {provider: string, model: string, reason: string}}>} 调用结果。
 */
const SEAL_CHUNK_ACK = 'Noted. Continuing with the rest of the transcript.'

export async function requestAdvisor(ctx, request) {
  const activity = request.activity
  activity?.onEvent('route-start')
  let payloadBytes = 0
  let dispatched = false
  // dispatched / usage 仅标记留给调用方记账的末次请求。汇总只看真正进入 stream 的尝试。
  const physicalAttempts = []
  const recordAttempt = ({ status, usage }) => {
    const attempt = { status, usage, payloadBytes, dispatched: true }
    physicalAttempts.push(attempt)
    return attempt
  }
  const reservations = []
  try {
    const result = await requestWithRetry(ctx, {
      ...request,
      onDispatch(text) {
        dispatched = true
        payloadBytes = Buffer.byteLength(text, 'utf8')
        request.onPhysicalDispatch?.()
      },
      settleBeforeRetry(raw) {
        if (dispatched) {
          const attempt = recordAttempt(raw)
          raw.reservation?.recordAttempt?.({
            ...attempt, route: `${request.provider}/${request.model}`, channel: activity?.snapshot?.()?.channel,
          })
          dispatched = false
          payloadBytes = 0
        }
        request.settleReservation?.(raw.reservation)
      },
      collectReservation(handle) { if (handle !== undefined) reservations.push(handle) },
    })
    activity?.finish(result)
    if (dispatched) recordAttempt(result)
    return {
      ...result, payloadBytes, reservations, dispatched, physicalAttempts,
      totalDispatches: physicalAttempts.length, totalUsage: sumDispatchUsage(physicalAttempts),
    }
  } catch (error) {
    activity?.finish({ status: request.signal?.aborted ? (isPhaseTimeout(request.signal.reason) ? 'timeout' : 'cancelled') : 'failed' })
    // 重试前确认或第二次派发抛错时，必须立刻释放已收集的预占，避免永久泄漏并发槽。
    for (const handle of reservations) request.settleReservation?.(handle)
    throw error
  }
}

async function requestWithRetry(ctx, request) {
  const imageCount = Array.isArray(request.images)
    ? request.images.filter(img => img !== null && typeof img === 'object' && img.type === 'image').length
    : 0
  const routeKey = `${request.provider}/${request.model}`
  const rejectedRoutes = rejectedImageRoutes(ctx)
  if (imageCount > 0 && rejectedRoutes?.has(routeKey) && !request.signal?.aborted) {
    const target = Object.freeze({
      ...request,
      images: Object.freeze([]),
      payloadText: `${request.payloadText}${textOnlyRetryNote(imageCount)}`,
      payloadMessages: undefined,
    })
    const blocked = await request.confirmRetry?.(target, `去图重发：本次不附图片（移除 ${imageCount} 张）。`)
    if (blocked) return blocked
    const retry = await dispatchOnce(ctx, target)
    request.collectReservation?.(retry.reservation)
    if (retry.status === 'ok') return { ...retry, imagesOmitted: true }
    return decorateFailure(retry)
  }
  const raw = await dispatchOnce(ctx, request)
  request.collectReservation?.(raw.reservation)
  // 宿主适配器在图片数量或字节数超限时，以稳定错误码告知还需移出多少张最旧的图片。
  // 顾问请求不经过主模型的恢复通道，因此这里去掉同一批最旧图片后重试一次。
  if (imageCount > 0 && raw.status === 'unavailable' && raw.code === 'IMAGE_OFFLOAD_REQUIRED'
    && Number.isSafeInteger(raw.offloadImages) && raw.offloadImages > 0 && !request.signal?.aborted) {
    const remaining = request.images.slice(raw.offloadImages)
    const omitted = imageCount - remaining.filter(img => img !== null && typeof img === 'object' && img.type === 'image').length
    if (omitted > 0) {
      request.settleBeforeRetry?.(raw)
      const target = Object.freeze({
        ...request,
        images: Object.freeze(remaining),
        payloadText: `${request.payloadText}${imageOffloadRetryNote(omitted)}`,
        payloadMessages: undefined,
      })
      const blocked = await request.confirmRetry?.(target, `图片超出路由上限：移除最早 ${omitted} 张后重发。`)
      if (blocked) return blocked
      const retry = await dispatchOnce(ctx, target)
      request.collectReservation?.(retry.reservation)
      if (retry.status === 'ok') return { ...retry, imagesOmitted: true, imagesOffloadedByRoute: omitted }
      return decorateFailure(retry)
    }
  }
  // 跨厂商兜底：若选中的顾问模型不支持图像输入（且未处于单次派发强约束的 antigravity 路由），
  // 自动剥离图片降级纯文本重试一次，避免顾问直接报错不可用。
  const observed = isObservableRoute(request.provider)
  const enforce = observed && request.routeContract !== 'allow-unverified'
  if (imageCount > 0 && !enforce && !request.signal?.aborted && isUnsupportedImageError(raw)) {
    rejectedRoutes?.add(routeKey)
    request.settleBeforeRetry(raw)
    const target = Object.freeze({
      ...request,
      images: Object.freeze([]),
      payloadText: `${request.payloadText}${textOnlyRetryNote(imageCount)}`,
      payloadMessages: undefined,
    })
    const blocked = await request.confirmRetry?.(target, `去图重发：本次不附图片（移除 ${imageCount} 张）。`)
    if (blocked) return blocked
    const retry = await dispatchOnce(ctx, target)
    request.collectReservation?.(retry.reservation)
    if (retry.status === 'ok') return { ...retry, imagesOmitted: true }
    return decorateFailure(retry)
  }

  // 先分类，再判降级：可降级与否取决于失败**类别**（限流 / 5xx / 路由不可用），
  // 不是错误文本。
  const result = decorateFailure(raw)
  const fallback = resolveFallback(request)
  if (fallback !== undefined && shouldFallback(result, fallback)) {
    // 先记实际消耗再释放预占，备用路由重新申请余额。
    request.settleBeforeRetry(raw)
    let targetFields = { ...request, ...fallback }
    let retryNotice = '切换备用路由，第二次发送。'
    let replannedMeta
    if (typeof request.replanForRoute === 'function') {
      const replanned = await request.replanForRoute(fallback)
      if (replanned?.blocked === true) {
        return decorateFailure({ status: 'blocked_content', reason: 'conversation_contains_sensitive_content' })
      }
      if (replanned?.insufficientCapacity === true) {
        return {
          ...result,
          fallbackTried: {
            provider: fallback.provider,
            model: fallback.model,
            reason: result.failureKind,
            failureKind: 'route_unavailable',
          },
        }
      }
      if (replanned && typeof replanned.payloadText === 'string') {
        targetFields = {
          ...targetFields,
          payloadText: replanned.payloadText,
          payloadMessages: Array.isArray(replanned.payloadMessages) ? replanned.payloadMessages : undefined,
          ...(Array.isArray(replanned.images) ? { images: replanned.images } : {}),
          ...(Array.isArray(replanned.deliveredEvidenceIds) ? { deliveredEvidenceIds: replanned.deliveredEvidenceIds } : {}),
          ...(typeof replanned.payloadTruncated === 'boolean' ? { payloadTruncated: replanned.payloadTruncated } : {}),
          ...(replanned.inputTruncation !== undefined ? { inputTruncation: replanned.inputTruncation } : { inputTruncation: undefined }),
          ...(replanned.coverage !== undefined ? { coverage: replanned.coverage } : {}),
          ...(Array.isArray(replanned.itemBreakdown) ? { itemBreakdown: replanned.itemBreakdown } : { itemBreakdown: undefined }),
          ...(typeof replanned.imagesMissing === 'boolean' ? { imagesMissing: replanned.imagesMissing } : {}),
          ...(Number.isSafeInteger(replanned.maxTokens) && replanned.maxTokens > 0 ? { maxTokens: replanned.maxTokens } : {}),
          ...(typeof replanned.maxOutputTokensSource === 'string' && replanned.maxOutputTokensSource !== ''
            ? { maxOutputTokensSource: replanned.maxOutputTokensSource }
            : {}),
        }
        replannedMeta = {
          payloadText: targetFields.payloadText,
          ...(Array.isArray(targetFields.deliveredEvidenceIds) ? { deliveredEvidenceIds: targetFields.deliveredEvidenceIds } : {}),
          payloadTruncated: targetFields.payloadTruncated,
          inputTruncation: targetFields.inputTruncation,
          coverage: targetFields.coverage,
          imagesMissing: targetFields.imagesMissing,
          ...(Number.isSafeInteger(targetFields.maxTokens) && targetFields.maxTokens > 0 ? { maxTokens: targetFields.maxTokens } : {}),
          ...(typeof targetFields.maxOutputTokensSource === 'string' && targetFields.maxOutputTokensSource !== ''
            ? { maxOutputTokensSource: targetFields.maxOutputTokensSource }
            : {}),
        }
        if (replanned.resized === true) {
          retryNotice = '切换备用路由（目标模型窗口更小，已重新裁剪），第二次发送。'
        }
      }
    }
    const target = Object.freeze(targetFields)
    const blocked = await request.confirmRetry?.(target, retryNotice)
    if (blocked) return blocked
    const retry = await dispatchOnce(ctx, target)
    request.collectReservation?.(retry.reservation)
    if (retry.status === 'ok') {
      return {
        ...retry,
        fallbackUsed: { provider: fallback.provider, model: fallback.model },
        ...(replannedMeta !== undefined ? { effectiveRequest: replannedMeta } : {}),
      }
    }
    // 备用路由也失败：**报主路由的类别**（它解释了为什么会发生这次切换，
    // 也是用户自己配的那条路由），备用路由自己的类别单列在 fallbackTried 里。
    const fallbackFailure = decorateFailure(retry)
    return {
      ...fallbackFailure,
      failureKind: result.failureKind,
      failureText: result.failureText,
      fallbackTried: {
        provider: fallback.provider,
        model: fallback.model,
        reason: result.failureKind,
        failureKind: fallbackFailure.failureKind,
      },
    }
  }
  return result
}

/**
 * 解析出这次请求允许的降级路由（不可观测路由才允许）。
 * @param {object} request 请求参数。
 * @returns {{provider: string, model: string}|undefined} 降级路由。
 */
function resolveFallback(request) {
  const fallback = normalizeFallbackRoute(request?.fallbackRoute)
  if (fallback === undefined) return undefined
  // 可观测路由（antigravity）的「单次派发」契约禁止多次派发：换路会绕过它。
  if (isObservableRoute(request.provider) || isObservableRoute(fallback.provider)) return undefined
  if (isSameModel(request, fallback) || isSameModel(request.mainModel, fallback)) return undefined
  return fallback
}

/**
 * 判断一次失败是否值得换一条路由重试。
 * @param {object} response 顾问调用结果（带 failureKind）。
 * @param {{provider: string, model: string}|undefined} fallback 降级路由。
 * @returns {boolean} 是否应当降级重试。
 */
function shouldFallback(response, fallback) {
  if (response?.status !== 'unavailable') return false
  if (fallback === undefined) return false
  const status = parseHttpStatus(response.httpStatus) ?? failureHttpStatus(response.failure)
  // 4xx 表示请求/凭据/权限问题，只有明确的 429 限流允许换路。
  if (Number.isInteger(status) && status >= 400 && status < 500 && status !== 429) return false
  const kind = typeof response.failureKind === 'string' ? response.failureKind : ''
  if (kind === '') return false
  return isFallbackEligible(kind)
}

function decorateFailure(result) {
  if (result.status === 'ok') return result
  const kind = classifyFailure({
    status: result.status,
    reason: result.reason,
    code: result.code,
    httpStatus: failureHttpStatus(result.failure) ?? parseHttpStatus(result.httpStatus),
    failure: result.failure,
  })
  return {
    ...result,
    failureKind: kind,
    failureText: failureText(kind),
  }
}

async function dispatchOnce(ctx, request) {
  const {
    provider, model, maxTokens, payloadText, signal,
    routeContract, routeTransport,
  } = request
  // 不发请求的路径先走完：这些情况不该占任何额度。
  const routeBlock = advisorRouteBlockReason(provider, routeContract, routeTransport)
  if (routeBlock) return { status: 'unavailable', reason: routeBlock }
  if (signal.aborted) return { status: abortStatus(signal) }
  if (isSameModel(request.mainModel, request)) return { status: 'not_applicable', reason: 'same_model_as_main' }
  const blocked = request.guard?.(request)
  if (blocked) return blocked
  // 发送前**同步**检查并占用（B4）：并发名额与预算额度在这一次调用里一起占住，
  // 中间没有 await，所以两个通道同时走到这里也只有一个能占到最后一席。
  const reservation = request.reserve?.({
    bytes: Buffer.byteLength(typeof payloadText === 'string' ? payloadText : '', 'utf8'),
    maxTokens,
  })
  if (reservation !== undefined && reservation.ok !== true) {
    return { status: 'unavailable', reason: reservation.reason ?? 'budget_exceeded', scope: reservation.scope }
  }
  const handle = reservation?.handle
  try {
    // 流中断、契约校验失败等早退同样保留最后上报的用量。
    let usage
    const response = await dispatchBody(ctx, request, handle, value => { usage = value })
    const result = usage === undefined ? response : { ...response, usage }
    // 句柄随结果交回调用方：结算要等实际用量记完，不能在这里释放。
    return handle === undefined ? result : { ...result, reservation: handle }
  } catch (error) {
    // 异常路径：调用方拿不到句柄，这里立刻结算，免得预占永久卡住额度。
    request.settleReservation?.(handle)
    throw error
  }
}

async function dispatchBody(ctx, request, reservationHandle, onUsage) {
  const activity = request.activity
  const {
    provider, model, reasoningEffort, maxTokens, payloadText, payloadMessages, images, signal,
    routeContract, routeTransport, routeSandbox, reviewProfile, advisorMode,
    advisorSessionId,
  } = request
  const observed = isObservableRoute(provider)
  const enforce = observed && routeContract !== 'allow-unverified'
  const observer = observed ? createRouteObserver() : undefined
  /** 契约越界时返回的结果（整份顾问输出作废）。 */
  const contractViolation = streamCompleted => {
    if (!enforce || signal.aborted) return undefined
    const snapshot = observer.snapshot()
    const verdict = evaluateRouteObservation(snapshot, { streamCompleted })
    return verdict.ok ? undefined : { status: verdict.status, reason: verdict.reason, observation: snapshot }
  }
  let prepared
  try {
    prepared = await ctx.llm.prepareCall({
      provider,
      model,
      maxTokens,
      ...(reasoningEffort === undefined || reasoningEffort === '' ? {} : { reasoningEffort }),
    }, signal)
  } catch (error) {
    if (signal.aborted) return { status: abortStatus(signal) }
    // 只向外部带出稳定错误码；failure.message 仅留给内部 classifyFailure/isUnsupportedImageError 判定，
    // tool.js 不会把 failure 原文透出到工具结果。
    const thrown = buildThrownFailure(error)
    return {
      status: 'unavailable',
      reason: thrown.code === undefined ? 'route_unavailable' : `route_unavailable:${thrown.code}`,
      ...thrown.code === undefined ? {} : { code: thrown.code },
      ...thrown.httpStatus === undefined ? {} : { httpStatus: thrown.httpStatus },
      ...thrown.offloadImages === undefined ? {} : { offloadImages: thrown.offloadImages },
      ...thrown.failure === undefined ? {} : { failure: thrown.failure },
    }
  }

  if (signal.aborted) return { status: abortStatus(signal) }
  const stale = request.guard?.(request)
  if (stale) return stale
  if ((prepared.config?.provider !== undefined && prepared.config.provider !== provider)
    || (prepared.config?.model !== undefined && prepared.config.model !== model)) {
    return { status: 'stale', reason: 'prepared_route_changed' }
  }
  // 带冻结前缀时，旧正文按原条消息原样重发，只把新内容追加为一条新消息。
  const messageTexts = Array.isArray(payloadMessages) && payloadMessages.length > 0 ? payloadMessages : [payloadText]
  // 网关按「消息边界」复用缓存：相邻两条 user 消息会被合并，前缀就对不上。
  // 每段旧正文原样留住，段与段之间插一条逐字相同的短 assistant 回合，前缀才能逐条命中。
  const messagesForRequest = []
  messageTexts.forEach((text, index) => {
    if (index > 0) messagesForRequest.push({ role: 'assistant', id: `advisor-seal-ack-${index}`, source: { kind: 'model', provider, model }, content: [{ type: 'text', text: SEAL_CHUNK_ACK }] })
    const content = [{ type: 'text', text }]
    if (index === messageTexts.length - 1 && Array.isArray(images)) {
      for (const image of images) {
        if (image !== null && typeof image === 'object' && image.type === 'image') {
          content.push(image)
        }
      }
    }
    messagesForRequest.push({ role: 'user', content })
  })
  const streamAbort = new AbortController()
  const onCallerAbort = () => {
    streamAbort.abort(signal.reason)
  }
  if (signal?.aborted) {
    streamAbort.abort(signal.reason)
  } else if (typeof signal?.addEventListener === 'function') {
    signal.addEventListener('abort', onCallerAbort, { once: true })
  }
  const detachCallerAbort = () => {
    if (typeof signal?.removeEventListener === 'function') {
      signal.removeEventListener('abort', onCallerAbort)
    }
  }

  let stream
  try {
    request.onDispatch(payloadText)
    stream = prepared.stream({
      ...prepared.config,
      system: request.system ?? buildAdvisorPolicy(reviewProfile, advisorMode),
      messages: messagesForRequest,
      tools: [],
      ...(typeof advisorSessionId === 'string' && advisorSessionId !== '' ? { sessionId: advisorSessionId } : {}),
      signal: streamAbort.signal,
      // 以下三项只对 antigravity 适配器有意义；其它适配器不传未知字段。
      ...observed ? { agyOnEvent: event => { observer.onEvent(event); activity?.onEvent('agy'); request.renewReservation?.(reservationHandle) } } : {},
      ...observed && routeTransport === 'cli' ? { agyTransport: 'cli' } : {},
      ...observed && routeSandbox === true ? { agySandbox: true } : {},
    })
  } catch (error) {
    detachCallerAbort()
    if (signal.aborted) return { status: abortStatus(signal) }
    const thrown = buildThrownFailure(error)
    return {
      status: 'unavailable',
      reason: 'dispatch_failed',
      ...thrown.code === undefined ? {} : { code: thrown.code },
      ...thrown.httpStatus === undefined ? {} : { httpStatus: thrown.httpStatus },
      ...thrown.offloadImages === undefined ? {} : { offloadImages: thrown.offloadImages },
      ...thrown.failure === undefined ? {} : { failure: thrown.failure },
    }
  }

  const maxCollectedChars = Number.isSafeInteger(request.maxCollectedChars) && request.maxCollectedChars >= MAX_COLLECTED_CHARS
    ? request.maxCollectedChars
    : MAX_COLLECTED_CHARS
  const byIndex = new Map()
  let usage
  let finish
  let sawToolCall = false
  let overflow = false
  let collected = 0
  let streamError

  try {
    for await (const chunk of stream) {
      activity?.onEvent(chunk)
      request.renewReservation?.(reservationHandle)
      // 所有文本块共享上限；已有增量的块不再重复收录整块终值。
      if (chunk.type === 'text-delta' || (chunk.type === 'block-end'
        && chunk.block?.type === 'text' && !byIndex.has(chunk.index))) {
        const delta = chunk.type === 'text-delta' ? chunk.text : chunk.block.text
        if (!delta) continue
        const room = maxCollectedChars - collected
        if (room > 0) byIndex.set(chunk.index, (byIndex.get(chunk.index) ?? '') + delta.slice(0, room))
        if (delta.length > room) {
          overflow = true
          collected = maxCollectedChars
          // 主动中止上游流，避免适配器未在 iterator.return() 时停流导致后台持续计费。
          streamAbort.abort('collection_limit')
          break
        }
        collected += delta.length
        continue
      }
      if (chunk.type === 'tool-call-start' || chunk.type === 'tool-call-delta'
        || (chunk.type === 'block-start' && chunk.block?.type === 'tool-call')) {
        sawToolCall = true
        streamAbort.abort('advisor_emitted_tool_call')
        break
      }
      if (chunk.type === 'block-end') {
        const block = chunk.block
        if (block?.type === 'tool-call') {
          sawToolCall = true
          streamAbort.abort('advisor_emitted_tool_call')
          break
        }
        continue
      }
      if (chunk.type === 'usage') {
        usage = chunk.usage
        onUsage(usage)
        continue
      }
      if (chunk.type === 'finish') {
        finish = chunk.reason ?? undefined
        break
      }
    }
  } catch (error) {
    // 已派发的调用被取消时，用量照记：请求确实发出去了，token 确实花了。
    if (signal.aborted) {
      return {
        status: abortStatus(signal),
        generationIntegrity: 'aborted',
        collectionIntegrity: collected > 0 ? 'partial' : 'empty',
        ...usage === undefined ? {} : { usage },
      }
    }
    // 内部主动 abort（collection_limit / sawToolCall）触发的流中断不按上游失败处理，交由下方终态分支结算。
    if (!overflow && !sawToolCall) {
      streamError = error
    }
  } finally {
    detachCallerAbort()
  }

  if (signal.aborted) {
    return {
      status: abortStatus(signal),
      generationIntegrity: 'aborted',
      collectionIntegrity: collected > 0 ? 'partial' : 'empty',
      ...usage === undefined ? {} : { usage },
    }
  }
  const observation = observer?.snapshot()
  const text = [...byIndex.entries()].sort((a, b) => a[0] - b[0]).map(entry => entry[1]).join('')
  const hasText = text.trim().length > 0

  if (streamError !== undefined) {
    // 只要将保留已收正文以 status='ok' 交付，单次派发观测契约必须按完成态校验（要求 attempts >= 1），
    // 防止零观测非正常终态绕过 antigravity 契约；空正文错误仍走 contractViolation(false) 保留原错误码。
    const violation = contractViolation(hasText)
    if (violation !== undefined) {
      return {
        ...violation,
        generationIntegrity: 'invalid',
        collectionIntegrity: hasText ? 'partial' : 'empty',
      }
    }
    const thrown = buildThrownFailure(streamError)
    if (hasText) {
      return {
        status: 'ok',
        text,
        incompleteOutput: true,
        outputIncompleteReason: 'stream_failed',
        generationIntegrity: 'error',
        collectionIntegrity: 'partial',
        collectedChars: collected,
        maxCollectedChars,
        ...(Number.isSafeInteger(maxTokens) && maxTokens > 0 ? { maxOutputTokens: maxTokens } : {}),
        ...thrown.code === undefined ? {} : { code: thrown.code },
        ...thrown.httpStatus === undefined ? {} : { httpStatus: thrown.httpStatus },
        ...thrown.offloadImages === undefined ? {} : { offloadImages: thrown.offloadImages },
        ...thrown.failure === undefined ? {} : { failure: thrown.failure },
        ...usage === undefined ? {} : { usage },
        ...observation === undefined ? {} : { observation },
      }
    }
    return {
      status: 'unavailable',
      reason: 'stream_failed',
      generationIntegrity: 'error',
      collectionIntegrity: 'empty',
      ...(Number.isSafeInteger(maxTokens) && maxTokens > 0 ? { maxOutputTokens: maxTokens } : {}),
      ...thrown.code === undefined ? {} : { code: thrown.code },
      ...thrown.httpStatus === undefined ? {} : { httpStatus: thrown.httpStatus },
      ...thrown.offloadImages === undefined ? {} : { offloadImages: thrown.offloadImages },
      ...thrown.failure === undefined ? {} : { failure: thrown.failure },
    }
  }

  const isMaxTokensFinish = finish?.kind === 'max-tokens'
    || finish?.kind === 'max_tokens'
    || finish?.kind === 'length'
    || finish?.kind === 'incomplete'
  const limit = overflow ? 'response_too_large' : isMaxTokensFinish ? 'max_tokens' : undefined
  const usable = limit !== undefined && hasText
  const willDeliverText = !sawToolCall
    && finish?.kind !== 'tool-calls'
    && finish?.kind !== 'aborted'
    && (finish?.kind === 'stop' || hasText)
  const violation = contractViolation(willDeliverText)
  if (violation !== undefined) {
    return {
      ...violation,
      generationIntegrity: 'invalid',
      collectionIntegrity: overflow ? 'truncated' : (hasText ? 'partial' : 'empty'),
    }
  }

  if (sawToolCall || finish?.kind === 'tool-calls') {
    return {
      status: 'invalid_output',
      reason: 'advisor_emitted_tool_call',
      generationIntegrity: 'invalid',
      collectionIntegrity: hasText ? 'partial' : 'empty',
    }
  }
  if (limit && !usable) {
    return {
      status: 'truncated',
      reason: limit,
      truncationReason: overflow ? 'collection_limit' : 'max_tokens',
      generationIntegrity: overflow ? 'unknown' : 'truncated',
      collectionIntegrity: overflow ? 'truncated' : 'empty',
      collectedChars: collected,
      maxCollectedChars,
      ...(Number.isSafeInteger(maxTokens) && maxTokens > 0 ? { maxOutputTokens: maxTokens } : {}),
      ...usage === undefined ? {} : { usage },
    }
  }
  if (!overflow && finish === undefined) {
    if (hasText) {
      return {
        status: 'ok',
        text,
        incompleteOutput: true,
        outputIncompleteReason: 'no_terminal_state',
        generationIntegrity: 'unknown',
        collectionIntegrity: 'partial',
        collectedChars: collected,
        maxCollectedChars,
        ...(Number.isSafeInteger(maxTokens) && maxTokens > 0 ? { maxOutputTokens: maxTokens } : {}),
        ...usage === undefined ? {} : { usage },
        ...observation === undefined ? {} : { observation },
      }
    }
    return {
      status: 'unavailable',
      reason: 'no_terminal_state',
      generationIntegrity: 'unknown',
      collectionIntegrity: 'empty',
      ...(Number.isSafeInteger(maxTokens) && maxTokens > 0 ? { maxOutputTokens: maxTokens } : {}),
      ...usage === undefined ? {} : { usage },
    }
  }
  if (finish?.kind === 'aborted') {
    const status = abortStatus(signal)
    return {
      status,
      generationIntegrity: 'aborted',
      collectionIntegrity: hasText ? 'partial' : 'empty',
      ...usage === undefined ? {} : { usage },
    }
  }
  if (finish?.kind === 'error') {
    if (hasText) {
      return {
        status: 'ok',
        text,
        incompleteOutput: true,
        outputIncompleteReason: 'provider_error',
        generationIntegrity: 'error',
        collectionIntegrity: 'partial',
        collectedChars: collected,
        maxCollectedChars,
        ...(Number.isSafeInteger(maxTokens) && maxTokens > 0 ? { maxOutputTokens: maxTokens } : {}),
        ...usage === undefined ? {} : { usage },
        ...finish.failure === undefined ? {} : { failure: finish.failure },
        ...failureHttpStatus(finish.failure) === undefined ? {} : { httpStatus: failureHttpStatus(finish.failure) },
        ...observation === undefined ? {} : { observation },
      }
    }
    return {
      status: 'unavailable',
      reason: 'provider_error',
      generationIntegrity: 'error',
      collectionIntegrity: 'empty',
      ...(Number.isSafeInteger(maxTokens) && maxTokens > 0 ? { maxOutputTokens: maxTokens } : {}),
      ...usage === undefined ? {} : { usage },
      ...finish.failure === undefined ? {} : { failure: finish.failure },
      ...failureHttpStatus(finish.failure) === undefined ? {} : { httpStatus: failureHttpStatus(finish.failure) },
      ...observation === undefined ? {} : { observation },
    }
  }
  if (!limit && finish?.kind !== 'stop') {
    if (hasText) {
      return {
        status: 'ok',
        text,
        incompleteOutput: true,
        outputIncompleteReason: 'unexpected_finish',
        generationIntegrity: 'unknown',
        collectionIntegrity: 'partial',
        collectedChars: collected,
        maxCollectedChars,
        ...(Number.isSafeInteger(maxTokens) && maxTokens > 0 ? { maxOutputTokens: maxTokens } : {}),
        ...usage === undefined ? {} : { usage },
        ...observation === undefined ? {} : { observation },
      }
    }
    return {
      status: 'unavailable',
      reason: 'unexpected_finish',
      generationIntegrity: 'unknown',
      collectionIntegrity: 'empty',
      ...(Number.isSafeInteger(maxTokens) && maxTokens > 0 ? { maxOutputTokens: maxTokens } : {}),
      ...usage === undefined ? {} : { usage },
    }
  }

  return {
    status: 'ok',
    text,
    generationIntegrity: overflow ? 'unknown' : (limit ? 'truncated' : 'complete'),
    collectionIntegrity: overflow ? 'truncated' : 'complete',
    ...(Number.isSafeInteger(maxTokens) && maxTokens > 0 ? { maxOutputTokens: maxTokens } : {}),
    ...(limit ? {
      truncated: true,
      truncationReason: overflow ? 'collection_limit' : 'max_tokens',
      collectedChars: collected,
      maxCollectedChars,
    } : {}),
    ...usage === undefined ? {} : { usage },
    ...observation === undefined ? {} : { observation },
  }
}
