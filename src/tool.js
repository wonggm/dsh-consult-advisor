/**
 * consult_advisor 工具：把完整对话交给顾问模型复核。
 *
 * 对齐 MiniMax Code 顾问模式：
 *   - 主模型自主决定何时咨询，**没有触发词**；
 *   - 发送的是**完整对话**（含工具结果、图片），不是本轮摘要；
 *   - 顾问回三段式散文建议，直接作为工具结果回到主模型；
 *   - 每次咨询独立计费，不把转发内容再加回主上下文。
 *
 * 保留的本地约束（MiniMax 没有、但本机外发必需）：
 *   - 固定路由 + 单次派发观测；
 *   - 逐次确认预览（可选关闭，见 config.confirmBeforeSend）。
 */

import { advisorRouteBlockReason, requestAdvisor } from './advisor-client.js'
import { executeMultiBatchReview } from './batch-review.js'
import { estimateTokens } from './budget.js'
import { planMultiBatchReview } from './chunk-planner.js'
import { resolveEffectiveContextStrategy, resolveEffectiveMaxOutputTokensWithMeta, resolveRouteCapacity } from './context-budget.js'
import { buildOutputDiagnostics } from './output-integrity.js'
import { buildConversation } from './conversation.js'
import { toolCard } from './dsh-go/card.js'
import { readModelMetadata } from './dsh-go/model-catalog.js'
import { advisorCardView } from './dsh-go/views.js'
import { buildCoverageSummary } from './evidence-inventory.js'
import { buildOutputTruncation, parseAdvisorOutput, partialReasonsOf } from './advisor-protocol.js'
import { isNoConcerns } from './review.js'
import { PHASES, isNativeTopLevel, isPilotPreset, isSameModel, matchesMainModel, resolvePresetId } from './config.js'
import { readAgentModelSelection } from './tool-visibility.js'
import { CONFIRM_LABEL } from './consent.js'
import { isUserDeclined, prepareDispatch } from './dispatch.js'
import { writeDiag } from './diag.js'
import { failureText } from './failure.js'
import { createRouteReplanner, prepareAdvisorOutbound, readSessionSnapshot, renderConversation } from './outbound.js'
import { REVIEW_PROFILES } from './policy.js'
import { scanHighConfidenceSecrets } from './redaction.js'
import { buildRefinementPrompt, readConfidence, shouldRefine } from './refinement.js'
import { buildResult, OUTPUT_SCHEMA, renderResult } from './result.js'
import { isPhaseTimeout, makePhaseSignal } from './runtime.js'
import { beginTurnGuard } from './turn-guard.js'

// focus 追加在转录之后，独立限长，避免挤占 maxConversationBytes 或改变转录前缀。
// maxFocusCodePoints 为 patch 级配置（非 UI volatile 开关），范围严格收敛在 [256, 8192]
// 以防 summary 档通过超长 focus 旁路最小化原则；描述写明默认 2048 与可配区间，避免注册态与执行态脱节。
const MAX_FOCUS_CODE_POINTS = 2048
const MIN_CONFIGURABLE_FOCUS_CODE_POINTS = 256
const MAX_CONFIGURABLE_FOCUS_CODE_POINTS = 8192

function resolveMaxFocusCodePoints(config) {
  const configured = config?.maxFocusCodePoints
  return Number.isInteger(configured) && configured > 0
    ? Math.min(MAX_CONFIGURABLE_FOCUS_CODE_POINTS, Math.max(MIN_CONFIGURABLE_FOCUS_CODE_POINTS, configured))
    : MAX_FOCUS_CODE_POINTS
}

const FOCUS_LIMIT_HINT =
  `Default limit: ${MAX_FOCUS_CODE_POINTS} Unicode code points after trimming (configurable via maxFocusCodePoints, ${MIN_CONFIGURABLE_FOCUS_CODE_POINTS}-${MAX_CONFIGURABLE_FOCUS_CODE_POINTS}; active limit is enforced per call and reported if exceeded). Longer requests are not sent; shorten focus and retry. The advisor already reads the permitted conversation transcript, so state only the core question, constraints, and pointers instead of pasting long excerpts.`

function countCodePoints(text) {
  let count = 0
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i)
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1)
      if (next >= 0xdc00 && next <= 0xdfff) i += 1
    }
    count += 1
  }
  return count
}

const DESCRIPTION = [
  'Ask the user-configured advisor model (a second model) for written guidance on this conversation.',
  'Follow the active advisor strategy instructions for when to call it; if none are shown, reserve it for genuine impasses, high-stakes trade-offs, conflicting evidence, or risky multi-file plans.',
  'Pass an appropriate `phase` and a concise `focus` question stating what you want the advisor to weigh in on.',
  FOCUS_LIMIT_HINT,
  'The advisor sees the permitted conversation context according to your privacy settings; it has no tools and cannot act.',
  'Its answer is guidance you must verify yourself; you still do all the work and deliver the result.',
].join(' ')

const PARAMETERS = {
  type: 'object',
  additionalProperties: false,
  properties: {
    phase: {
      type: 'string',
      enum: [...PHASES],
      description: 'Recommended: plan (confirm plan/structure), stuck (blocked/failing), pivot (changing direction), final (before delivering), solve (hard problem/derivation), decide (high-stakes trade-off).',
    },
    focus: {
      type: 'string',
      description: `Expected for breakthrough non-final and minimax stuck/pivot/solve/decide; optional for minimax plan/final. For breakthrough, briefly state as relevant: question; what you tried and actual vs expected results; evidence pointers; counterevidence or blind spot. ${FOCUS_LIMIT_HINT}`,
    },
    profile: {
      type: 'string',
      enum: [...REVIEW_PROFILES],
      description: 'Optional: general (default) or security to emphasize auth, injection, secret exposure, and trust boundaries.',
    },
    context: {
      type: 'string',
      enum: ['full', 'compact'],
      description: 'Optional: full sends the permitted conversation with dynamic per-item budgets; compact condenses older read-only tool dumps first (default depends on strategy/config: compact in breakthrough, full in minimax).',
    },
  },
}

/** 用量字段白名单：适配器可能上报额外字段，原样透传会让工具结果校验失败。 */
const USAGE_FIELDS = Object.freeze([
  'inputTokens',
  'outputTokens',
  'totalTokens',
  'reasoningTokens',
  'cacheReadTokens',
  'cacheWriteTokens',
])

