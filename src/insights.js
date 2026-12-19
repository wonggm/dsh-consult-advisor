/**
 * 效果观测层：把「顾问到底有没有用」变成可跨会话汇总的事实。
 *
 * 它把三件事接在一起：
 *
 *   1. **决策日志**（`decision-log.js`）：每次介入的元数据落盘；
 *   2. **采纳推断**（`adoption.js`）：送达之后主模型做了什么，决定这条建议算不算数；
 *   3. **预算闸门**（`budget.js`）：会话/日两个维度的次数与 token 上限。
 *
 * 三者共用一条时间线，所以它们必须由同一个对象持有，否则「谁先谁后」说不清：
 * 例如预算要按**日志里的今日用量**判（跨重启有效），而日志又需要知道这次调用
 * 到底成没成功。
 *
 * 写入时机
 * --------
 * - `record()`：一次顾问请求**有了结局**之后调用（无论成功、失败还是被丢弃）；
 * - `noteResponse()`：采纳推断给出结论之后调用，把结论补写成一条 response 记录。
 *
 * 两者都只写元数据与建议哈希，正文永远不落盘。
 */

import { CHANNEL, RESPONSE, createAdoptionTracker } from './adoption.js'
import { createBudgetGuard } from './budget.js'
import { unwrapToolCall } from './conversation.js'
import { isShadowVerifier, parseCallArgs, verificationOutcome } from './stuck-detector.js'
import { PARTIAL_REASONS } from './advisor-protocol.js'
import { createDecisionLog, dayKey, hashAdvice, isDispatchedDecision } from './decision-log.js'

/** 决策日志允许落盘的策略/协议/阶段/触发/上下文白名单（只存固定枚举与非负数字，绝不落正文）。 */
const ALLOWED_STRATEGIES = new Set(['minimax', 'breakthrough', 'proactive'])
const ALLOWED_PROTOCOLS = new Set(['solve', 'audit', 'checkpoint', 'silent-review'])
const ALLOWED_PHASES = new Set(['plan', 'stuck', 'pivot', 'final', 'solve', 'decide', 'review'])
const ALLOWED_TRIGGERS = new Set(['manual', 'stuck_nudge', 'periodic', 'final', 'proactive_fallback', 'explicit_audit'])
const ALLOWED_COMPAT = new Set(['legacy_default'])
const ALLOWED_DECISION_REASONS = new Set(['focus_too_long'])
const ALLOWED_NUDGE_EXPOSURE = new Set(['injected', 'candidate_only', 'none', 'unknown'])
const ALLOWED_CONTEXT_MODES = new Set(['full', 'compact'])
const ALLOWED_WORK_UNITS = new Set(['tools', 'activity'])

const COMMAND_TOOLS = new Set(['pwsh', 'bash', 'shell', 'run_command', 'terminal', 'ops_bash'])

function eventText(event) {
  const content = event?.data?.message?.content ?? event?.data?.content
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content.filter(block => block?.type === 'text' && typeof block.text === 'string').map(block => block.text).join('\n')
}

/**
 * 创建观测层。
 *
 * @param {{
 *   readConfig: () => object,
 *   now?: () => number,
 *   sessionUsage?: (sessionId: string) => {totalCalls: number, totalTokens: number},
 * }} deps 依赖集合。
 * @returns {object} 观测层。
 */
