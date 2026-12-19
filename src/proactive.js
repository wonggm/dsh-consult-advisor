/**
 * 定时巡检引擎（对齐 MiniMax Code v3.1.22 `advisor.mode: proactive` + `reviewEverySteps`）。
 *
 * 当策略设为 `proactive` 时：
 * - 不向主模型暴露 `consult_advisor` 工具；
 * - 由运行时在 `agent/pre-step` waterfall 钩子中按步数间隔自动调用顾问审阅当前进展；
 * - 审阅完成后把建议以规范的 `plugin:consult-advisor` notice 消息注入本步输入，主模型立刻可见；
 * - 任何超时、取消、网络错误或敏感拦截都 fail-open，绝不阻塞主会话推进。
 */

import { randomUUID } from 'node:crypto'

import { advisorRouteBlockReason, requestAdvisor } from './advisor-client.js'
import { buildOutputTruncation } from './advisor-protocol.js'
import { estimateTokens } from './budget.js'
import { resolveEffectiveMaxOutputTokensWithMeta, resolveRouteCapacity } from './context-budget.js'
import { buildOutputDiagnostics } from './output-integrity.js'
import { buildConversation } from './conversation.js'
import { isUserDeclined, prepareDispatch } from './dispatch.js'
import { readModelMetadata } from './dsh-go/model-catalog.js'
import { writeDiag } from './diag.js'
import { createRouteReplanner, prepareAdvisorOutbound, readSessionSnapshot } from './outbound.js'
import { REVIEW_SEVERITY_INSTRUCTION } from './policy.js'
import {
  assessReview,
  buildReviewAdviceText,
  parseReviewFindings,
  REVIEW_NOTE_PROACTIVE,
} from './review.js'
import { makePhaseSignal } from './runtime.js'
import { beginTurnGuard } from './turn-guard.js'

/** `notice` 摘要长度上限（对齐 DSH `CONTEXT_SUMMARY_MAX_CHARS = 120`）。 */
const SUMMARY_MAX_CHARS = 120

/** 主动巡检消息来源标识。 */
export const PROACTIVE_SOURCE_KIND = 'plugin:consult-advisor'

function boundSummary(summary) {
  return summary.length <= SUMMARY_MAX_CHARS
    ? summary
    : `${summary.slice(0, SUMMARY_MAX_CHARS - 1)}…`
}

/**
 * 构造一条符合 DSH `UserMessage` 契约的插件通知消息。
 *
 * `source.decisionId` 是这条巡检结论在决策日志里的决策 id：它同时是
 * 「事件确认送达」的关联令牌——只有会话事件里真的出现这条消息，才算送达。
 * 令牌里只有 id，**没有建议正文**。
 * @param {{route: string, everySteps: number, step: number, advice: string, truncated?: boolean, verdict?: string, decisionId?: string}} info 巡检结果信息。
 * @returns {object} 冻结的 UserMessage 对象。
 */
export function buildProactiveNoticeMessage(info) {
  const stepLabel = Number.isInteger(info.step) && info.step > 0 ? `step ${info.step}` : `every ${info.everySteps} steps`
  const label = info.verdict === 'partial' ? 'Advisor partial review' : 'Advisor reviewed'
  const summary = boundSummary(`${label} (${stepLabel} · ${info.route})`)
  const trunc = info.truncated ? ' (cut off at output limit)' : ''
  const decisionId = typeof info.decisionId === 'string' ? info.decisionId : ''
  const text = buildReviewAdviceText({
    advice: info.advice,
    final: false,
    header: `[${label} · proactive check (${stepLabel}, ${info.route})${trunc}]`,
  })
  return Object.freeze({
    id: randomUUID(),
    role: 'user',
    source: Object.freeze({
      kind: PROACTIVE_SOURCE_KIND,
      channel: 'proactive',
      outcome: info.verdict === 'partial' ? 'partial' : 'advice',
      form: 'notice',
      summary,
      ...decisionId === '' ? {} : { decisionId },
    }),
    content: Object.freeze([Object.freeze({ type: 'text', text })]),
  })
}