/**
 * 只保留白名单里的用量字段。
 * @param {Record<string, unknown>} usage 适配器上报的用量。
 * @returns {Record<string, number>} 白名单字段。
 */
function sanitizeUsage(usage) {
  const out = {}
  for (const field of USAGE_FIELDS) {
    const value = usage[field]
    if (typeof value === 'number' && Number.isFinite(value)) out[field] = value
  }
  return out
}

/**
 * 构造工具定义。
 *
 * 配置在每次调用时现读：设置页把顾问关掉后，下一步就应当拒绝咨询，
 * 而不是等宿主重载插件。
 *
 * @param {object} ctx 宿主上下文。
 * @param {object|(() => object)} readConfig 归一化配置，或读当前配置的函数。
 * @param {object} runtime 运行时状态。
 * @param {(session: object) => object} observeTurn 取当前会话事件的函数。
 * @param {object} [advisorState] 会话级模型覆盖（`/advisor` 命令写入）。
 * @param {(sessionId: string|undefined) => boolean} [isLive] 当前是否真的开启且路由齐全。
 * @returns {object} 工具定义。
 */
export function createTool(
  ctx,
  readConfig,
  runtime,
  observeTurn,
  advisorState,
  isLive = () => true,
) {
  const read = typeof readConfig === 'function' ? readConfig : () => readConfig
  const initial = read()
  const loadSnapshot = (session, signal, maxEvents) => readSessionSnapshot(ctx, runtime, session, signal, observeTurn, maxEvents)
  // 防刷盘：同一会话/轮次内 `focus_too_long` 最多写入 3 条决策日志，避免循环调用轮转挤掉已派发账本。
  const focusTooLongLogCounts = new Map()
  const FOCUS_TOO_LONG_LOG_CAP_PER_TURN = 3
  const MAX_FOCUS_LOG_KEYS = 256
  const canLogFocusTooLong = (sid, versionNow) => {
    if (typeof sid !== 'string' || sid === '') return false
    const key = `${sid}#${versionNow?.turn ?? 'live'}#${versionNow?.humanGeneration ?? 0}`
    const prev = focusTooLongLogCounts.get(key) ?? 0
    if (prev >= FOCUS_TOO_LONG_LOG_CAP_PER_TURN) return false
    if (!focusTooLongLogCounts.has(key) && focusTooLongLogCounts.size >= MAX_FOCUS_LOG_KEYS) {
      const oldest = focusTooLongLogCounts.keys().next().value
      if (oldest !== undefined) focusTooLongLogCounts.delete(oldest)
    }
    focusTooLongLogCounts.set(key, prev + 1)
    return true
  }
  return {
    name: 'consult_advisor',
    description: DESCRIPTION,
    parameters: PARAMETERS,
    // 超时按初始配置给一个上界；每次调用再用当时的配置收窄。
    timeoutMs: initial.confirmationTimeoutMs + initial.requestTimeoutMs + 15000,
    output: {
      schema: OUTPUT_SCHEMA,
      render: renderResult,
      // DSH Go 原生工具卡：同一份结果在 dsh-go App 里画成卡片，其他主机忽略这个字段。
      // presentationMeta 抛错会让整次工具调用失败，所以用 toolCard 包住，永不抛。
      presentationMeta: toolCard(advisorCardView),
    },
    isConcurrencySafe: () => false,
    async execute(args, exec) {
      const agent = exec.agent
      const sessionId = agent?.session?.id
      // 每次调用现读配置：设置页关掉顾问后，下一步就该被拦下。
      const config = read()

      // 会话级覆盖优先（`/advisor <provider>/<model>`）。
      const session = advisorState?.get(sessionId)
      const sessionRoute = {
        enabled: config.enabled,
        provider: session?.provider || config.provider,
        model: session?.model || config.model,
      }
      const route = `${sessionRoute.provider}/${sessionRoute.model}`

      const rawPhase = args?.phase
      if (rawPhase !== undefined && (typeof rawPhase !== 'string' || !PHASES.includes(rawPhase))) {
        return buildResult('not_applicable', {
          reason: 'invalid_phase',
          failureText: `phase 必须是以下之一：${PHASES.join(', ')}。未发送给顾问，本轮没有给出意见。`,
          route,
        })
      }
      if (args?.focus !== undefined && typeof args.focus !== 'string') {
        return buildResult('not_applicable', {
          reason: 'invalid_focus',
          failureText: 'focus 必须是字符串。未发送给顾问，本轮没有给出意见。',
          route,
        })
      }
      const missingPhase = rawPhase === undefined
      const phase = typeof rawPhase === 'string' ? rawPhase : 'plan'
      const focusText = typeof args?.focus === 'string' ? args.focus.trim() : ''
      const focusRequired = (config.strategy === 'breakthrough' && phase !== 'final')
        || phase === 'stuck' || phase === 'pivot' || phase === 'solve' || phase === 'decide'
      const missingFocus = focusRequired && focusText === ''
      if (config.strictPhaseContract === true) {
        if (missingPhase) {
          return buildResult('not_applicable', {
            reason: 'missing_phase',
            failureText: `当前契约要求显式传入 phase（${PHASES.join(', ')}）。未发送给顾问，本轮没有给出意见。`,
            route,
          })
        }
        if (missingFocus) {
          return buildResult('not_applicable', {
            reason: 'missing_focus',
            failureText: `当前阶段（${phase}）要求提供非空 focus。未发送给顾问，本轮没有给出意见。`,
            route,
          })
        }
      }
      const compat = (missingPhase || missingFocus) ? 'legacy_default' : undefined
      const reviewProfile = args?.profile === 'security' || (args?.profile === undefined && config.reviewProfile === 'security')
        ? 'security'
        : 'general'
      const advisorMode = phase === 'solve' || phase === 'decide'
        || (config.strategy === 'breakthrough' && phase !== 'final')
        ? 'breakthrough'
        : 'review'
      // 显式区分协议：solve（攻坚）/ checkpoint（节点把关），绝不把工具调用推断为 audit。
      const protocol = advisorMode === 'breakthrough' ? 'solve' : 'checkpoint'
      const defaultContextMode = config.contextModeExplicit
        ? config.contextMode
        : (config.strategy === 'breakthrough' ? 'compact' : config.contextMode)
      const contextMode = args?.context === 'compact' || args?.context === 'full'
        ? args.context
        : defaultContextMode

      if (agent === undefined) return buildResult('not_applicable', { reason: 'no_agent_context' })
      if (exec.parent !== undefined) return buildResult('not_applicable', { reason: 'nested_call' })
      if (exec.signal.aborted) return buildResult('cancelled', { reason: 'aborted_before_start' })
      if (!isNativeTopLevel(agent) || !isPilotPreset(resolvePresetId(ctx, agent), config)) {
        return buildResult('not_applicable', { reason: 'outside_pilot_scope' })
      }
      if (config.strategy === 'proactive') {
        return buildResult('not_applicable', { reason: 'proactive_mode_hides_tool', route })
      }
      if (sessionRoute.enabled === false) {
        return buildResult('not_applicable', { reason: 'advisor_off_for_session' })
      }
      if (sessionRoute.provider === '' || sessionRoute.model === '') {
        return buildResult('not_applicable', { reason: 'advisor_route_not_configured' })
      }
      if (typeof isLive === 'function' && !isLive(sessionId)) {
        return buildResult('not_applicable', { reason: 'advisor_off' })
      }
      const effectiveModelSelection = exec.modelSelection ?? readAgentModelSelection(agent)
      if (!matchesMainModel(effectiveModelSelection, config, session)) {
        return buildResult('not_applicable', { reason: 'outside_main_model_scope', route })
      }
      if (isSameModel(effectiveModelSelection, sessionRoute)) {
        return buildResult('not_applicable', { reason: 'same_model_as_main', route })
      }
      const maxFocusCodePoints = resolveMaxFocusCodePoints(config)
      // 先用 UTF-16 长度快速放行肯定未超限的输入，超界时再精确计 Unicode 码点数（O(N) 零额外数组分配）。
      if (focusText.length > maxFocusCodePoints) {
        const actualCodePoints = countCodePoints(focusText)
        if (actualCodePoints > maxFocusCodePoints) {
          const excessCodePoints = actualCodePoints - maxFocusCodePoints
          const focusLimit = {
            actualCodePoints,
            maxCodePoints: maxFocusCodePoints,
            excessCodePoints,
          }
          const versionNow = agent?.session ? runtime.versionOf?.(agent.session) : undefined
          if (canLogFocusTooLong(sessionId, versionNow)) {
            runtime.recordAdvisorCall?.(sessionId, {
              status: 'not_applicable',
              reason: 'focus_too_long',
              focusLimit,
              route,
              proactive: false,
              channel: 'tool',
              dispatched: false,
              strategy: config.strategy,
              protocol,
              phase,
              ...(compat === undefined ? {} : { compat }),
              contextMode,
              ...(versionNow === undefined ? {} : {
                humanGeneration: versionNow.humanGeneration,
                strategyEpoch: versionNow.strategyEpoch,
                ...(versionNow.turn === undefined ? {} : { turn: versionNow.turn }),
              }),
            })
          }
          return buildResult('not_applicable', {
            reason: 'focus_too_long',
            focusLimit,
            failureText: `focus 共 ${actualCodePoints} 个 Unicode 码点，超过上限 ${maxFocusCodePoints}（超出 ${excessCodePoints} 个），未发送给顾问，本轮没有给出意见。顾问已可直接读取会话转录，无需在 focus 中粘贴长段原文；请只保留核心问题、约束与定位指针，压缩至 ${maxFocusCodePoints} 码点以内后重发。`,
            route,
          })
        }
      }
      if (config.secretPolicy === 'block' && focusText.length > 0 && scanHighConfidenceSecrets(focusText).length > 0) {
        return buildResult('blocked_content', { reason: 'focus_contains_sensitive_content', route })
      }
      if (runtime.inFlight >= config.maxConcurrentPerProfile) return buildResult('busy', { route })

      if (typeof sessionId !== 'string') return buildResult('not_applicable', { reason: 'no_session' })
      runtime.syncStrategy?.(agent.session, config.strategy)

      const routeBlock = advisorRouteBlockReason(sessionRoute.provider, config.routeContract, config.routeTransport)
      if (routeBlock) return buildResult('unavailable', { reason: routeBlock, route })

      const readRoute = current => {
        const override = advisorState?.get(sessionId)
        return {
          enabled: current.enabled && isLive(sessionId),
          provider: override?.provider || current.provider,
          model: override?.model || current.model,
        }
      }
      // 取消与版本守卫：**读快照之前**就持有，一路覆盖确认、派发、返回与提交结果。
      const guard = beginTurnGuard({
        runtime,
        agent,
        session: agent.session,
        readConfig: read,
        readRoute,
        signals: [exec.signal],
      })
      // 守卫在派发之前就可能因提前返回而结束：统一在这里释放，别把监听留在 agent 上。
      const bail = result => {
        guard.dispose()
        return result
      }

      // 读完整会话事件（优先用宿主 sessionQuery 拿到跨轮/恢复后的全量日志）。
      // 组装对话也放进同一个 try：守卫已经挂在 agent 上，这一段抛错同样要释放它。
      let snapshot
      let conversation
      try {
        snapshot = await loadSnapshot(agent.session, guard.signal, config.maxEvents)
        conversation = buildConversation(snapshot.events)
      } catch {
        if (guard.signal.aborted) return bail(buildResult('cancelled'))
        return bail(buildResult('unavailable', { reason: 'session_observation_failed' }))
      }

      if (conversation.messages.length === 0) {
        return bail(buildResult('not_applicable', { reason: 'empty_conversation' }))
      }
      if (config.requireOwnerSource && conversation.userMessages.length === 0) {
        return bail(buildResult('not_applicable', { reason: 'no_owner_user_message' }))
      }

      // MiniMax 原味模式每轮默认最多 maxConsultationsPerTurn 次（4 次）；
      // 难题突破模式默认收紧到 breakthroughMaxPerTurn（2 次）以控成本；
      // 开启改进轮次时按 maxRefinements 追加额度。
      const turnKey = `${sessionId}#${snapshot.turn ?? 'live'}`
      const refinements = runtime.refinementsOf(turnKey)
      const configuredMax = config.maxConsultationsPerTurn ?? 4
      const baseLimit = config.strategy === 'breakthrough'
        ? Math.min(configuredMax, config.breakthroughMaxPerTurn ?? 2)
        : configuredMax
      const maxInTurn = baseLimit + (config.refineEnabled ? config.maxRefinements : 0)
      const maxAttempts = maxInTurn + 2
      if ((runtime.successCountOf?.(turnKey) ?? runtime.requestCountOf(turnKey)) >= maxInTurn) {
        return bail(buildResult('turn_limit', { route }))
      }
      if (runtime.requestCountOf(turnKey) >= maxAttempts) {
        return bail(buildResult('turn_limit', { reason: 'attempt_limit_reached', route }))
      }
      if ((runtime.declinedCountOf?.(turnKey) ?? 0) >= maxInTurn || runtime.promptCountOf(turnKey) >= maxAttempts) {
        return bail(buildResult('turn_limit', { reason: 'already_prompted_this_turn', route }))
      }
      // 先复核故障是否已恢复，再判断是否存在尚未跟进的实注提醒。
      const hadStuckSignal = config.strategy === 'breakthrough' && !!runtime.stuckStateOf?.(agent.session, config)
      const injectedNudge = config.strategy === 'breakthrough' && runtime.wasStuckNudgeInjected?.(agent.session) === true
      const trigger = injectedNudge ? 'stuck_nudge' : 'manual'
      const nudgeExposure = injectedNudge ? 'injected' : (hadStuckSignal ? 'candidate_only' : 'none')
      const workDelta = Math.max(0, runtime.reviewWorkState?.(agent.session)?.sinceReview ?? 0)
      const snapshotCoverage = runtime.coverageSnapshot?.(agent.session)
      const versionNow = runtime.versionOf?.(agent.session)
      const baseMeta = {
        strategy: config.strategy,
        protocol,
        phase,
        trigger,
        ...compat === undefined ? {} : { compat },
        nudgeExposure,
        contextMode,
        workUnit: 'tools',
        workDelta,
        ...versionNow === undefined ? {} : {
          humanGeneration: versionNow.humanGeneration,
          strategyEpoch: versionNow.strategyEpoch,
        },
        ...snapshot.turn === undefined ? {} : { turn: snapshot.turn },
      }
      if (compat !== undefined) {
        void writeDiag('tool:compat', { sessionId, strategy: config.strategy, phase, missingPhase, missingFocus, compat })
      }

      // 本次逻辑请求的预占句柄：派发（首发 / 去图重试 / 换路重试 / 多批）各一条，
      // 记完实际用量之后在 finally 里统一结算（B4）。
      let reservations = []
      try {
        const lookupModelCapacity = async targetRoute => {
          let modelInfo
          try {
            modelInfo = await readModelMetadata(ctx, targetRoute.provider, targetRoute.model, guard.signal)
          } catch {
            modelInfo = undefined
          }
          return resolveRouteCapacity({ modelInfo, config })
        }

        const primaryCapacity = await lookupModelCapacity(sessionRoute)
        const maxTokensMetaForCapacity = routeCapacity => resolveEffectiveMaxOutputTokensWithMeta({
          config,
          routeCapacity,
          reasoningEffort: config.reasoningEffort,
          channel: 'tool',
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
        const effectiveStrategy = resolveEffectiveContextStrategy('tool', config)

        const prepareOutbound = (conversation, snap = snapshot, routeCapacity = primaryCapacity, probeSeal = false) => prepareAdvisorOutbound(conversation.messages, {
          channel: 'tool',
          contextMode,
          contextStrategy: config.contextStrategy,
          contextStrategyExplicit: config.contextStrategyExplicit,
          modelContextWindow: config.modelContextWindow,
          routeCapacity,
          reviewProfile,
          secretPolicy: config.secretPolicy,
          redactBeforeSend: config.redactBeforeSend,
          maxConversationBytes: config.maxConversationBytes,
          maxConversationBytesExplicit: config.maxConversationBytesExplicit,
          maxOutputTokens: maxTokensMetaForCapacity(routeCapacity).maxTokens,
          phase,
          advisorMode,
          focusText,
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
          multiBatchEnabled: config.multiBatchEnabled === true,
        })

        const outbound = prepareOutbound(conversation, snapshot, primaryCapacity)
        if (outbound.blocked) {
          runtime.recordAdvisorCall?.(sessionId, {
            status: 'blocked_content',
            route,
            proactive: false,
            channel: 'tool',
            dispatched: false,
            ...baseMeta,
          })
          return buildResult('blocked_content', { reason: 'conversation_contains_sensitive_content', route })
        }
        if (outbound.insufficientCapacity === true) {
          runtime.recordAdvisorCall?.(sessionId, {
            status: 'unavailable',
            route,
            proactive: false,
            channel: 'tool',
            dispatched: false,
            coverage: outbound.coverage,
            ...baseMeta,
          })
          return buildResult('unavailable', {
            reason: 'insufficient_model_capacity',
            failureText: '固定系统提示与协议开销已超出目标模型上下文窗口，无法装入对话证据，本轮未发送给顾问。请换用更大窗口的模型或调低 maxOutputTokens。',
            route,
          })
        }

        // 受控多批规划（仅在用户显式开启 multiBatchEnabled 且单次放不下必要证据时规划；升级初期默认关闭）。
        let batchPlan
        let skippedPlan
        if (outbound.needsChunking === true && config.multiBatchEnabled === true && effectiveStrategy !== 'economy') {
          const usedSuccess = runtime.successCountOf?.(turnKey) ?? runtime.requestCountOf(turnKey)
          const remainingTurnCalls = Math.max(0, maxInTurn - usedSuccess)
          const candidatePlan = planMultiBatchReview({
            sanitizedMessages: outbound.sanitizedMessages,
            inventory: outbound.inventory,
            effectiveConversationBytes: outbound.budgetPlan?.effectiveConversationBytes ?? config.maxConversationBytes,
            maxBatches: config.maxBatchesPerReview ?? 6,
            maxChunkRetries: config.maxChunkRetries ?? 1,
            hasFallbackRoute: typeof config.fallbackRoute === 'string' && config.fallbackRoute.trim() !== '',
            maxOutputTokens: effectiveMaxOutputTokens,
            phase,
            advisorMode,
            note: outbound.note ?? '',
            slots: outbound.slots,
            privacyTier: outbound.tier,
            remainingTurnCalls,
            budgetCheck: (estTokens, plannedCalls) => {
              const snapBudget = runtime.budgetSnapshot?.(sessionId)
              if (snapBudget) {
                if (snapBudget.limitSessionCalls > 0
                  && snapBudget.sessionCalls + snapBudget.pendingSessionCalls + plannedCalls > snapBudget.limitSessionCalls) {
                  return { allowed: false, reason: 'session_call_budget_exceeded', scope: 'session' }
                }
                if (snapBudget.limitDayCalls > 0
                  && snapBudget.dayCalls + snapBudget.pendingDayCalls + plannedCalls > snapBudget.limitDayCalls) {
                  return { allowed: false, reason: 'daily_call_budget_exceeded', scope: 'day' }
                }
              }
              return runtime.budgetCheck?.(sessionId, { pendingTokens: estTokens }) ?? { allowed: true }
            },
          })
          if (candidatePlan.feasible === true) {
            batchPlan = candidatePlan
          } else {
            skippedPlan = candidatePlan
          }
        } else if (outbound.needsChunking) {
          skippedPlan = { reason: config.multiBatchEnabled ? 'disabled_by_strategy' : 'disabled_by_config' }
        }
        const effectiveOutbound = skippedPlan
          ? {
            ...outbound,
            coverage: buildCoverageSummary({
              ...outbound.coverageInput,
              batchSkipReason: skippedPlan.reason ?? 'planning_failed',
              plannedBatches: skippedPlan.plannedBatches,
              maxBatches: skippedPlan.maxBatches,
            }),
          }
          : outbound
        const { trim, images, payloadText } = effectiveOutbound

        // 预算闸门**预检**（确认前，不占用额度）：带上本次预估消耗，
        // 已用 + 预估达到限额就停发。真正的占用在派发前由预占原子完成，
        // 所以这里只负责「别为了必然越线的调用去打扰用户确认」。
        const budget = runtime.budgetCheck?.(sessionId, {
          pendingTokens: batchPlan
            ? batchPlan.estimatedTotalTokens
            : estimateTokens({
              bytes: Buffer.byteLength(payloadText, 'utf8'),
              maxTokens: effectiveMaxOutputTokens,
            }),
        }) ?? { allowed: true }
        if (budget.allowed !== true) {
          runtime.noteTurnSkipReason?.(agent.session, 'budget_exhausted')
          runtime.recordAdvisorCall?.(sessionId, {
            status: 'unavailable',
            route,
            proactive: false,
            channel: 'tool',
            dispatched: false,
            ...baseMeta,
          })
          void writeDiag('budget:blocked', { sessionId, route, reason: budget.reason, scope: budget.scope })
          return buildResult('unavailable', { reason: budget.reason ?? 'budget_exceeded', route })
        }

        void writeDiag('payload', {
          phase,
          profile: reviewProfile,
          contextMode,
          messages: effectiveOutbound.transcriptMessages ?? trim.messages.length,
          omitted: effectiveOutbound.omittedMessages ?? trim.omitted,
          images: images.length,
          bytes: Buffer.byteLength(payloadText, 'utf8'),
          toolResults: conversation.toolResultCount,
          refinements,
          privacyTier: effectiveOutbound.tier ?? 'full',
          imagesDropped: effectiveOutbound.imagesDropped ?? 0,
          clippedMessages: effectiveOutbound.clippedMessages ?? 0,
          compactedMessages: effectiveOutbound.compactedMessages ?? 0,
          omittedMessages: effectiveOutbound.omittedMessages ?? 0,
          coverageStatus: effectiveOutbound.coverage?.status,
        })

        const replanForRoute = createRouteReplanner({
          lookupCapacity: lookupModelCapacity,
          config,
          channel: 'tool',
          primaryOutbound: effectiveOutbound,
          reviewProfile,
          advisorMode,
          imageCount: images.length,
          rebuildForCapacity: fallbackCapacity => prepareOutbound(conversation, snapshot, fallbackCapacity, true),
        })

        if (config.confirmBeforeSend || batchPlan?.feasible === true) runtime.notePrompt(turnKey)
        const activity = runtime.beginAdvisorActivity?.({ sessionId, channel: 'tool', route })
        const warnHighCost = batchPlan?.worstCaseDispatches >= 10
          && !(config.budgetMaxCallsPerSession > 0 || config.budgetMaxCallsPerDay > 0)
        const batchConfirmNotice = batchPlan
          ? (warnHighCost ? `【高调用成本】本次确认含重试和换路，最坏物理派发 ${batchPlan.worstCaseDispatches} 次，未设置会话或每日调用次数上限。\n` : '')
            + `多批审阅计划预计用量：约 ${batchPlan.estimatedTotalTokens} tokens（按计划调用估算）。`
          : ''
        const prepared = await prepareDispatch(ctx, {
          agent, config, readConfig: read, route: sessionRoute, mainModel: exec.modelSelection,
          reviewProfile, advisorMode, outbound: effectiveOutbound, batchPlan, maxOutputTokens: effectiveMaxOutputTokens,
          signal: guard.signal, versionCheck: guard.check,
          readRoute,
          activity,
          replanForRoute,
          advisorSessionId: sessionId,
          confirmNotice: batchConfirmNotice,
          // 物理派发的同步预占：并发名额 + 预算额度一次占住（每次派发各一条）；
          // 预占 TTL 与请求超时对齐，并在流式传输中按事件续期。
          reserve: payload => (typeof runtime.reserveDispatch === 'function'
            ? runtime.reserveDispatch({
              sessionId,
              bytes: payload?.bytes,
              maxTokens: payload?.maxTokens,
              maxConcurrent: read().maxConcurrentPerProfile,
              ttlMs: (read().requestTimeoutMs ?? 600000) + 60_000,
            })
            : { ok: true }),
          renewReservation: handle => { runtime.renewDispatch?.(handle) },
          settleReservation: handle => { runtime.settleDispatch?.(handle) },
          rebuild: async activeSignal => {
            const fresh = await loadSnapshot(agent.session, activeSignal, config.maxEvents)
            const freshOutbound = prepareOutbound(buildConversation(fresh.events), fresh, primaryCapacity)
            if (!batchPlan || freshOutbound.blocked) return freshOutbound
            const freshPlan = planMultiBatchReview({
              sanitizedMessages: freshOutbound.sanitizedMessages,
              inventory: freshOutbound.inventory,
              effectiveConversationBytes: freshOutbound.budgetPlan?.effectiveConversationBytes ?? config.maxConversationBytes,
              maxBatches: config.maxBatchesPerReview ?? 6,
              maxChunkRetries: config.maxChunkRetries ?? 1,
              hasFallbackRoute: typeof config.fallbackRoute === 'string' && config.fallbackRoute.trim() !== '',
              maxOutputTokens: effectiveMaxOutputTokens,
              phase,
              advisorMode,
              note: freshOutbound.note ?? '',
              slots: freshOutbound.slots,
              privacyTier: freshOutbound.tier,
              remainingTurnCalls: Math.max(0, maxInTurn - (runtime.successCountOf?.(turnKey) ?? runtime.requestCountOf(turnKey))),
            })
            return { ...freshOutbound, batchPlan: freshPlan.feasible === true ? freshPlan : undefined }
          },
        })
        if (!prepared.request) {
          activity?.finish(prepared)
          if (prepared.status === 'not_confirmed') runtime.noteDeclined?.(turnKey)
          // 用户明确不发：同一任务里自动通道（巡检、收尾审阅）不再追问。
          if (isUserDeclined(prepared.status, prepared.reason)) {
            runtime.noteUserDeclined?.(agent.session, { channel: 'tool', reason: prepared.reason })
            runtime.noteTurnSkipReason?.(agent.session, 'declined')
          }
          if (prepared.status === 'not_confirmed' || prepared.status === 'blocked_content') {
            runtime.recordAdvisorCall?.(sessionId, {
              status: prepared.status,
              route,
              proactive: false,
              channel: 'tool',
              dispatched: false,
              ...baseMeta,
            })
          }
          return buildResult(prepared.status, { reason: prepared.reason, route })
        }

        // 派发前最后一次复核：取消 / 超时 / 任务版本或实际设置变了 → 这次咨询作废。
        const beforeRequest = guard.check()
        if (beforeRequest) return buildResult(beforeRequest.status, { reason: beforeRequest.reason, route })
        if (runtime.inFlight >= config.maxConcurrentPerProfile) return buildResult('busy', { route })
        runtime.noteRequest(turnKey)
        // 饱和、取消或准备路由失败均未派发；分块、综合和换路共享同一个逻辑派发点。
        let dispatchTracked = false
        let nudgeFollowed = false
        const onPhysicalDispatch = () => {
          if (dispatchTracked) return
          dispatchTracked = true
          if (protocol === 'solve') runtime.noteSolveDispatch?.(agent.session)
          if (injectedNudge) nudgeFollowed = runtime.consumeStuckNudgeFollow?.(agent.session) === true
        }

        const startedAt = Date.now()
        const requestWindow = makePhaseSignal([guard.signal], config.requestTimeoutMs, 'request')
        let response
        let superseded = false
        let batchOutcome
        try {
          // 仅在多批计划可行且用户未改稿时走分批执行（改稿一律视为单一批准版本，绝不借分块恢复用户删去的内容）。
          if (batchPlan && prepared.request.edited !== true) {
            batchOutcome = await executeMultiBatchReview({
              plan: batchPlan,
              inventory: effectiveOutbound.inventory,
              sanitizedMessages: effectiveOutbound.sanitizedMessages,
              effectiveConversationBytes: effectiveOutbound.budgetPlan?.effectiveConversationBytes ?? config.maxConversationBytes,
              phase,
              advisorMode,
              note: effectiveOutbound.note ?? '',
              slots: effectiveOutbound.slots,
              privacyTier: effectiveOutbound.tier,
              maxOutputTokens: effectiveMaxOutputTokens,
              secretPolicy: config.secretPolicy,
              redactBeforeSend: config.redactBeforeSend,
              signal: requestWindow.signal,
              guardCheck: guard.check,
              dispatchBatch: async (batchPayloadText, meta) => {
                // 分块与综合请求各自独立，禁用单次整包 replanForRoute 防止换路把整段会话写回单块。
                const batchRes = await requestAdvisor(ctx, {
                  ...prepared.request,
                  onPhysicalDispatch,
                  replanForRoute: undefined,
                  payloadText: batchPayloadText,
                  payloadMessages: undefined,
                  images: meta.kind === 'chunk' && meta.batchIndex === 0 ? prepared.request.images : Object.freeze([]),
                  signal: requestWindow.signal,
                })
                const batchHandles = batchRes.reservations ?? []
                if (meta.kind === 'chunk' && batchRes.dispatched === true) {
                  runtime.recordAdvisorCall?.(sessionId, {
                    status: batchRes.status,
                    physicalOnly: true,
                    route,
                    proactive: false,
                    channel: 'tool',
                    dispatched: true,
                    payloadBytes: batchRes.payloadBytes,
                    ...batchRes.usage === undefined ? {} : { usage: sanitizeUsage(batchRes.usage) },
                    ...baseMeta,
                  })
                }
                // 逐批先记账后立即结算该批预占，避免单并发上限自锁且让后续批次实时看到已耗额度。
                if (meta.kind === 'chunk') {
                  runtime.settleDispatches?.(batchHandles)
                } else {
                  reservations.push(...batchHandles)
                }
                return batchRes
              },
              parseBatchOutput: text => parseAdvisorOutput(text, { maxBodyBytes: config.maxResponseBytes }),
              parseSynthesisOutput: text => parseAdvisorOutput(text, { maxBodyBytes: config.maxResponseBytes }),
            })
            superseded = guard.signal.aborted
            if (batchOutcome.status === 'ok') {
              response = {
                ...batchOutcome.response,
                dispatched: batchOutcome.totalDispatches > 0,
              }
            } else {
              response = {
                status: batchOutcome.status,
                reason: batchOutcome.reason,
                failureKind: batchOutcome.failureKind,
                failureText: batchOutcome.failureText,
                dispatched: batchOutcome.totalDispatches > 0,
                payloadBytes: batchOutcome.totalPayloadBytes,
                usage: batchOutcome.usage,
              }
            }
          } else {
            response = await requestAdvisor(ctx, { ...prepared.request, onPhysicalDispatch, signal: requestWindow.signal })
            reservations = response.reservations ?? []
            superseded = guard.signal.aborted
          }
          if (!superseded && requestWindow.signal.aborted) {
            // 保留流中止前已收集的 usage / fallbackUsed / observation / payloadBytes，不整对象覆写。
            response = {
              ...response,
              status: 'timeout',
              reason: 'request_timeout',
              failureKind: 'timeout',
              failureText: failureText('timeout'),
            }
          }
        } finally {
          requestWindow.dispose()
        }

        const durationMs = Date.now() - startedAt
        // 走了备用路由：这次调用实际由另一条路由服务，日志与结果都标出来。
        const effectiveRoute = response.fallbackUsed === undefined
          ? route
          : `${response.fallbackUsed.provider}/${response.fallbackUsed.model}`
        if (response.fallbackUsed !== undefined) {
          runtime.recordAdvisorFallback?.({
            sessionId,
            channel: 'tool',
            from: route,
            to: effectiveRoute,
            reason: response.failureKind ?? 'unknown',
          })
          void writeDiag('route_fallback', {
            sessionId,
            from: route,
            to: effectiveRoute,
            reason: response.failureKind ?? 'unknown',
          })
        }

        const effectiveReq = response.effectiveRequest
          ? { ...prepared.request, ...response.effectiveRequest }
          : prepared.request
        const effectiveProvider = response.fallbackUsed?.provider ?? sessionRoute.provider
        const resolvedMaxOutputTokens = effectiveReq.maxTokens ?? effectiveMaxOutputTokens
        const resolvedMaxOutputTokensSource = effectiveReq.maxOutputTokensSource ?? effectiveMaxOutputTokensSource
        // 多批模式下各 chunk 已独立记过单次账，最终记录只计入综合那一次的物理派发与用量，绝不双计 token。
        const recordDispatched = batchOutcome !== undefined
          ? batchOutcome.synthesisDispatch?.dispatched === true
          : response.dispatched === true
        const recordPayloadBytes = batchOutcome !== undefined
          ? batchOutcome.synthesisDispatch?.payloadBytes
          : response.payloadBytes
        const recordRawUsage = batchOutcome !== undefined
          ? batchOutcome.synthesisDispatch?.usage
          : response.usage
        const sanitizedRecordUsage = recordRawUsage === undefined ? undefined : sanitizeUsage(recordRawUsage)
        const callMeta = {
          ...baseMeta,
          dispatchTracked,
          nudgeFollowed,
          dispatched: recordDispatched,
          ...(recordPayloadBytes === undefined ? {} : { payloadBytes: recordPayloadBytes }),
          edited: prepared.request.edited === true,
        }
        // 返回后复核任务版本与实际设置：顾问可能是在用户已经发完新消息之后才返回的，
        // 此时它的建议属于旧任务——零送达（不记成功额度、不推进覆盖），
        // 但**已派发的资源照记**（usage 进决策日志）。
        const afterResponse = superseded ? undefined : guard.check()
        if (superseded || afterResponse !== undefined) {
          const blocked = superseded
            ? (isPhaseTimeout(guard.signal.reason)
              ? { status: 'timeout', reason: 'request_timeout' }
              : { status: 'cancelled', reason: 'superseded_while_streaming' })
            : afterResponse
          runtime.recordAdvisorCall?.(sessionId, {
            status: blocked.status,
            route: effectiveRoute,
            durationMs,
            proactive: false,
            failureKind: blocked.status === 'timeout' ? 'timeout' : 'cancelled',
            ...sanitizedRecordUsage === undefined ? {} : { usage: sanitizedRecordUsage },
            ...callMeta,
          })
          return buildResult(blocked.status, { reason: blocked.reason, route: effectiveRoute, durationMs })
        }
        if (response.status !== 'ok') {
          const rawCode = response.code ?? response.failure?.code
          const code = typeof rawCode === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(rawCode) ? rawCode : undefined
          const failedOutputTruncation = response.status === 'truncated'
            ? buildOutputTruncation(response, undefined, {
              maxOutputTokens: resolvedMaxOutputTokens,
              maxOutputTokensSource: resolvedMaxOutputTokensSource,
              maxResponseBytes: config.maxResponseBytes,
            })
            : undefined
          const failedDiagnostics = buildOutputDiagnostics({
            provider: effectiveProvider,
            response,
            partialReasons: failedOutputTruncation?.causes ?? [],
            maxOutputTokens: resolvedMaxOutputTokens,
            maxOutputTokensSource: resolvedMaxOutputTokensSource,
            maxResponseBytes: config.maxResponseBytes,
            hostVisibility: 'not_delivered',
          })
          const effectiveFailureText = response.status === 'truncated' && response.reason === 'max_tokens'
            ? `${response.failureText ?? failureText('truncated_output')}（当前输出上限 maxTokens=${resolvedMaxOutputTokens}，来源=${resolvedMaxOutputTokensSource}，思考过程可能占满额度，可在配置中调大 maxOutputTokens 或移除旧显式上限以启用动态预算）`
            : response.failureText
          runtime.recordAdvisorCall?.(sessionId, {
            status: response.status,
            route: effectiveRoute,
            durationMs,
            proactive: false,
            failureKind: response.failureKind,
            ...(failedOutputTruncation === undefined ? {} : { outputTruncation: failedOutputTruncation }),
            outputDiagnostics: failedDiagnostics,
            // 已派发的资源照记：失败/被取消的调用也可能已经花掉了 token。
            ...sanitizedRecordUsage === undefined ? {} : { usage: sanitizedRecordUsage },
            ...callMeta,
          })
          void writeDiag('route_failure', {
            sessionId,
            route: effectiveRoute,
            status: response.status,
            reason: response.reason,
            code,
            failureKind: response.failureKind,
            ...(failedOutputTruncation === undefined ? {} : { outputTruncation: failedOutputTruncation }),
            outputDiagnostics: failedDiagnostics,
            httpStatus: Number.isInteger(response.failure?.status) ? response.failure.status : undefined,
            ...response.observation === undefined ? {} : { observation: response.observation },
          })
          return buildResult(response.status, {
            reason: response.reason,
            ...code === undefined ? {} : { code },
            ...response.failureKind === undefined ? {} : { failureKind: response.failureKind },
            ...effectiveFailureText === undefined ? {} : { failureText: effectiveFailureText },
            ...(failedOutputTruncation === undefined ? {} : { truncated: true, outputTruncation: failedOutputTruncation }),
            ...response.fallbackTried === undefined
              ? {}
              : { fallbackRoute: `${response.fallbackTried.provider}/${response.fallbackTried.model}` },
            route: effectiveRoute,
            durationMs,
          })
        }
        if (response.observation !== undefined) {
          void writeDiag('route_observation', { route: effectiveRoute, observation: response.observation })
        }

        const parsed = batchOutcome?.parsed ?? parseAdvisorOutput(response.text, { maxBodyBytes: config.maxResponseBytes })
        if (!parsed.ok) {
          const invalidDiagnostics = buildOutputDiagnostics({
            provider: effectiveProvider,
            response,
            parsed,
            partialReasons: [],
            maxOutputTokens: resolvedMaxOutputTokens,
            maxOutputTokensSource: resolvedMaxOutputTokensSource,
            maxResponseBytes: config.maxResponseBytes,
            hostVisibility: 'not_delivered',
          })
          runtime.recordAdvisorCall?.(sessionId, {
            status: 'invalid_output',
            route: effectiveRoute,
            durationMs,
            proactive: false,
            failureKind: 'unparsable_output',
            outputDiagnostics: invalidDiagnostics,
            ...sanitizedRecordUsage === undefined ? {} : { usage: sanitizedRecordUsage },
            ...callMeta,
          })
          return buildResult('invalid_output', { reason: parsed.reason, route: effectiveRoute, durationMs })
        }

        const finalCoverage = batchOutcome?.batchSummary !== undefined
          ? buildCoverageSummary({
            inventory: effectiveOutbound.inventory,
            strategy: effectiveStrategy,
            tierRestricted: effectiveOutbound.tier === 'summary' && effectiveOutbound.tierDroppedMessages > 0,
            imagesMissing: effectiveReq.imagesMissing === true || response.imagesOmitted === true,
            batchSummary: batchOutcome.batchSummary,
          })
          : Object.freeze({ ...effectiveReq.coverage, totalDispatches: response.totalDispatches ?? 1 })
        const effectivePayloadTruncated = batchOutcome?.batchSummary !== undefined
          ? (batchOutcome.coverageCheck?.complete !== true)
          : effectiveReq.payloadTruncated
        const requestForPartial = {
          ...effectiveReq,
          coverage: finalCoverage,
          payloadTruncated: effectivePayloadTruncated,
        }
        const partialReasons = partialReasonsOf(requestForPartial, response, parsed)
        const outputTruncation = buildOutputTruncation(response, parsed, {
          maxOutputTokens: resolvedMaxOutputTokens,
          maxOutputTokensSource: resolvedMaxOutputTokensSource,
          maxResponseBytes: config.maxResponseBytes,
        })
        const outputDiagnostics = buildOutputDiagnostics({
          provider: effectiveProvider,
          response,
          parsed,
          partialReasons,
          maxOutputTokens: resolvedMaxOutputTokens,
          maxOutputTokensSource: resolvedMaxOutputTokensSource,
          maxResponseBytes: config.maxResponseBytes,
          hostVisibility: 'unknown',
        })
        const partial = partialReasons.length > 0
        const verdict = partial ? 'insufficient_evidence' : parsed.verdict
        const advice = partial && isNoConcerns(parsed.text) ? 'Incomplete review; no conclusion.' : parsed.text
        // 已收到可用正文就计入成功额度；只有完整且未删减改稿的结论才按发包快照推进完整覆盖。
        runtime.noteSuccess?.(turnKey)
        if (!partial) {
          runtime.noteConsultCovered?.(agent.session, {
            coverage: snapshotCoverage,
            phase,
            protocol,
            scope: effectiveOutbound.tier ?? 'full',
            limited: prepared.request.edited === true,
          })
        }

        // 改进轮次：顾问自评完成度低于阈值时附跟进提示，并放宽本轮额度。
        const confidence = readConfidence(parsed.text)
        const nextRefinement = refinements + 1
        const refine = shouldRefine({
          confidence,
          enabled: config.refineEnabled,
          threshold: config.refineThreshold,
          refinements,
          max: config.maxRefinements,
        })
        if (refine) runtime.noteRefinement(turnKey)
        const refinement = refine
          ? buildRefinementPrompt({
            confidence: confidence ?? 0,
            refinement: nextRefinement,
            max: config.maxRefinements,
            advice: parsed.text,
          })
          : undefined

        const totalUsage = response.totalUsage ?? response.usage
        const sanitizedUsage = totalUsage === undefined ? undefined : sanitizeUsage(totalUsage)
        const decisionId = runtime.reserveDecisionId?.() ?? ''
        runtime.recordAdvisorCall?.(sessionId, {
          ...(decisionId === '' ? {} : { id: decisionId }),
          status: 'ok',
          verdict,
          partialReasons,
          inputTruncation: effectivePayloadTruncated ? effectiveReq.inputTruncation : undefined,
          outputTruncation,
          outputDiagnostics,
          coverage: finalCoverage,
          route: effectiveRoute,
          durationMs,
          ...(sanitizedRecordUsage === undefined ? {} : { usage: sanitizedRecordUsage }),
          proactive: false,
          channel: 'tool',
          advice,
          ...callMeta,
        })
        void writeDiag('usage', {
          route: effectiveRoute,
          ...response.fallbackUsed === undefined ? {} : { fallbackFrom: route },
          phase,
          profile: reviewProfile,
          contextMode,
          verdict,
          partialReasons,
          outputDiagnostics,
          coverageStatus: finalCoverage?.status,
          durationMs,
          ...(sanitizedUsage === undefined ? {} : { usage: sanitizedUsage }),
        })

        return buildResult('ok', {
          ...(decisionId === '' ? {} : { decisionId }),
          verdict,
          partialReasons,
          advice,
          truncated: parsed.truncated || response.truncated === true,
          ...(outputTruncation !== undefined ? { outputTruncation } : {}),
          payloadTruncated: effectivePayloadTruncated,
          ...(effectivePayloadTruncated && effectiveReq.inputTruncation !== undefined
            ? { inputTruncation: effectiveReq.inputTruncation }
            : {}),
          ...(finalCoverage !== undefined ? { coverage: finalCoverage } : {}),
          ...confidence === undefined ? {} : { confidence },
          ...refinement === undefined ? {} : { refinement },
          route: effectiveRoute,
          durationMs,
          ...sanitizedUsage === undefined ? {} : { usage: sanitizedUsage },
        })
      } finally {
        // 预占在**记账之后**结算：先有实际用量，再归还估算额度。
        // 幂等，重复结算不会把额度算两遍。
        runtime.settleDispatches?.(reservations)
        guard.dispose()
      }
    },
  }
}

/** 供外部与测试复用的渲染函数与确认按钮文案。 */
export { renderConversation, CONFIRM_LABEL }