export function createInsights(deps) {
  const { readConfig, now = () => Date.now(), sessionUsage = () => ({ totalCalls: 0, totalTokens: 0 }) } = deps
  const adoption = createAdoptionTracker({ now })

  // 进程内的当日计数（按已真实派发计：成功与已派发失败均计入，未派发早退不计）。
  // 它的作用是**兜底**：关掉决策日志后，日志里就没有任何记录，
  // 每日上限会退化成「永不触发」——那等于给了一个假的安全感。
  // 所以每日用量取「日志口径」与「本进程口径」的较大值：
  // 日志开着时日志是全集（它也包含本进程写的），日志关着时本进程是唯一来源。
  const dayCounters = new Map()

  /**
   * 记一次已真实派发的调用到本进程的当日计数。
   * @param {string} day 日期键。
   * @param {number|undefined} tokens 本次已知消耗的 token。
   */
  const countInProcess = (day, tokens) => {
    const current = dayCounters.get(day) ?? { calls: 0, tokens: 0 }
    current.calls += 1
    if (Number.isFinite(tokens)) current.tokens += tokens
    dayCounters.set(day, current)
  }

  // 日志与预算都读配置，但配置是易失的（用户在设置页改一下就变），
  // 所以每次使用时现读，而不是构造时读死。
  const decisionLog = {
    /**
     * 当前生效的日志写入器。
     * @returns {object} 写入器。
     */
    writer() {
      const config = readConfig() ?? {}
      return createDecisionLog({
        enabled: config.decisionLogEnabled !== false,
        path: typeof config.decisionLogPath === 'string' && config.decisionLogPath !== ''
          ? config.decisionLogPath
          : undefined,
        maxBytes: config.decisionLogMaxBytes,
        maxFiles: config.decisionLogMaxFiles,
        now,
      })
    },
  }

  const budget = createBudgetGuard({
    readConfig,
    now,
    dayKey: ts => dayKey(ts),
    sessionUsage,
    // 日志口径与本进程口径取较大值：日志开着时它是全集，
    // 日志关着时本进程是唯一来源（否则每日上限会形同虚设）。
    dayUsage: day => {
      const fromLog = decisionLog.writer().dayTotals(day)
      const inProcess = dayCounters.get(day) ?? { calls: 0, tokens: 0 }
      return {
        calls: Math.max(fromLog.calls, inProcess.calls),
        tokens: Math.max(fromLog.tokens, inProcess.tokens),
      }
    },
  })

  // 决策 id 计数器：同一进程内单调递增，配合时间戳构成可追踪的 id。
  let sequence = 0

  /**
   * 造一个决策 id。
   * @returns {string} 决策 id。
   */
  const nextId = () => {
    sequence += 1
    return `d-${now().toString(36)}-${sequence.toString(36)}`
  }

  /** 送达状态白名单（固定枚举，绝不落正文）。 */
  const DELIVERY_STATES = new Set(['committed', 'confirmed', 'failed'])
  /** 提交失败的原因码白名单（固定枚举）。 */
  const DELIVERY_REASONS = new Set(['no_inject_api', 'inject_failed'])

  /**
   * 记录一次顾问介入。
   *
   * @param {{
   *   id?: string,
   *   sessionId?: string,
   *   channel: string,
   *   status: string,
   *   route?: string,
   *   verdict?: string,
   *   outcome?: string,
   *   durationMs?: number,
   *   tokens?: number,
   *   advice?: string,
   *   severity?: object,
   *   failureKind?: string,
   *   turn?: number,
   * }} entry 本次介入的元数据。
   * @returns {string} 决策 id（未写盘时也返回，便于上层关联）。
   */
  const record = entry => {
    const config = readConfig() ?? {}
    // 调用方预留过 id（注入消息里的令牌）就用它，保证记录与令牌是同一条决策。
    const id = typeof entry?.id === 'string' && entry.id !== '' ? entry.id : nextId()
    const ts = now()
    const channel = entry?.channel ?? CHANNEL.TOOL
    const outcome = entry?.outcome
      ?? (entry?.status === 'ok' ? 'advice' : 'failed')
    const adviceHash = hashAdvice(entry?.advice)
    // 用量未知必须单列（B5）：宿主没报 usage 时**不写 tokens**，免得日志与
    // 面板把「没报」读成「这次没花钱」。调用方没表态的仍按旧口径记 0。
    const usageUnknown = entry?.usageUnknown === true
    const tokens = usageUnknown ? undefined : (Number.isFinite(entry?.tokens) ? entry.tokens : 0)
    // 缓存两桶与未缓存输入、输出一起单列：只留合计就看不出下一次调用能省多少。
    const usageBucket = key => (Number.isFinite(entry?.[key]) && entry[key] >= 0 ? Math.floor(entry[key]) : undefined)
    const usageBuckets = usageUnknown
      ? {}
      : Object.fromEntries(['inputTokens', 'cacheReadTokens', 'cacheWriteTokens', 'outputTokens']
        .map(key => [key, usageBucket(key)])
        .filter(([, value]) => value !== undefined))
    const status = entry?.status ?? 'unknown'
    // 本进程计数：与 decision-log.dayTotals 同口径——已真实派发的成功与失败均计入，
    // 未派发的早退（dispatched: false 或前置拦截）不计。独立于日志，关掉日志时每日上限依然有效。
    if (isDispatchedDecision({ dispatched: entry?.dispatched, status })) {
      countInProcess(dayKey(ts), usageUnknown ? undefined : tokens)
    }
    if (config.decisionLogEnabled === false) return id
    const writer = decisionLog.writer()
    const strategy = typeof entry?.strategy === 'string' && ALLOWED_STRATEGIES.has(entry.strategy) ? entry.strategy : undefined
    const protocol = typeof entry?.protocol === 'string' && ALLOWED_PROTOCOLS.has(entry.protocol) ? entry.protocol : undefined
    const phase = typeof entry?.phase === 'string' && ALLOWED_PHASES.has(entry.phase) ? entry.phase : undefined
    const trigger = typeof entry?.trigger === 'string' && ALLOWED_TRIGGERS.has(entry.trigger) ? entry.trigger : undefined
    const compat = typeof entry?.compat === 'string' && ALLOWED_COMPAT.has(entry.compat) ? entry.compat : undefined
    const reason = typeof entry?.reason === 'string' && ALLOWED_DECISION_REASONS.has(entry.reason) ? entry.reason : undefined
    const nudgeExposure = typeof entry?.nudgeExposure === 'string' && ALLOWED_NUDGE_EXPOSURE.has(entry.nudgeExposure)
      ? entry.nudgeExposure
      : undefined
    const contextMode = typeof entry?.contextMode === 'string' && ALLOWED_CONTEXT_MODES.has(entry.contextMode) ? entry.contextMode : undefined
    const workUnit = typeof entry?.workUnit === 'string' && ALLOWED_WORK_UNITS.has(entry.workUnit) ? entry.workUnit : undefined
    const payloadBytes = Number.isFinite(entry?.payloadBytes) && entry.payloadBytes >= 0 ? Math.floor(entry.payloadBytes) : undefined
    const workDelta = Number.isFinite(entry?.workDelta) && entry.workDelta >= 0 ? Math.floor(entry.workDelta) : undefined
    const humanGeneration = Number.isFinite(entry?.humanGeneration) && entry.humanGeneration >= 0
      ? Math.floor(entry.humanGeneration)
      : undefined
    const strategyEpoch = Number.isFinite(entry?.strategyEpoch) && entry.strategyEpoch >= 0
      ? Math.floor(entry.strategyEpoch)
      : undefined
    const partialReasons = PARTIAL_REASONS.filter(reason => Array.isArray(entry?.partialReasons) && entry.partialReasons.includes(reason))
    writer.append({
      kind: 'decision',
      id,
      sessionId: typeof entry?.sessionId === 'string' ? entry.sessionId : '',
      channel,
      status,
      ...(reason === undefined ? {} : { reason }),
      ...(entry?.focusLimit === undefined ? {} : { focusLimit: entry.focusLimit }),
      outcome,
      ...(partialReasons.length ? { partialReasons } : {}),
      ...entry?.inputTruncation === undefined ? {} : { inputTruncation: entry.inputTruncation },
      ...entry?.outputTruncation === undefined ? {} : { outputTruncation: entry.outputTruncation },
      ...entry?.outputDiagnostics === undefined ? {} : { outputDiagnostics: entry.outputDiagnostics },
      ...entry?.coverage === undefined ? {} : { coverage: entry.coverage },
      ...entry?.verdict === undefined ? {} : { verdict: entry.verdict },
      ...entry?.route === undefined ? {} : { route: entry.route },
      ...Number.isFinite(entry?.durationMs) ? { durationMs: entry.durationMs } : {},
      ...usageUnknown ? { usageUnknown: true } : { tokens },
      ...usageBuckets,
      adviceHash,
      adviceChars: typeof entry?.advice === 'string' ? entry.advice.length : 0,
      // 严重度门限的元数据：只有计数与固定枚举（decision-log 侧再白名单化一次）。
      ...entry?.severity === undefined ? {} : { severity: entry.severity },
      // 独立复核元数据：协议/阶段/隔离/谱系/证据包版本与计数（decision-log 侧再白名单化一次）。
      ...entry?.audit === undefined ? {} : { audit: entry.audit },
      // 失败类别：固定枚举之一（见 src/failure.js），不含上游原文。
      ...entry?.failureKind === undefined ? {} : { failureKind: entry.failureKind },
      ...strategy === undefined ? {} : { strategy },
      ...protocol === undefined ? {} : { protocol },
      ...phase === undefined ? {} : { phase },
      ...trigger === undefined ? {} : { trigger },
      ...compat === undefined ? {} : { compat },
      ...nudgeExposure === undefined ? {} : { nudgeExposure },
      ...contextMode === undefined ? {} : { contextMode },
      ...workUnit === undefined ? {} : { workUnit },
      ...payloadBytes === undefined ? {} : { payloadBytes },
      ...workDelta === undefined ? {} : { workDelta },
      ...humanGeneration === undefined ? {} : { humanGeneration },
      ...strategyEpoch === undefined ? {} : { strategyEpoch },
      ...typeof entry?.dispatched === 'boolean' ? { dispatched: entry.dispatched } : {},
      ...typeof entry?.edited === 'boolean' ? { edited: entry.edited } : {},
      ...entry?.turn === undefined ? {} : { turn: entry.turn },
      day: dayKey(ts),
    })
    // 有建议（含 partial 已注入可用意见）才需要等采纳信号；静默、门限拦截与失败都没有「后续动作」可言。
    if ((outcome === 'advice' || outcome === 'partial') && adviceHash !== '') {
      adoption.note(entry?.sessionId, {
        id,
        channel,
        adviceHash,
        turn: entry?.turn,
      })
    }
    return id
  }

  /**
   * 记录一次送达状态（`committed` / `confirmed` / `failed`）。
   *
   * 决策记录写的是「顾问这一轮给出了什么」，送达记录写的是「那条建议**到底送没送到**」。
   * 两者必须分开：顾问给出建议 ≠ 主模型收到建议，更 ≠ 用户看到建议。
   * 日志是只追加的，所以送达状态各自成条，不改写已经落盘的决策记录。
   *
   * 只写元数据：决策 id、会话 id、通道、状态与固定原因码。**正文一个字节都不进盘**。
   *
   * @param {{id: string, state: string, sessionId?: string, channel?: string, reason?: string}} entry 送达信息。
   * @returns {boolean} 是否真的写盘。
   */
  const recordDelivery = entry => {
    const config = readConfig() ?? {}
    const id = typeof entry?.id === 'string' ? entry.id : ''
    if (id === '') return false
    if (!DELIVERY_STATES.has(entry?.state)) return false
    if (config.decisionLogEnabled === false) return false
    const reason = typeof entry?.reason === 'string' && DELIVERY_REASONS.has(entry.reason) ? entry.reason : undefined
    return decisionLog.writer().append({
      kind: 'delivery',
      id,
      sessionId: typeof entry?.sessionId === 'string' ? entry.sessionId : '',
      channel: typeof entry?.channel === 'string' ? entry.channel : CHANNEL.TOOL,
      state: entry.state,
      ...reason === undefined ? {} : { reason },
      day: dayKey(now()),
    })
  }

  /**
   * 记录一次**降级路由切换**（主路由失败 → 换用户配置的备用路由再试一次）。
   *
   * 这是独立于 `decision` 的第三种记录类型：它记的不是一次顾问调用，而是
   * 「这次是靠备用路由才拿到意见的」这个事实。字段只有路由名与失败类别，
   * **不含任何正文**。
   *
   * @param {{sessionId?: string, channel?: string, from: string, to: string, reason: string, status?: string}} entry 切换信息。
   * @returns {string} 记录 id。
   */
  const recordFallback = entry => {
    const config = readConfig() ?? {}
    const id = nextId()
    if (config.decisionLogEnabled === false) return id
    decisionLog.writer().append({
      kind: 'fallback',
      id,
      sessionId: typeof entry?.sessionId === 'string' ? entry.sessionId : '',
      channel: typeof entry?.channel === 'string' ? entry.channel : CHANNEL.TOOL,
      from: typeof entry?.from === 'string' ? entry.from : '',
      to: typeof entry?.to === 'string' ? entry.to : '',
      reason: typeof entry?.reason === 'string' ? entry.reason : '',
      ...entry?.status === undefined ? {} : { status: entry.status },
      day: dayKey(now()),
    })
    return id
  }

  /**
   * 记录一次**用户主动忽略**某条顾问建议。
   *
   * 用户点「忽略」是明确处置，汇总为 `ignored` 并优先于模型行为证据。
   *
   * 因此这里写一条**独立**的 `kind:'ignore'` 记录，而不是改写推断写出的 `response`：
   * 决策日志是**只追加**的，`response` 记录由采纳推断独占写入，用户动作另起一种
   * 记录类型，两者互不覆盖，事后可分别统计（见 `scripts/report.mjs`）。
   *
   * 只写元数据：决策 id、会话 id、路由、日期。**建议正文一个字节都不进盘**。
   *
   * @param {{sessionId?: string, decisionId?: string, route?: string}} entry 忽略信息。
   * @returns {{id: string, recorded: boolean}} 记录 id 与是否真的落盘。
   */
  const recordIgnore = entry => {
    const config = readConfig() ?? {}
    const id = nextId()
    const decisionId = typeof entry?.decisionId === 'string' ? entry.decisionId : ''
    if (config.decisionLogEnabled === false) return { id, recorded: false }
    decisionLog.writer().append({
      kind: 'ignore',
      id,
      decisionId,
      sessionId: typeof entry?.sessionId === 'string' ? entry.sessionId : '',
      // 兼容历史 ignore 记录；报告按 kind 和 decisionId 单列 ignored。
      response: RESPONSE.NONE,
      ...entry?.route === undefined ? {} : { route: entry.route },
      day: dayKey(now()),
    })
    return { id, recorded: true }
  }

  /**
   * 记录一次**独立复核的处置回执**（主模型对每条风险 id 说了怎么处理）。
   *
   * 这是 `kind:'audit-disposition'` 的第四种记录类型：它记的不是一次顾问调用，
   * 而是「这次复核的异议到底有没有被逐项回应」。**只有计数与固定动作枚举**，
   * 风险 id、理由与引用一个字节都不进盘。
   *
   * 没收到回执的条目就是未决：它们按 `unresolved` 计数如实落盘，
   * 绝不会被归成「已处理」或「无异议」。
   *
   * @param {{id?: string, sessionId?: string, receipts?: readonly object[], missing?: readonly string[]}} entry 回执信息。
   * @returns {boolean} 是否真的写盘。
   */
  const recordAuditDisposition = entry => {
    const config = readConfig() ?? {}
    if (config.decisionLogEnabled === false) return false
    const id = typeof entry?.id === 'string' ? entry.id : ''
    if (id === '') return false
    const receipts = Array.isArray(entry?.receipts) ? entry.receipts : []
    const missing = Array.isArray(entry?.missing) ? entry.missing : []
    const actions = { accept: 0, partial: 0, maintain: 0, defer: 0 }
    for (const receipt of receipts) {
      const action = receipt?.action
      if (typeof action === 'string' && Object.hasOwn(actions, action)) actions[action] += 1
    }
    return decisionLog.writer().append({
      kind: 'audit-disposition',
      id,
      sessionId: typeof entry?.sessionId === 'string' ? entry.sessionId : '',
      receipts: receipts.length,
      unresolved: missing.length,
      actions,
      day: dayKey(now()),
    })
  }

  /**
   * 记录一次建议后的行为或明确处置。
   *
   * @param {{id: string, response: string, disposition?: string, sessionId?: string}} entry 结论。
   */
  const noteResponse = entry => {
    const config = readConfig() ?? {}
    if (config.decisionLogEnabled === false) return
    if (typeof entry?.id !== 'string' || entry.id === '') return
    decisionLog.writer().append({
      kind: 'response',
      id: entry.id,
      ...entry?.sessionId === undefined ? {} : { sessionId: entry.sessionId },
      response: entry?.response ?? RESPONSE.UNOBSERVED,
      disposition: entry?.disposition,
    })
  }

  /**
   * 记录一条回合级分母摘要（含零调用回合）：只写固定枚举与非负数字，正文不落盘。
   * @param {object} entry 回合摘要。
   * @returns {boolean} 是否落盘。
   */
  const recordTurnSummary = entry => {
    const config = readConfig() ?? {}
    if (config.decisionLogEnabled === false) return false
    return decisionLog.writer().append({
      kind: 'turn',
      sessionId: typeof entry?.sessionId === 'string' ? entry.sessionId : '',
      ...entry?.turn === undefined ? {} : { turn: entry.turn },
      ...entry?.humanGeneration === undefined ? {} : { humanGeneration: entry.humanGeneration },
      ...entry?.strategy === undefined ? {} : { strategy: entry.strategy },
      ...entry?.strategyEpoch === undefined ? {} : { strategyEpoch: entry.strategyEpoch },
      calls: entry?.calls ?? 0,
      dispatched: entry?.dispatched ?? 0,
      delivered: entry?.delivered ?? 0,
      workTools: entry?.workTools ?? 0,
      mutatingTools: entry?.mutatingTools ?? 0,
      ...entry?.deliveryClass === undefined ? {} : { deliveryClass: entry.deliveryClass },
      nudgeInjected: entry?.nudgeInjected ?? 0,
      nudgeFollowed: entry?.nudgeFollowed ?? 0,
      nudgeSucceeded: entry?.nudgeSucceeded,
      totalSteps: entry?.totalSteps,
      firstSolveStep: entry?.firstSolveStep,
      solveSteps: entry?.solveSteps,
      shadowScore: entry?.shadowScore,
      shadowPeak: entry?.shadowPeak,
      shadowSteps: entry?.shadowSteps,
      shadowWeak: entry?.shadowWeak,
      shadowStrong: entry?.shadowStrong,
      shadowSignal: entry?.shadowSignal,
      declined: entry?.declined === true,
      skipReason: entry?.skipReason ?? 'none',
      day: dayKey(now()),
    })
  }

  /**
   * 观察一次会话事件，产出采纳结论。
   *
   * @param {{id?: string, sessionId?: string}} session 会话对象。
   * @param {object} event 会话事件。
   */
  const observeEvent = (session, event) => {
    const sessionId = typeof session?.id === 'string' ? session.id : undefined
    if (sessionId === undefined) return
    if (event?.type === 'user/message' && event.data?.source?.kind === 'user') {
      // 新任务开始前结清旧建议，并清空上一轮的验证基线。
      settleTurn(session)
      return
    }
    if (event?.type === 'tool/call') {
      const rawArgs = event.data?.arguments ?? event.data?.args ?? event.data?.input
      const effective = unwrapToolCall(event.data?.name, rawArgs)
      if (effective.name === 'consult_advisor') return
      const callId = event.data?.callId
      const args = COMMAND_TOOLS.has(effective.name) ? parseCallArgs(effective.args) : undefined
      const verifierKey = typeof callId === 'string' && isShadowVerifier(args?.command)
        ? hashAdvice(JSON.stringify([effective.name, args.workdir, args.cwd, args.command.trim()])) : undefined
      adoption.observeToolCall(sessionId, effective.name, effective.args, { callId, verifierKey })
      return
    }
    if (event?.type === 'tool/result') {
      const message = event.data?.message ?? event.data
      const source = message?.source ?? event.data?.source
      adoption.observeDisposition(sessionId, source)
      const callId = source?.callId
      if (adoption.hasCheck(sessionId, callId)) {
        adoption.observeToolResult(sessionId, { callId, outcome: verificationOutcome(eventText(event), message.isError === true) })
      }
      return
    }
    if (event?.type === 'assistant/message') {
      const source = event.data?.message?.source ?? event.data?.source
      adoption.observeAssistantMessage(sessionId, {
        hasText: eventText(event).trim() !== '',
        decisionId: source?.decisionId,
        disposition: source?.disposition,
      })
    }
  }

  /**
   * 回合结束：把还没等到信号的记录结为「未观察到采纳」。
   *
   * @param {{id?: string, sessionId?: string}} session 会话对象。
   */
  const settleTurn = session => {
    const sessionId = typeof session?.id === 'string' ? session.id : undefined
    if (sessionId === undefined) return
    for (const record of adoption.settle(sessionId)) {
      noteResponse({ id: record.id, response: record.response, disposition: record.disposition, sessionId })
    }
  }

  /**
   * 记录宿主修剪对主模型可见性的变更（与插件本地完整返回分开记录，绝不落正文）。
   * @param {{id?: string, sessionId?: string, callId?: string, channel?: string, hostVisibility: string,
   *   originalSeq?: number, replacementSeq?: number, fullChars?: number, visibleChars?: number}} entry
   * @returns {boolean} 是否写入。
   */
  const recordHostVisibility = entry => {
    const config = readConfig() ?? {}
    if (config.decisionLogEnabled === false) return false
    if (entry === null || typeof entry !== 'object') return false
    return decisionLog.writer().append({
      kind: 'host-visibility',
      ...(typeof entry.id === 'string' && entry.id !== '' ? { id: entry.id } : {}),
      sessionId: typeof entry.sessionId === 'string' ? entry.sessionId : '',
      ...(typeof entry.callId === 'string' && entry.callId !== '' ? { callId: entry.callId } : {}),
      channel: typeof entry.channel === 'string' ? entry.channel : CHANNEL.TOOL,
      hostVisibility: entry.hostVisibility,
      ...(Number.isSafeInteger(entry.originalSeq) ? { originalSeq: entry.originalSeq } : {}),
      ...(Number.isSafeInteger(entry.replacementSeq) ? { replacementSeq: entry.replacementSeq } : {}),
      ...(Number.isSafeInteger(entry.fullChars) ? { fullChars: entry.fullChars } : {}),
      ...(Number.isSafeInteger(entry.visibleChars) ? { visibleChars: entry.visibleChars } : {}),
      day: dayKey(now()),
    })
  }

  return {
    record,
    // 与逻辑审阅共享预算账本，但不触发建议采纳追踪。
    recordPhysicalAttempt: entry => record({ ...entry, outcome: 'physical_attempt' }),
    recordDelivery,
    recordHostVisibility,
    recordAuditDisposition,
    /**
     * 预留一个决策 id（不落盘）：注入消息里的令牌必须先于提交存在。
     * @returns {string} 决策 id。
     */
    reserveId: nextId,
    recordFallback,
    recordIgnore,
    recordTurnSummary,
    noteResponse,
    observeEvent,
    settleTurn,
    budget,
    /**
     * 决策日志写入器（惰性：构造时读配置会碰到尚未初始化的宿主状态）。
     * @returns {object} 写入器。
     */
    get decisionLog() {
      return decisionLog.writer()
    },
  }
}