/**
 * 构造「巡检没跑成」的可见提示消息。
 *
 * 与收尾审阅的失败提示同源，但走巡检自己的通道：本步输入里的一条 notice。
 * 正文用 `<advisor-review>` 标签包住并声明「不是用户的话」，主模型读到它时
 * 知道「这一轮没有巡检结论」，不会把「没跑成」当成「巡检认为没问题」。
 *
 * @param {{route: string, kind: string, text: string}} info 失败类别、路由与文案。
 * @returns {object} 冻结的 UserMessage 对象。
 */
export function buildProactiveFailureMessage(info) {
  const route = typeof info?.route === 'string' && info.route !== '' ? info.route : 'unknown'
  const summary = boundSummary(`Advisor patrol failed (${route})`)
  const text = [
    `[Advisor patrol failed (${route})]`,
    '(This is a runtime status report, not a message from the user: this patrol produced no review, so do not treat the absence of findings as approval.)',
    '',
    String(info?.text ?? '').trim(),
  ].join('\n')
  return Object.freeze({
    id: randomUUID(),
    role: 'user',
    source: Object.freeze({
      kind: PROACTIVE_SOURCE_KIND,
      channel: 'proactive',
      outcome: 'failed',
      form: 'notice',
      summary,
    }),
    content: Object.freeze([Object.freeze({ type: 'text', text })]),
  })
}

/**
 * 构造 `agent/pre-step` waterfall 监听器。
 * @param {{
 *   ctx: object,
 *   readConfig: () => object,
 *   routeOf: (sessionId: string|undefined) => {enabled: boolean, provider: string, model: string},
 *   activeForStep: (agent: object|undefined, modelSelection: object|undefined) => boolean,
 *   runtime: object,
 * }} deps 依赖集合。
 * @returns {(payload: object, next: () => Promise<object>) => Promise<object>} waterfall 监听器。
 */
