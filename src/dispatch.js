import { buildAdvisorPolicy } from './policy.js'
import { isSameModel } from './config.js'
import { payloadHash, requestConsent } from './consent.js'
import { buildCoverageSummary } from './evidence-inventory.js'
import { applyEditedPayload } from './outbound.js'
import { makePhaseSignal } from './runtime.js'

// 只复制和冻结外发数据，不冻结宿主持有的会话对象。
function snapshot(value) {
  if (!value || typeof value !== 'object') return value
  if (Array.isArray(value)) return Object.freeze(value.map(snapshot))
  return Object.freeze(Object.fromEntries(Object.entries(value).map(([k, v]) => [k, snapshot(v)])))
}

const fingerprint = pack => payloadHash(JSON.stringify([
  pack.payloadText,
  pack.payloadMessages,
  pack.batchPlan && [
    pack.batchPlan.planVersion, pack.batchPlan.plannedBatches, pack.batchPlan.plannedCalls,
    pack.batchPlan.maxRetries, pack.batchPlan.worstCaseDispatches,
    Array.isArray(pack.batchPlan.batches)
      ? pack.batchPlan.batches.map(b => [b.batchIndex, b.batchCount, b.payloadText])
      : undefined,
  ],
  pack.images, pack.imagesDropped, pack.imagesMissing, pack.payloadTruncated,
]))

/**
 * 派发口径的配置键：确认、派发、返回后复验都按这一份比。
 * 少一个键就等于漏判一种「实际设置变了」，所以它只增不减。
 */
export const DISPATCH_SCOPE_KEYS = Object.freeze([
  'enabled', 'strategy', 'confirmBeforeSend', 'fallbackRoute', 'reviewProfile',
  'routeContract', 'routeTransport', 'routeSandbox', 'privacyTier', 'secretPolicy', 'redactBeforeSend',
  'contextMode', 'contextModeExplicit', 'contextStrategy', 'contextStrategyExplicit',
  'multiBatchEnabled', 'maxBatchesPerReview', 'maxChunkRetries', 'modelContextWindow',
  'outboundImagesEnabled', 'maxOutboundImages',
  'maxOutboundImageBytes', 'maxConversationBytes', 'maxConversationBytesExplicit', 'maxOutputTokens', 'maxOutputTokensExplicit', 'maxResponseBytes', 'reasoningEffort',
  'requireOwnerSource', 'finalReview', 'finalReviewProactiveFallback',
])

/**
 * 把当前配置压成一份可比较的口径指纹（策略 / 路由契约 / 隐私档位 / 总开关都在里面）。
 * @param {object} config 归一化配置。
 * @returns {string} 指纹。
 */
export function scopeFingerprint(config) {
  return JSON.stringify(DISPATCH_SCOPE_KEYS.map(key => config?.[key]))
}

/**
 * 用户**明确不发**的确认原因。
 *
 * 只有这两种算「用户的选择」：在确认卡上选了「不发送」，或者改用手输文字代替选项。
 * `no_answer`（卡片没被回答）、`no_answerer`（宿主根本没有确认入口）都不是用户决定——
 * 把它们当成「用户不发」会让自动通道在一个用户根本没表态的任务里静默停摆。
 */
export const USER_DECLINE_REASONS = Object.freeze(['not_selected', 'custom_answer'])

/**
 * 这次派发是不是被用户明确拒绝。
 * @param {string|undefined} status `prepareDispatch` 给出的状态。
 * @param {string|undefined} reason 确认结果里的原因码。
 * @returns {boolean} 是否为用户明确不发。
 */
export function isUserDeclined(status, reason) {
  return status === 'not_confirmed' && USER_DECLINE_REASONS.includes(reason)
}