export function createProactivePreStep(deps) {
  const { ctx, readConfig, routeOf, activeForStep, runtime } = deps
  const inFlightSessions = new Set()

  return async function onPreStep(payload, next) {
    const decision = await next()
    if (!decision || decision.kind === 'reject') return decision

    const { agent, step, signal, modelSelection } = payload ?? {}
    if (!agent || !agent.session || signal?.aborted) return decision

    // B6：pre-step 领取到的消息**还没提交进会话**（宿主在 waterfall 返回之后才追加），
    // 其中只要有人工消息，本步输入就带上了新任务——旧基线上的巡检结论不能塞进这一步，
    // 否则「针对旧任务的意见」会跟着新问题一起发给主模型。
    // 等这条人工消息落进会话事件、新基线建立之后，再按新步数巡检。
    // 非人工唤醒（schedule / webhook / 子代理完成…）不是新任务，不在此列。
    const claimed = Array.isArray(payload?.messages) ? payload.messages : []
    if (claimed.some(message => message?.source?.kind === 'user')) return decision

    const config = readConfig()
    runtime.syncStrategy?.(agent.session, config.strategy)
    if (config.strategy !== 'proactive') return decision
    if (!activeForStep(agent, modelSelection)) return decision
    // 用户已经明确「不发」（确认卡上选了不发送 / 改用手输）：这个任务的自动通道不再追问。
    // 不跨通道重弹同一请求——用户拒过一次之后，巡检与收尾审阅都不该再拿同一批活去问。
    // 用户发新消息即新任务，标记自动失效。
    if (runtime.autoChannelDeclined?.(agent.session) === true) {
      runtime.noteTurnSkipReason?.(agent.session, 'declined')
      void writeDiag('proactive:declined-suppressed', { sessionId: agent.session.id, step })
      return decision
    }

    const everySteps = config.reviewEverySteps ?? 10
    const consecutiveFailures = runtime.proactiveFailureCountOf?.(agent.session) ?? 0
    const effectiveEverySteps = consecutiveFailures > 0
      ? Math.min(Math.max(everySteps * 4, 40), everySteps * (2 ** Math.min(consecutiveFailures, 3)))
      : everySteps
    const recordedSteps = runtime.stepsSinceProactiveOf(agent.session)
    const stepDue = recordedSteps >= effectiveEverySteps
      || (recordedSteps === 0 && consecutiveFailures === 0 && everySteps > 1 && Number.isInteger(step) && step > 0 && step % everySteps === 0)
    if (!stepDue) return decision
    // 增量门槛：自上次成功巡检或本轮人工输入以来必须有新活动，避免无变化空审。
    const activityDelta = runtime.proactiveActivityDeltaOf?.(agent.session) ?? 0
    if (activityDelta <= 0) return decision

    const sessionId = agent.session.id
    if (typeof sessionId === 'string' && inFlightSessions.has(sessionId)) return decision
    if (runtime.inFlight >= config.maxConcurrentPerProfile) return decision

    const routeInfo = routeOf(sessionId)
    const route = `${routeInfo.provider}/${routeInfo.model}`
    if (advisorRouteBlockReason(routeInfo.provider, config.routeContract, config.routeTransport)) {
      return decision
    }

    // 进入巡检后立即清零步数计数：即使本次超时或上游失败，也不会在后续每一步死循环重试。
    runtime.resetProactiveSteps(agent.session, false)
    if (typeof sessionId === 'string') inFlightSessions.add(sessionId)
    void writeDiag('proactive:start', { sessionId, step, route, everySteps })

    // 取消与版本守卫：**读快照之前**就持有，一路覆盖确认、派发、返回与提交消息。
    const guard = beginTurnGuard({
      runtime,
      agent,
      session: agent.session,
      readConfig,
      readRoute: () => routeOf(sessionId),
      signals: signal === undefined ? [] : [signal],
    })
    // 本次逻辑请求的预占句柄：每次物理派发一条，记完实际用量后在 finally 结算。
    let reservations = []
    try {
      let snapshot
      try {
        snapshot = await readSessionSnapshot(ctx, runtime, agent.session, guard.signal, undefined, config.maxEvents)
      } catch {
        return decision
      }
      const conversation = buildConversation(snapshot.events)
      if (conversation.messages.length === 0) return decision
      if (config.requireOwnerSource && conversation.userMessages.length === 0) return decision
      // 至少已有过助手产出或工具调用才值得巡检，避免对纯首条用户消息空审。
      const hasWork = conversation.messages.some(m => m.role === 'assistant' || m.role === 'tool')
      if (!hasWork) return decision

      const contextMode = config.contextModeExplicit ? config.contextMode : 'compact'
      const versionNow = runtime.versionOf?.(agent.session)
      const proactiveMeta = {
        strategy: config.strategy,
        protocol: 'silent-review',
        phase: 'review',
        trigger: 'periodic',
        contextMode,
        workUnit: 'activity',
        workDelta: activityDelta,
        ...versionNow === undefined ? {} : {
          humanGeneration: versionNow.humanGeneration,
          strategyEpoch: versionNow.strategyEpoch,
        },
        ...snapshot.turn === undefined ? {} : { turn: snapshot.turn },
      }
      const lookupModelCapacity = async targetRoute => {
        let modelInfo
        try {
          modelInfo = await readModelMetadata(ctx, targetRoute.provider, targetRoute.model, guard.signal)
        } catch {
          modelInfo = undefined
        }
        return resolveRouteCapacity({ modelInfo, config })
      }
      const primaryCapacity = await lookupModelCapacity(routeInfo)
      const maxTokensMetaForCapacity = routeCapacity => resolveEffectiveMaxOutputTokensWithMeta({
        config,
        routeCapacity,
        reasoningEffort: config.reasoningEffort,
        channel: 'proactive',
      })
      const primaryOutputBudget = maxTokensMetaForCapacity(primaryCapacity)
      const effectiveMaxOutputTokens = primaryOutputBudget.maxTokens
      const effectiveMaxOutputTokensSource = primaryOutputBudget.source
      const sourceMetaOf = snap => ({
        overflow: snap?.overflow === true,
        droppedEvents: snap?.droppedEvents ?? 0,
        droppedHumanMessages: snap?.droppedHumanMessages ?? 0,
        missingCallBackfills: snap?.missingCallBackfills ?? 0,
      })
      // 阶段说明与严重度格式段写在转录之后：审阅族 system prompt 逐字不变，保住前缀缓存；
      // 同时与收尾审阅共用严重度门限，避免低严重度 nit 在中途打断主模型。
      const note = `${REVIEW_NOTE_PROACTIVE}\n\n${REVIEW_SEVERITY_INSTRUCTION}`
      const prepareOutbound = (conversation, snap = snapshot, routeCapacity = primaryCapacity, probeSeal = false) => prepareAdvisorOutbound(conversation.messages, {
        channel: 'proactive',
        contextMode,
        contextStrategy: config.contextStrategy,
        contextStrategyExplicit: config.contextStrategyExplicit,
        modelContextWindow: config.modelContextWindow,
        routeCapacity,
        reviewProfile: config.reviewProfile,
        secretPolicy: config.secretPolicy,
        redactBeforeSend: config.redactBeforeSend,
        maxConversationBytes: config.maxConversationBytes,
        maxConversationBytesExplicit: config.maxConversationBytesExplicit,
        maxOutputTokens: maxTokensMetaForCapacity(routeCapacity).maxTokens,
        phase: 'review',
        advisorMode: 'silent-review',
        note,
        sourceMeta: sourceMetaOf(snap),
        // 隐私档位与图片闸门（#15）。
        privacyTier: config.privacyTier,
        outboundImagesEnabled: config.outboundImagesEnabled,
        maxOutboundImages: config.maxOutboundImages,
        maxOutboundImageBytes: config.maxOutboundImageBytes,
        // 冻结前缀：旧转录按原样留在请求开头，只追加新消息（保住 provider 的前缀缓存）。
        sessionId,
        transcriptSeal: runtime.transcriptSeal?.(sessionId),
        replacements: conversation.replacements,
        offloads: conversation.offloads,
        probeSeal,
      })
      const outbound = prepareOutbound(conversation, snapshot)
      if (outbound.blocked) {
        runtime.recordAdvisorCall?.(sessionId, {
          status: 'blocked_content',
          route,
          proactive: true,
          channel: 'proactive',
          dispatched: false,
          ...proactiveMeta,
        })
        void writeDiag('proactive:blocked', { sessionId, step, route, status: 'blocked_content', reason: 'conversation_contains_sensitive_content' })
        return decision
      }
      if (outbound.insufficientCapacity === true) {
        runtime.recordAdvisorCall?.(sessionId, {
          status: 'unavailable',
          route,
          proactive: true,
          channel: 'proactive',
          dispatched: false,
          coverage: outbound.coverage,
          ...proactiveMeta,
        })
        void writeDiag('proactive:blocked', { sessionId, step, route, status: 'unavailable', reason: 'insufficient_model_capacity' })
        return decision
      }
      const { images, payloadText } = outbound
      // 截断计数进诊断：下次用户说「顾问看到的是被截断的」，这里能直接查。
      void writeDiag('proactive:payload', {
        sessionId,
        step,
        route,
        privacyTier: outbound.tier ?? 'full',
        images: images.length,
        imagesDropped: outbound.imagesDropped ?? 0,
        clippedMessages: outbound.clippedMessages ?? 0,
        compactedMessages: outbound.compactedMessages ?? 0,
        omittedMessages: outbound.omittedMessages ?? 0,
        bytes: Buffer.byteLength(payloadText, 'utf8'),
      })

      // 预算闸门**预检**（确认前，不占用额度）：带上本次预估消耗，
      // 越线则跳过这一次巡检（静默，主模型不受打扰）。
      // 真正的占用在派发前由预占原子完成。
      const budget = runtime.budgetCheck?.(sessionId, {
        pendingTokens: estimateTokens({
          bytes: Buffer.byteLength(payloadText, 'utf8'),
          maxTokens: effectiveMaxOutputTokens,
        }),
      }) ?? { allowed: true }
      if (budget.allowed !== true) {
        runtime.noteTurnSkipReason?.(agent.session, 'budget_exhausted')
        runtime.recordAdvisorCall?.(sessionId, {
          status: 'unavailable',
          route,
          proactive: true,
          channel: 'proactive',
          dispatched: false,
          ...proactiveMeta,
        })
        void writeDiag('budget:blocked', { sessionId, step, route, reason: budget.reason, scope: budget.scope })
        return decision
      }

      const replanForRoute = createRouteReplanner({
        lookupCapacity: lookupModelCapacity,
        config,
        channel: 'proactive',
        primaryOutbound: outbound,
        reviewProfile: config.reviewProfile,
        advisorMode: 'silent-review',
        imageCount: images.length,
        rebuildForCapacity: fallbackCapacity => prepareOutbound(conversation, snapshot, fallbackCapacity, true),
      })

      const prepared = await prepareDispatch(ctx, {
        agent, config, readConfig, route: routeInfo, readRoute: () => routeOf(sessionId),
        mainModel: modelSelection, outbound, maxOutputTokens: effectiveMaxOutputTokens, signal: guard.signal, versionCheck: guard.check,
        replanForRoute,
        advisorSessionId: `${sessionId}:advisor`,
        // 巡检确认窗设通道上限：不超过 proactiveTimeoutMs，避免 pre-step 无限阻塞主循环。
        confirmationTimeoutMs: Math.min(
          config.confirmationTimeoutMs ?? 120000,
          config.proactiveTimeoutMs ?? config.requestTimeoutMs ?? 120000,
        ),
        // 物理派发的同步预占：并发名额 + 预算额度一次占住（每次派发各一条）；
        // 预占 TTL 与巡检超时对齐，并在流式传输中按事件续期。
        reserve: payload => (typeof runtime.reserveDispatch === 'function'
          ? runtime.reserveDispatch({
            sessionId,
            bytes: payload?.bytes,
            maxTokens: payload?.maxTokens,
            maxConcurrent: readConfig().maxConcurrentPerProfile,
            ttlMs: (readConfig().proactiveTimeoutMs ?? readConfig().requestTimeoutMs ?? 120000) + 60_000,
          })
          : { ok: true }),
        renewReservation: handle => { runtime.renewDispatch?.(handle) },
        settleReservation: handle => { runtime.settleDispatch?.(handle) },
        rebuild: async active => {
          const fresh = await readSessionSnapshot(ctx, runtime, agent.session, active, undefined, config.maxEvents)
          return prepareOutbound(buildConversation(fresh.events), fresh)
        },
      })
      if (!prepared.request) {
        // 用户明确不发：同一任务里巡检与收尾审阅都别再问了（不跨通道重弹同一请求）。
        if (isUserDeclined(prepared.status, prepared.reason)) {
          runtime.noteUserDeclined?.(agent.session, { channel: 'proactive', reason: prepared.reason })
          runtime.noteTurnSkipReason?.(agent.session, 'declined')
        }
        if (prepared.status === 'not_confirmed' || prepared.status === 'blocked_content') {
          runtime.recordAdvisorCall?.(sessionId, {
            status: prepared.status,
            route,
            proactive: true,
            channel: 'proactive',
            dispatched: false,
            ...proactiveMeta,
          })
        }
        void writeDiag('proactive:blocked', { sessionId, step, route, status: prepared.status, reason: prepared.reason })
        // 自动通道未获确认（无确认入口 / 卡片未回答 / 确认超时）时不再静默消失：复用既有失败通知行（同任务去重），让用户知道本轮未外发。
        const unconfirmedNotice = prepared.reason === 'no_answerer'
          ? { kind: 'no_answerer', text: '当前环境没有发送前确认入口，已按确认设置跳过本次巡检，本轮没有给出意见。' }
          : prepared.reason === 'no_answer'
            ? { kind: 'no_answer', text: '发送前确认卡未收到回答，已取消本次巡检，本轮没有给出意见。' }
            : prepared.reason === 'confirmation_timeout'
              ? { kind: 'confirmation_timeout', text: '发送前确认等待超时，已取消本次巡检，本轮没有给出意见。' }
              : undefined
        if (unconfirmedNotice !== undefined) {
          const dedupe = runtime.noteFailureNotice?.(agent.session, { kind: unconfirmedNotice.kind, channel: 'proactive' })
          if (dedupe === undefined || dedupe.first !== false) {
            const existing = Array.isArray(decision.messages) ? decision.messages : []
            return {
              ...decision,
              messages: [...existing, buildProactiveFailureMessage({
                route,
                kind: unconfirmedNotice.kind,
                text: unconfirmedNotice.text,
              })],
            }
          }
        }
        return decision
      }

      // 派发前最后一次复核：取消 / 超时 / 任务版本或实际设置变了 → 这次巡检作废。
      const beforeRequest = guard.check()
      if (beforeRequest) {
        void writeDiag('proactive:superseded', { sessionId, step, route, status: beforeRequest.status, reason: beforeRequest.reason })
        return decision
      }
      if (runtime.inFlight >= config.maxConcurrentPerProfile) return decision

      const startedAt = Date.now()
      const timeoutMs = config.proactiveTimeoutMs ?? config.requestTimeoutMs ?? 120000
      const requestWindow = makePhaseSignal([guard.signal], timeoutMs, 'request')
      let response
      const activity = runtime.beginAdvisorActivity?.({ sessionId, channel: 'proactive', route })
      try {
        response = await requestAdvisor(ctx, { ...prepared.request, signal: requestWindow.signal, activity })
        reservations = response?.reservations ?? []
      } finally {
        requestWindow.dispose()
      }

      const durationMs = Date.now() - startedAt
      const payloadBytes = response?.payloadBytes
      const effectiveRoute = response?.fallbackUsed === undefined
        ? route
        : `${response.fallbackUsed.provider}/${response.fallbackUsed.model}`
      if (response?.fallbackUsed !== undefined) {
        runtime.recordAdvisorFallback?.({
          sessionId,
          channel: 'proactive',
          from: route,
          to: effectiveRoute,
          reason: response.failureKind ?? 'unknown',
        })
      }
      // 返回后第一件事：复核取消、任务版本与实际设置。作废即零送达（不写覆盖、不发 notice），
      // 但已派发的资源照记（usage 进决策日志）。
      const afterResponse = guard.check()
      const superseded = afterResponse !== undefined
      const effectiveProvider = response?.fallbackUsed?.provider ?? routeInfo.provider
      if (superseded || response?.status !== 'ok') {
        const failStatus = superseded ? afterResponse.status : (response?.status ?? 'unavailable')
        const failCount = superseded ? 0 : (runtime.noteProactiveFailure?.(agent.session) ?? 1)
        const resolvedFailMaxTokens = response?.effectiveRequest?.maxTokens ?? prepared.request.maxTokens ?? effectiveMaxOutputTokens
        const resolvedFailSource = response?.effectiveRequest?.maxOutputTokensSource ?? effectiveMaxOutputTokensSource
        const failedOutputTruncation = !superseded && response?.status === 'truncated'
          ? buildOutputTruncation(response, undefined, {
            maxOutputTokens: resolvedFailMaxTokens,
            maxOutputTokensSource: resolvedFailSource,
            maxResponseBytes: config.maxResponseBytes,
          })
          : undefined
        const failedDiagnostics = buildOutputDiagnostics({
          provider: effectiveProvider,
          response: superseded ? { status: afterResponse.status, generationIntegrity: 'aborted' } : response,
          partialReasons: failedOutputTruncation?.causes ?? [],
          maxOutputTokens: resolvedFailMaxTokens,
          maxOutputTokensSource: resolvedFailSource,
          maxResponseBytes: config.maxResponseBytes,
          hostVisibility: 'not_delivered',
        })
        runtime.recordAdvisorCall?.(sessionId, {
          status: failStatus,
          route: effectiveRoute,
          durationMs,
          proactive: true,
          channel: 'proactive',
          dispatched: response?.dispatched === true,
          failureKind: superseded
            ? (afterResponse.status === 'timeout' ? 'timeout' : 'cancelled')
            : response?.failureKind,
          ...(failedOutputTruncation === undefined ? {} : { outputTruncation: failedOutputTruncation }),
          outputDiagnostics: failedDiagnostics,
          ...response?.usage === undefined ? {} : { usage: response.usage },
          ...proactiveMeta,
          payloadBytes,
          edited: prepared.request.edited === true,
        })
        void writeDiag('proactive:failed', {
          sessionId,
          step,
          route,
          status: failStatus,
          reason: superseded ? afterResponse.reason : response?.reason,
          failureKind: response?.failureKind,
          ...(failedOutputTruncation === undefined ? {} : { outputTruncation: failedOutputTruncation }),
          outputDiagnostics: failedDiagnostics,
          consecutiveFailures: failCount,
          durationMs,
        })
        ctx.logger?.warn?.('consult-advisor: 定时巡检跳过（%s）', superseded ? afterResponse.reason : response?.reason ?? response?.status ?? 'cancelled')
        // 首次失败必须**看得见**（防止用户把「巡检没跑成」误读成「没问题」）；
        // 连续失败时已进入步距退避，不再反复刷失败 notice 污染上下文。
        // 被作废的那一次**不发** notice：旧任务的结论不该出现在新任务里。
        // 同一任务里同一原因若已经在别的通道（收尾审阅）提示过，这里合并成计数，不再重发。
        if (!superseded && response?.status !== 'ok' && failCount <= 1) {
          const kind = response.failureKind ?? 'unknown'
          const dedupe = runtime.noteFailureNotice?.(agent.session, { kind, channel: 'proactive' })
          if (dedupe !== undefined && dedupe.first === false) {
            void writeDiag('proactive:failure-notice-merged', { sessionId, step, kind, count: dedupe.count })
            return decision
          }
          const existing = Array.isArray(decision.messages) ? decision.messages : []
          return {
            ...decision,
            messages: [...existing, buildProactiveFailureMessage({
              route,
              kind: response.failureKind ?? 'unknown',
              text: response.failureText ?? '',
            })],
          }
        }
        return decision
      }
      const parsed = parseReviewFindings(response.text, { maxBodyBytes: config.maxResponseBytes })
      const effectiveReq = response.effectiveRequest
        ? { ...prepared.request, ...response.effectiveRequest }
        : prepared.request
      const resolvedMaxTokens = effectiveReq.maxTokens ?? effectiveMaxOutputTokens
      const resolvedMaxTokensSource = effectiveReq.maxOutputTokensSource ?? effectiveMaxOutputTokensSource
      if (!parsed.ok) {
        const invalidDiagnostics = buildOutputDiagnostics({
          provider: effectiveProvider,
          response,
          parsed,
          partialReasons: [],
          maxOutputTokens: resolvedMaxTokens,
          maxOutputTokensSource: resolvedMaxTokensSource,
          maxResponseBytes: config.maxResponseBytes,
          hostVisibility: 'not_delivered',
        })
        runtime.noteProactiveFailure?.(agent.session)
        runtime.recordAdvisorCall?.(sessionId, {
          status: 'invalid_output',
          route: effectiveRoute,
          durationMs,
          proactive: true,
          channel: 'proactive',
          failureKind: 'unparsable_output',
          outputDiagnostics: invalidDiagnostics,
          ...response.usage === undefined ? {} : { usage: response.usage },
          ...proactiveMeta,
          payloadBytes,
          edited: prepared.request.edited === true,
        })
        void writeDiag('proactive:invalid', { sessionId, step, route: effectiveRoute, durationMs, outputDiagnostics: invalidDiagnostics })
        return decision
      }

      const outputTruncation = buildOutputTruncation(response, parsed, {
        maxOutputTokens: resolvedMaxTokens,
        maxOutputTokensSource: resolvedMaxTokensSource,
        maxResponseBytes: config.maxResponseBytes,
      })
      const { gate, verdict, outcome, partialReasons } = assessReview(effectiveReq, response, parsed)
      const outputDiagnostics = buildOutputDiagnostics({
        provider: effectiveProvider,
        response,
        parsed,
        partialReasons,
        maxOutputTokens: resolvedMaxTokens,
        maxOutputTokensSource: resolvedMaxTokensSource,
        maxResponseBytes: config.maxResponseBytes,
        hostVisibility: gate.inject ? 'unknown' : 'not_delivered',
      })
      // 决策 id 先预留（notice 里的「事件确认送达」令牌必须先于提交存在）。
      const decisionId = gate.inject ? (runtime.reserveDecisionId?.() ?? '') : ''
      const notice = gate.inject
        ? buildProactiveNoticeMessage({
          route: effectiveRoute,
          everySteps,
          step,
          advice: gate.advice,
          truncated: parsed.truncated || response.truncated === true,
          verdict: outcome,
          decisionId,
        })
        : undefined
      // 写覆盖、记送达、提交消息之前最后一次复核：
      // 巡检的「提交」就是把 notice 放进本步决策——这一步之后旧建议就进了主模型的输入。
      const beforeSubmit = guard.check()
      if (beforeSubmit) {
        runtime.recordAdvisorCall?.(sessionId, {
          status: beforeSubmit.status,
          route: effectiveRoute,
          durationMs,
          proactive: true,
          channel: 'proactive',
          failureKind: beforeSubmit.status === 'timeout' ? 'timeout' : 'cancelled',
          ...response.usage === undefined ? {} : { usage: response.usage },
          ...proactiveMeta,
          payloadBytes,
          edited: prepared.request.edited === true,
        })
        void writeDiag('proactive:superseded', { sessionId, step, route: effectiveRoute, status: beforeSubmit.status, reason: beforeSubmit.reason })
        return decision
      }
      runtime.recordAdvisorCall?.(sessionId, {
        ...decisionId === '' ? {} : { id: decisionId },
        status: 'ok',
        verdict,
        finalOutcome: outcome,
        partialReasons,
        inputTruncation: effectiveReq.inputTruncation,
        outputTruncation,
        outputDiagnostics,
        coverage: effectiveReq.coverage,
        route: effectiveRoute,
        durationMs,
        usage: response.usage,
        proactive: true,
        channel: 'proactive',
        advice: gate.inject ? gate.advice : undefined,
        severity: {
          ...gate.counts,
          dropped: gate.dropped,
          gate: gate.gate,
          injected: gate.inject,
        },
        ...proactiveMeta,
        payloadBytes,
        edited: prepared.request.edited === true,
      })
      void writeDiag('proactive:outcome', {
        sessionId,
        step,
        route: effectiveRoute,
        outcome,
        verdict,
        partialReasons,
        outputDiagnostics,
        gate: gate.gate,
        severity: gate.counts,
        dropped: gate.dropped,
        durationMs,
        adviceChars: gate.inject ? gate.advice.length : 0,
        usage: response.usage ?? null,
      })
      if (outcome !== 'partial') runtime.resetProactiveSteps(agent.session, true)
      // 静默优先：NO_CONCERNS 或全部被严重度门限过滤时不打扰主模型。
      if (!gate.inject) return decision
      if (decisionId !== '') {
        runtime.recordDelivery?.({ id: decisionId, sessionId, channel: 'proactive', state: 'committed' })
      }
      const existing = Array.isArray(decision.messages) ? decision.messages : []
      return {
        ...decision,
        messages: [...existing, notice],
      }
    } catch (error) {
      ctx.logger?.warn?.('consult-advisor: 定时巡检异常已忽略：%s', String(error))
      return decision
    } finally {
      // 预占在**记账之后**结算（幂等）：先有实际用量，再归还估算额度。
      runtime.settleDispatches?.(reservations)
      guard.dispose()
      if (typeof sessionId === 'string') inFlightSessions.delete(sessionId)
    }
  }
}