/** 首发与改稿共用确认时限；换路和去图重试受剩余请求时限约束。 */
export async function prepareDispatch(ctx, options) {
  const { agent, config, readConfig, route, readRoute, mainModel, outbound, rebuild, signal,
    versionCheck, reserve, settleReservation, renewReservation, activity, replanForRoute,
    batchPlan, maxOutputTokens,
    advisorSessionId,
    requireConfirm = false, confirmNotice = '', confirmationTimeoutMs,
    reviewProfile = config.reviewProfile, advisorMode = 'silent-review' } = options
  const { provider, model } = route
  const scope = DISPATCH_SCOPE_KEYS.map(key => config[key])
  // 即使只分出一批证据，仍有一次综合；按计划本身强制确认，普通单包不受影响。
  const mustConfirm = config.confirmBeforeSend === true || requireConfirm === true || batchPlan?.feasible === true
  const original = mustConfirm ? fingerprint({ ...outbound, batchPlan }) : undefined
  const guard = target => {
    // 任务版本（轮号 / 人工代次 / 策略 epoch）与实际设置先过通道守卫：
    // 派发前最后一次机会作废这次介入，旧建议零送达。
    const superseded = versionCheck?.()
    if (superseded) return superseded
    const current = readConfig()
    const live = readRoute(current)
    if (!live || live.enabled === false || live.provider !== provider || live.model !== model
      || DISPATCH_SCOPE_KEYS.some((key, i) => current[key] !== scope[i])) {
      return { status: 'stale', reason: 'dispatch_scope_changed' }
    }
    if (isSameModel(mainModel, target) || isSameModel(agent.model?.current?.(), target)) {
      return { status: 'not_applicable', reason: 'same_model_as_main' }
    }
  }
  const verify = async (target, active) => {
    if (active.aborted) return { status: 'cancelled' }
    if (original !== undefined) {
      let again
      try { again = await rebuild(active) } catch {
        return active.aborted ? { status: 'cancelled' } : { status: 'unavailable', reason: 'session_observation_failed' }
      }
      if (again.blocked) return { status: 'blocked_content', reason: 'conversation_contains_sensitive_content' }
      if (fingerprint(again) !== original) return { status: 'stale', reason: 'conversation_changed_after_confirmation' }
    }
    return guard(target)
  }
  const ask = (target, active, notice = '', readOnly = false, { singleTarget = false } = {}) => {
    // 批次合并预览仅用于首发确认；换路/去图重试（confirmRetry）必须原样展示本次 target 的实际载荷与字节。
    const isMultiBatch = !singleTarget
      && !target.edited
      && batchPlan?.feasible === true
      && Array.isArray(batchPlan.batches)
      && batchPlan.batches.length > 0
    const batchBytes = isMultiBatch ? batchPlan.batches.map(b => b.payloadBytes) : undefined
    const previewText = isMultiBatch
      ? batchPlan.batches.map(b => `[Batch ${b.batchIndex + 1}/${b.batchCount} · ${b.payloadBytes} bytes]\n${b.payloadText}`).join('\n\n---\n\n')
      : target.payloadText
    const bytes = isMultiBatch
      ? batchBytes.reduce((s, b) => s + b, 0)
      : Buffer.byteLength(target.payloadText, 'utf8')
    const effectiveBreakdown = isMultiBatch
      ? (Array.isArray(batchPlan.itemBreakdown) ? batchPlan.itemBreakdown : undefined)
      : (singleTarget || target.edited
        ? (Array.isArray(target.itemBreakdown) ? target.itemBreakdown : undefined)
        : (Array.isArray(outbound.itemBreakdown) ? outbound.itemBreakdown : undefined))
    return requestConsent(ctx, {
      agent, signal: active, notice, readOnly,
      system: target.system, previewText,
      route: {
        provider: target.provider, model: target.model, bytes,
        imageCount: target.images.length, imagesDropped: outbound.imagesDropped,
        imageHashes: target.images.map(img => payloadHash(JSON.stringify(img))),
        ...(effectiveBreakdown ? { itemBreakdown: effectiveBreakdown } : {}),
        ...(isMultiBatch ? {
          batchCount: batchPlan.plannedBatches,
          batchBytes,
          worstCaseDispatches: batchPlan.worstCaseDispatches,
        } : {}),
      },
    })
  }
  const declined = ({ reason }) => ({ reason, status: reason === 'confirmation_timeout'
    ? 'timeout' : reason === 'cancelled' ? 'cancelled' : 'not_confirmed' })
  const confirmRetry = async (target, notice) => {
    const blocked = guard(target)
    if (blocked || target.signal.aborted) return blocked ?? { status: 'cancelled' }
    if (original === undefined) return
    // 把重试确认指纹严格绑定到本次实际派发的 target（单批 / 综合 / 换路重裁正文），防止预览与实际派发不同源。
    const retryHashOf = t => payloadHash(JSON.stringify([
      t.provider, t.model, t.system, t.payloadText, t.payloadMessages, t.images,
    ]))
    const approvedHash = retryHashOf(target)
    const answer = await ask(target, target.signal, notice, true, { singleTarget: true })
    if (!answer.confirmed) return declined(answer)
    if (retryHashOf(target) !== approvedHash) {
      return { status: 'stale', reason: 'retry_payload_changed_after_confirmation' }
    }
    return verify(target, target.signal)
  }
  const deliveredEvidenceIds = Object.freeze(
    (Array.isArray(outbound?.trim?.messages) ? outbound.trim.messages : [])
      .map(message => message?.evidenceId)
      .filter(id => typeof id === 'string' && id !== ''),
  )
  const effectiveMaxCollectedChars = Number.isSafeInteger(config.maxResponseBytes) && config.maxResponseBytes > 32768
    ? config.maxResponseBytes * 2
    : undefined
  let request = Object.freeze({
    provider, model, mainModel, guard, confirmRetry,
    // 物理派发的同步预占、在途续期与兜底结算（B4）：由调用方按会话提供，
    // 每次派发（含换路重试）各占一条，句柄随结果交回调用方。
    reserve, settleReservation, renewReservation, activity,
    ...(typeof replanForRoute === 'function' ? { replanForRoute } : {}),
    system: buildAdvisorPolicy(reviewProfile, advisorMode),
    // 顾问请求沿用会话本身的键：同一会话的调用粘在同一个推理节点上（路由按会话键粘性路由时生效）。
    ...(typeof advisorSessionId === 'string' && advisorSessionId !== '' ? { advisorSessionId } : {}),
    routeContract: config.routeContract, routeTransport: config.routeTransport,
    routeSandbox: config.routeSandbox, reasoningEffort: config.reasoningEffort,
    maxTokens: Number.isSafeInteger(maxOutputTokens) && maxOutputTokens > 0 ? maxOutputTokens : config.maxOutputTokens,
    ...(effectiveMaxCollectedChars !== undefined ? { maxCollectedChars: effectiveMaxCollectedChars } : {}),
    fallbackRoute: config.fallbackRoute,
    payloadText: outbound.payloadText, images: snapshot(outbound.images),
    ...(Array.isArray(outbound.payloadMessages) ? { payloadMessages: Object.freeze([...outbound.payloadMessages]) } : {}),
    deliveredEvidenceIds,
    payloadTruncated: outbound.payloadTruncated,
    ...(outbound.inputTruncation !== undefined ? { inputTruncation: outbound.inputTruncation } : {}),
    ...(outbound.coverage !== undefined ? { coverage: outbound.coverage } : {}),
    edited: false,
    imagesMissing: outbound.imagesDropped > 0 || outbound.imagesMissing === true,
  })
  const blocked = guard(request)
  if (blocked) return blocked
  if (original === undefined) return { request }
  const effectiveConfirmTimeoutMs = Number.isFinite(confirmationTimeoutMs) && confirmationTimeoutMs > 0
    ? confirmationTimeoutMs
    : (config.confirmationTimeoutMs ?? 120000)
  const window = makePhaseSignal([signal], effectiveConfirmTimeoutMs, 'confirmation')
  try {
    const answer = await ask(request, window.signal, confirmNotice, false)
    if (!answer.confirmed) return declined(answer)
    if (answer.editedText) {
      // 保留协议必需尾注（如 audit 的 stage / contract 槽位），避免改稿截断把契约一起切掉。
      const requiredTail = Array.isArray(outbound.slots)
        ? outbound.slots
          .filter(slot => slot?.name === 'stage' || slot?.name === 'contract')
          .map(slot => slot.text)
        : []
      const effectiveEditBudget = Number.isSafeInteger(outbound?.budgetPlan?.effectiveConversationBytes)
        && outbound.budgetPlan.effectiveConversationBytes > 0
        ? config.maxConversationBytesExplicit === false
          ? outbound.budgetPlan.effectiveConversationBytes
          : Math.min(config.maxConversationBytes, outbound.budgetPlan.effectiveConversationBytes)
        : config.maxConversationBytes
      const edited = applyEditedPayload(answer.editedText, {
        ...config,
        maxConversationBytes: effectiveEditBudget,
        requiredTail,
      })
      if (edited.blocked) return { status: 'blocked_content', reason: 'edited_payload_contains_sensitive_content' }
      const editedTruncation = edited.truncated
        ? Object.freeze({
          causes: Object.freeze(['edited_clip']),
          omittedMessages: 0,
          contentClippedMessages: 0,
          argsClippedMessages: 0,
          compactedMessages: 0,
          maxConversationBytes: edited.maxBytes,
          transcriptBytesBefore: edited.originalBytes,
          transcriptBytesAfter: edited.sentBytes,
        })
        : undefined
      const editedCoverage = outbound.inventory !== undefined
        ? buildCoverageSummary({
          inventory: outbound.inventory,
          strategy: outbound.coverage?.strategy,
          edited: true,
          ...(outbound.frozen === undefined ? {} : { frozen: outbound.frozen }),
          batchSkipReason: outbound.needsChunking === true || batchPlan?.feasible === true ? 'user_edited' : undefined,
          editedClipped: edited.truncated,
          truncationCauses: edited.truncated ? ['edited_clip'] : [],
          tierRestricted: outbound.tier === 'summary' && (outbound.tierDroppedMessages ?? 0) > 0,
          imagesMissing: outbound.imagesDropped > 0 || outbound.imagesMissing === true,
        })
        : undefined
      // 改稿后备用路由重算只能针对已获准的改稿正文裁剪，绝不回读原会话恢复用户删去的内容。
      const editedReplanForRoute = typeof replanForRoute === 'function'
        ? async fallback => {
          const cap = await replanForRoute(fallback, { editedText: edited.text, requiredTail })
          return cap
        }
        : undefined
      request = Object.freeze({
        ...request,
        ...(editedReplanForRoute !== undefined ? { replanForRoute: editedReplanForRoute } : {}),
        payloadText: edited.text,
        payloadMessages: undefined,
        deliveredEvidenceIds: undefined,
        payloadTruncated: edited.truncated,
        inputTruncation: editedTruncation,
        ...(editedCoverage !== undefined ? { coverage: editedCoverage } : {}),
        edited: true,
      })
      const final = await ask(request, window.signal, edited.truncated ? '改稿已裁剪。' : '改稿已检查。', true)
      if (!final.confirmed) return declined(final)
    }
    return (await verify(request, signal)) ?? { request }
  } finally {
    window.dispose()
  }
}
