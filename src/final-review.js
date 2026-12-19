/**
 * 交付前收尾审阅（对齐上游 minimax-code 0.8.5 `advisor-review.ts` 的 `createFinalReviewHook`）。
 *
 * 上游的做法：主模型写出本回合最终回复之后，运行时强制做一次顾问审阅；有建议则回合
 * **不结束**，建议作为 follow-up 交回主模型重写回复。这正是本插件 P0 的正解——
 * 「模型不愿主动调工具」换成「宿主在收尾处确定性调一次」。
 *
 * DSH 上的落点
 * ------------
 * 宿主没有「回复发出去之前」这个钩子，但有等价的 `agent/turn-stopping`：
 * 它的文档写明「回合将要关闭，模型不欠任何回复……一个反对的监听器可以 steer
 * （`agent.steer(...)`），机器随后重读收件箱：新鲜的 steer 会再跑一步，没有就关闭回合」。
 * 所以本模块在 turn-stopping 里：
 * 1. 判定这次收尾**值得审**（模型这一轮真干了活，且顾问还没看过这批活）；
 * 2. 用审阅专用提示词请顾问看一遍完整对话（含模型刚写的最终回复）；
 * 3. 顾问有建议 → 把建议作为一条 next-step 消息交回主模型，让它重写回复；
 * 4. 顾问说 NO_CONCERNS / 调用失败 / 超时 → 什么都不做，回合照常关闭（fail-open）。
 *
 * **与上游的一处不可避免的差异**：DSH 里模型写完最终回复时，那条回复已经进会话并
 * 呈现给用户了（`turn-stopping` 在回复落库之后才触发）。所以这里是「交付后复核、
 * 允许改写」，不是上游那种「交付前拦住」。改写后的第二条回复仍在同一轮里。
 *
 * 防环
 * ----
 * 本插件用四个独立闸门防自激循环，同时允许「一审后真改了代码/产物」时再兜底看一眼：
 * - `sinceReview > 0`：顾问看过之后没有新工具调用 → 不再审（模型只是发了增量更正）；
 * - `done > 0` 且 `mutationsSinceReview <= 0`：一审后若只做了只读查证（含无写标记的
 *   查日志脚本）而未改动产物 → 不重武装二审，打断「审阅 → 查证据 → 再审」的乒乓；
 * - 每轮上限 `finalReviewMaxPerTurn`（默认 2）：即使多次改产物也封顶，且二审附带
 *   `REVIEW_NOTE_FOLLOWUP` 只审新增产物改动与未闭环硬伤；
 * - `advisorSawAllWork`：模型自己问过顾问且此后没再干活 → 顾问已看过这批活，不再审。
 */

import { randomUUID } from 'node:crypto'

import { advisorRouteBlockReason, requestAdvisor } from './advisor-client.js'
import { buildOutputTruncation } from './advisor-protocol.js'
import { estimateTokens } from './budget.js'
import { isNativeTopLevel, isPilotPreset, isSameModel, matchesMainModel, resolvePresetId } from './config.js'
import { resolveEffectiveMaxOutputTokensWithMeta, resolveRouteCapacity } from './context-budget.js'
import { buildOutputDiagnostics } from './output-integrity.js'
import { buildConversation } from './conversation.js'
import { isUserDeclined, prepareDispatch } from './dispatch.js'
import { readModelMetadata } from './dsh-go/model-catalog.js'
import { classifyTurnDelivery } from './delivery.js'
import { createRouteReplanner, prepareAdvisorOutbound, readSessionSnapshot } from './outbound.js'
import { REVIEW_SEVERITY_INSTRUCTION } from './policy.js'
import { writeDiag } from './diag.js'
import {
  buildReviewAdviceText,
  buildReviewFailureText,
  buildReviewSummary,
  assessReview,
  parseReviewFindings,
  REVIEW_NOTE_ANSWER,
  REVIEW_NOTE_FINAL,
  REVIEW_NOTE_FOLLOWUP,
  REVIEW_NOTE_PROACTIVE,
} from './review.js'
import { failureText } from './failure.js'
import { beginTurnGuard } from './turn-guard.js'

/** 收尾审阅注入主模型时的消息来源标识（与主动巡检同一来源，客户端只认这一种）。 */
export const FINAL_REVIEW_SOURCE_KIND = 'plugin:consult-advisor'

/**
 * 读出主模型当前的路由（用于「顾问不能是主模型自己」与生效范围判定）。
 *
 * 取不到就返回 undefined：拿不到时只跳过「同一模型」判定，不影响其他判定。
 * @param {object} agent 宿主 agent。
 * @returns {{provider?: string, model?: string}|undefined} 主模型路由。
 */
function readMainModel(agent) {
  try {
    const current = agent?.model?.current?.()
    if (current === null || current === undefined || typeof current !== 'object') return undefined
    const provider = typeof current.provider === 'string' ? current.provider : ''
    const model = typeof current.model === 'string' ? current.model : ''
    if (provider === '' || model === '') return undefined
    return { provider, model }
  } catch {
    return undefined
  }
}

/**
 * 构造交付前审阅注入主模型的那条消息。
 *
 * 正文用 `<advisor-review>` 标签包住并声明「这不是用户的话、也不是指令」，这样
 * 主模型不会把它当成用户的新要求，插件自己的会话重建也能把它与用户真话分开
 * （上游 `isAdvisorReviewUserContent` 用同一套标签做区分）。
 *
 * `source.form='notice'` + `source.summary` 让 DSH 把这条渲染成**一行折叠的
 * notice 行**（`dsh-llm` 的 `notice` form：`summary` 是折叠态的一行摘要），
 * 而不是一整块原始注入文本。摘要必须是**语言无关**的：它会进会话日志，
 * 跨会话、跨语言都读得到；具体建议在 `<advice>` 里，由客户端按当前语言渲染。
 * @param {{advice: string, route: string}} input 建议与路由。
 * @returns {object} 一条 user 角色消息。
 */
/**
 * 构造一条「顾问给了建议」的注入消息。
 *
 * `source.decisionId` 是这条建议在决策日志里的**决策 id**（`d-<时间>-<序号>`）。
 * 它是给客户端「忽略」按钮用的**关联令牌**：用户点「忽略」时，客户端把它原样回传，
 * 宿主就能把「用户明说不采纳」这条记录**挂到正确的建议上**。
 *
 * 令牌里只有 id，**没有建议正文**：正文一个字节都不进这条消息的信封，
 * 也绝不进决策日志（见 `src/decision-log.js`）。
 *
 * @param {{advice: string, route: string, decisionId?: string, outcome?: string}} input 建议、路由与决策 id。
 * @returns {object} 一条 user 角色消息。
 */
export function buildFinalReviewMessage(input) {
  const text = buildReviewAdviceText({
    advice: input.advice,
    final: true,
    partialSilent: input?.partialSilent === true,
  })
  const decisionId = typeof input?.decisionId === 'string' ? input.decisionId : ''
  const partialReasons = Array.isArray(input?.partialReasons)
    ? input.partialReasons.filter(reason => typeof reason === 'string' && reason.trim() !== '').map(reason => reason.trim())
    : []
  return {
    id: randomUUID(),
    role: 'user',
    source: {
      kind: FINAL_REVIEW_SOURCE_KIND,
      channel: 'finalReview',
      outcome: input.outcome === 'partial' ? 'partial' : 'advice',
      form: 'notice',
      summary: buildReviewSummary({ outcome: input.outcome === 'partial' ? 'partial' : 'advice', route: input.route }),
      ...decisionId === '' ? {} : { decisionId },
      ...partialReasons.length > 0 ? { partialReasons } : {},
    },
    content: [{ type: 'text', text }],
  }
}

/**
 * 构造「顾问这一轮没给出意见」的可见提示消息。
 *
 * 为什么必须有它
 * --------------
 * 收尾审阅失败时，插件过去是**完全静默**的：回合照常关闭，用户只看到主模型的
 * 回复，看不到任何「顾问这一轮根本没应答」的痕迹。于是用户会把它读成
 * 「顾问看过没问题」——这正是 #10 要修的静默缺陷。
 *
 * 这条消息**不交回主模型**（它不该为此重写回复），只进会话：
 * - `source.form='notice'` + `summary` → 客户端渲染成一行折叠提示（用户看得见）；
 * - 正文用 `<advisor-review>` 标签包住并声明「这是运行时状态，不是用户的话」，
 *   主模型即便在后续轮次读到它，也不会把它当成用户的新要求；
 * - 摘要语言无关（进会话日志，跨会话、跨语言都读得到）。
 *
 * @param {{advice: string, route: string, kind: string}} input 失败类别、路由与用户可见文案。
 * @returns {object} 一条 user 角色消息。
 */
export function buildReviewFailureMessage(input) {
  const text = buildReviewFailureText({
    advice: input?.advice ?? input?.text ?? '',
    kind: input?.kind ?? 'unknown',
  })
  return {
    id: randomUUID(),
    role: 'user',
    source: {
      kind: FINAL_REVIEW_SOURCE_KIND,
      channel: 'finalReview',
      outcome: 'failed',
      form: 'notice',
      summary: buildReviewSummary({ outcome: 'failed', route: input?.route ?? 'unknown' }),
    },
    content: [{ type: 'text', text }],
  }
}

/**
 * 把「顾问这一轮没给出意见」的提示挂进会话，让用户看得见。
 *
 * 用的是宿主既有的 `user/message` 表面事件 + 客户端已有的顾问行渲染器
 * （`client-src/review-row.js` 认 `plugin:consult-advisor` 来源的行）：
 * - 正文用 `<advisor-review>` 标签包住并声明「这是运行时状态，不是用户的话」，
 *   所以主模型在后续轮次读到它也不会当成新要求；
 * - `source.form='notice'` + `source.summary` 让它折叠成一行（摘要语言无关，进会话日志）。
 *
 * **为什么不用 `agent.inject()`**：收尾审阅跑在 `agent/turn-stopping`，注入会让
 * 收件箱非空、宿主多跑一步（主模型会为此重写回复）——那是「有建议」才该有的行为。
 * 失败提示只需要**用户看得见**，不该让主模型为一次失败再动一次。
 *
 * **首次可见、同因合并**：同一任务里同一个失败原因只挂第一条提示，其余合并成计数
 * （`runtime.noteFailureNotice`）。重复刷同一条 notice 只会污染上下文，而「第一次为什么
 * 没成」已经说清楚了；新任务、新原因或任一通道成功后冷却清零。
 *
 * 任何一步失败都**静默吞掉**：提示本身绝不能让回合卡住。
 *
 * @param {object} runtime 运行时（提供失败提示去重）。
 * @param {object} agent 宿主 agent。
 * @param {{route: string, kind: string, text: string}} info 失败类别、路由与文案。
 */
function noticeReviewFailure(runtime, agent, info) {
  try {
    const session = agent?.session
    if (!session || typeof session.append !== 'function') return
    const kind = typeof info?.kind === 'string' && info.kind !== '' ? info.kind : 'unknown'
    const dedupe = runtime?.noteFailureNotice?.(session, { kind, channel: 'finalReview' })
    if (dedupe !== undefined && dedupe.first === false) {
      void writeDiag('final-review:failure-notice-merged', { kind, count: dedupe.count })
      return
    }
    const message = buildReviewFailureMessage(info)
    session.append('user/message', message, { surfaceOp: 'append' })
  } catch {
    // 提示失败不影响回合关闭。
  }
}

/**
 * 构造「残缺审阅但顾问零实质建议（NO_CONCERNS）」的用户可见折叠通知行。
 *
 * 与 `buildReviewFailureMessage` 相同，不通过 `agent.inject()` 唤醒主模型，
 * 仅写入一条用户可见的折叠行，防止主模型被强制再跑一轮生成尴尬尾巴回复。
 * @param {{advice: string, route: string}} input 提示正文与路由。
 * @returns {object} 一条 user 角色消息。
 */
export function buildPartialReviewNoticeMessage(input) {
  const text = buildReviewAdviceText({
    advice: input?.advice ?? '',
    final: true,
    partialSilent: true,
  })
  const partialReasons = Array.isArray(input?.partialReasons)
    ? input.partialReasons.filter(reason => typeof reason === 'string' && reason.trim() !== '').map(reason => reason.trim())
    : []
  return {
    id: randomUUID(),
    role: 'user',
    source: {
      kind: FINAL_REVIEW_SOURCE_KIND,
      channel: 'finalReview',
      outcome: 'partial',
      form: 'notice',
      summary: buildReviewSummary({ outcome: 'partial', route: input?.route ?? 'unknown' }),
      ...partialReasons.length > 0 ? { partialReasons } : {},
    },
    content: [{ type: 'text', text }],
  }
}

/**
 * 把「残缺审阅但零实质建议」的用户可见 notice 挂进会话，不唤醒主模型。
 * @param {object} agent 宿主 agent。
 * @param {{route: string, advice: string}} info 路由与提示正文。
 * @returns {boolean} 是否成功写入会话。
 */
function noticePartialReview(runtime, agent, info) {
  try {
    const session = agent?.session
    if (!session || typeof session.append !== 'function') return false
    const partialReasons = Array.isArray(info?.partialReasons) ? info.partialReasons : []
    const dedupe = runtime?.notePartialNotice?.(session, { reasons: partialReasons, route: info?.route })
    if (dedupe !== undefined && dedupe.first === false) {
      void writeDiag('final-review:partial-notice-merged', {
        route: info?.route,
        partialReasons,
        count: dedupe.count,
      })
      return false
    }
    const message = buildPartialReviewNoticeMessage(info)
    session.append('user/message', message, { surfaceOp: 'append' })
    return true
  } catch {
    return false
  }
}

/**
 * 构造 `agent/turn-stopping` 监听器（交付前收尾审阅）。
 *
 * @param {{
 *   ctx: object,
 *   readConfig: () => object,
 *   routeOf: (sessionId: string|undefined) => {enabled: boolean, provider: string, model: string},
 *   runtime: object,
 *   advisorState?: {get: (sessionId: string|undefined) => object|undefined},
 *   auditBlocks?: (sessionId: string|undefined, turn: number|undefined) => boolean,
 * }} deps 依赖集合。
 * @returns {(payload: object) => Promise<void>} 监听器。
 */
export function createFinalReviewHook(deps) {
  const { ctx, readConfig, routeOf, runtime, advisorState, auditBlocks } = deps
  const inFlight = new Set()
  // 每个会话的审阅计数（按轮号重置）：同一轮最多审 maxFinalReviewsPerTurn 次。
  const reviewCount = new Map()

  const isAuditBlocked = (sessionId, turn, payload) => {
    if (typeof auditBlocks !== 'function') return false
    try {
      // 认领结果未知（返回非 false 或抛错）一律按 fail-closed 让位，杜绝双重终态。
      return auditBlocks(sessionId, turn, payload) !== false
    } catch (error) {
      ctx?.logger?.warn?.('consult-advisor: 查询本轮 audit 认领状态失败，普通终审按安全优先让位：%s', String(error))
      return true
    }
  }

  return async function onTurnStopping(payload) {
    const agent = payload?.agent
    const signal = payload?.signal
    const turn = payload?.turn
    if (!agent || !agent.session) return
    // 独立复核接管本轮（或认领结果未知）：让位给它。audit 通道先注册并在同步段 claim，
    // 同一轮只留一个收尾顾问调用（普通终审不是第四档，也不与复核并行）。
    if (isAuditBlocked(agent.session.id, turn, payload)) {
      runtime.noteTurnSkipReason?.(agent.session, 'audit_only')
      void writeDiag('final-review:yield-to-audit', { sessionId: agent.session.id, turn })
      return
    }
    if (signal?.aborted) return
    const config = readConfig()
    if (!config.enabled) return
    // proactive（定时巡检）模式的早停兜底：回合没走到巡检步数就收尾时，
    // 补一次收尾审阅。否则短回合一次顾问都碰不到（实机 T4 flash-proactive
    // rep=1 只跑了 4 次只读工具就提前结束，advisor 0 触达，基线 5/8 失败）。
    const proactiveFallback = config.strategy === 'proactive' && config.finalReviewProactiveFallback === true
    if (config.finalReview !== true && !proactiveFallback) return
    if (!isNativeTopLevel(agent)) return
    if (!isPilotPreset(resolvePresetId(ctx, agent), config)) return
    const sessionId = agent.session.id
    if (typeof sessionId !== 'string' || sessionId === '') return
    if (inFlight.has(sessionId)) return

    // 用户已经明确「不发」（确认卡上选了不发送 / 改用手输）：这个任务的自动通道不再追问。
    // 不跨通道重弹同一请求——用户拒过一次之后，巡检与收尾审阅都不该再拿同一批活去问。
    // 用户发新消息即新任务，标记自动失效。
    if (runtime.autoChannelDeclined?.(agent.session) === true) {
      runtime.noteTurnSkipReason?.(agent.session, 'declined')
      void writeDiag('final-review:declined-suppressed', { sessionId, turn })
      return
    }

    // 同一轮的审阅次数闸门（防自激循环）。
    const counter = reviewCount.get(sessionId)
    const turnKey = `${sessionId}#${turn}`
    const done = counter?.turn === turnKey ? counter.count : 0
    if (done >= config.finalReviewMaxPerTurn) return

    const routeInfo = routeOf(sessionId)
    if (!routeInfo.enabled || routeInfo.provider === '' || routeInfo.model === '') return
    const mainModel = readMainModel(agent)
    if (mainModel !== undefined && isSameModel(mainModel, routeInfo)) return
    const sessionOverride = advisorState?.get?.(sessionId)
    if (!matchesMainModel(mainModel, config, sessionOverride)) return

    // 值不值得审：模型这一轮真干了活（不是只答了一句话），且顾问还没看过这批活（含候选答版本与可见范围匹配）。
    const work = runtime.reviewWorkState(agent.session, { scope: config.privacyTier })
    if (!work.hasWork) {
      runtime.noteTurnSkipReason?.(agent.session, 'no_work')
      return
    }
    if (work.sinceReview <= 0) {
      runtime.noteTurnSkipReason?.(agent.session, 'covered')
      return
    }
    // 二审重武装条件：一审之后若只是只读查证（没有显式产物变更），不再触发二审。
    if (done > 0 && (work.mutationsSinceReview ?? 0) <= 0) {
      runtime.noteTurnSkipReason?.(agent.session, 'covered')
      void writeDiag('final-review:skipped-readonly-followup', {
        sessionId,
        turn,
        done,
        sinceReview: work.sinceReview,
      })
      return
    }
    // 模型自己问过顾问且此后没再干新活、未改答复且可见范围不更窄 → 同版去重跳过。
    if (work.advisorSawAllWork) {
      runtime.noteTurnSkipReason?.(agent.session, 'covered')
      return
    }
    // proactive 兜底只补「巡检没覆盖过」的那一批活：同一批工作不审两遍。
    if (proactiveFallback && config.finalReview !== true) {
      if ((runtime.proactiveReviewCountSinceUser?.(agent.session) ?? 0) > 0) {
        runtime.noteTurnSkipReason?.(agent.session, 'covered')
        return
      }
    }

    // 这一轮是「实质交付」「纯只读回答」还是「中途汇报」？
    //
    // - `'interim'`（查了状态 + 挂了异步任务 + 回复在等）：默认跳过，或切 `'review'` 改用阶段巡检口径；
    // - `'answer'`（全只读且未声称改动产物）：换用 `REVIEW_NOTE_ANSWER` 回答口径（不关闸，仍能抓谎报与事实冲突）；
    // - `'final'`（有写操作 / 未知工具 / 声称改动产物）：走 `REVIEW_NOTE_FINAL` 产物交付口径。
    // 若为同轮二审（`done > 0`），再追加 `REVIEW_NOTE_FOLLOWUP` 收紧为只审新增产物改动与未闭环硬伤。
    const summary = runtime.turnWorkSummary?.(agent.session)
    const delivery = classifyTurnDelivery(summary?.tools ?? [], summary?.reply ?? '')
    let note = delivery === 'answer' ? REVIEW_NOTE_ANSWER : REVIEW_NOTE_FINAL
    if (delivery === 'interim') {
      const interimMode = config.finalReviewInterimMode ?? 'skip'
      if (interimMode === 'skip') {
        // 跳过时不消耗本轮审阅配额，也不写审阅基线：后面的真交付仍然会被审。
        runtime.noteTurnSkipReason?.(agent.session, 'interim_skipped')
        void writeDiag('final-review:skipped-interim', { sessionId, turn })
        return
      }
      // 照审，但换阶段口径：不拿「此刻没有东西留到以后」去审一个本来就留了东西的回合。
      note = REVIEW_NOTE_PROACTIVE
    }
    if (done > 0 && delivery !== 'interim') {
      note = `${note}\n\n${REVIEW_NOTE_FOLLOWUP}`
    }

    const route = `${routeInfo.provider}/${routeInfo.model}`
    if (advisorRouteBlockReason(routeInfo.provider, config.routeContract, config.routeTransport)) return
    if (runtime.inFlight >= config.maxConcurrentPerProfile) return

    // 预算闸门：越线则本轮不审（回合照常关闭，不打扰主模型）。
    const budget = runtime.budgetCheck?.(sessionId) ?? { allowed: true }
    if (budget.allowed !== true) {
      runtime.noteTurnSkipReason?.(agent.session, 'budget_exhausted')
      void writeDiag('budget:blocked', { sessionId, turn, route, reason: budget.reason, scope: budget.scope })
      return
    }

    inFlight.add(sessionId)
    reviewCount.set(sessionId, { turn: turnKey, count: done + 1 })
    void writeDiag('final-review:start', {
      sessionId,
      turn,
      route,
      work,
      done,
      strategy: config.strategy,
    })
    // 取消与版本守卫：**读快照之前**就持有，一路覆盖确认、派发、返回与提交消息。
    // 收尾审阅过去根本没登记取消入口：用户在审阅期间发的新消息不会作废它，
    // 旧建议会跟着新问题一起交回主模型（B3）。
    let guard
    // 本次逻辑请求的预占句柄：每次物理派发一条，记完实际用量后在 finally 结算。
    let reservations = []
    try {
      guard = beginTurnGuard({
        runtime,
        agent,
        session: agent.session,
        readConfig,
        readRoute: () => routeOf(sessionId),
        signals: signal === undefined ? [] : [signal],
        timeoutMs: config.finalReviewTimeoutMs,
        phase: 'final-review',
      })
      const snapshot = await readSessionSnapshot(ctx, runtime, agent.session, guard.signal, undefined, config.maxEvents)
      if (isAuditBlocked(sessionId, turn, payload)) {
        runtime.noteTurnSkipReason?.(agent.session, 'audit_only')
        void writeDiag('final-review:yield-to-audit', { sessionId, turn, stage: 'after-snapshot' })
        return
      }
      const conversation = buildConversation(snapshot.events)
      if (conversation.messages.length === 0) return
      if (config.requireOwnerSource && conversation.userMessages.length === 0) return

      const trigger = proactiveFallback && config.finalReview !== true ? 'proactive_fallback' : 'final'
      const workDelta = Math.max(0, work.sinceReview ?? 0)
      const contextMode = config.contextModeExplicit
        ? config.contextMode
        : config.strategy === 'breakthrough' ? 'compact' : config.contextMode
      const snapshotCoverage = runtime.coverageSnapshot?.(agent.session)
      const versionNow = runtime.versionOf?.(agent.session)
      const reviewMeta = {
        strategy: config.strategy,
        protocol: 'silent-review',
        phase: 'review',
        trigger,
        contextMode,
        workUnit: 'tools',
        workDelta,
        ...versionNow === undefined ? {} : {
          humanGeneration: versionNow.humanGeneration,
          strategyEpoch: versionNow.strategyEpoch,
        },
        turn,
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
        channel: 'finalReview',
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
      // 阶段说明之后追加**严重度格式段**：它只在 user 消息末尾，system prompt 与
      // 四段阶段说明都逐字不变（provider 的前缀缓存断点不受影响）。
      const prepareOutbound = (conversation, snap = snapshot, routeCapacity = primaryCapacity, probeSeal = false) => prepareAdvisorOutbound(conversation.messages, {
        channel: 'finalReview',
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
        note: `${note}\n\n${REVIEW_SEVERITY_INSTRUCTION}`,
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
      const outbound = prepareOutbound(conversation, snapshot, primaryCapacity)
      if (outbound.blocked) {
        runtime.recordAdvisorCall?.(sessionId, {
          status: 'blocked_content',
          route,
          finalReview: true,
          finalOutcome: 'blocked',
          dispatched: false,
          ...reviewMeta,
        })
        void writeDiag('final-review:blocked', { sessionId, turn, status: 'blocked_content', reason: 'conversation_contains_sensitive_content' })
        return
      }
      if (outbound.insufficientCapacity === true) {
        runtime.recordAdvisorCall?.(sessionId, {
          status: 'unavailable',
          route,
          finalReview: true,
          finalOutcome: 'failed',
          dispatched: false,
          coverage: outbound.coverage,
          ...reviewMeta,
        })
        noticeReviewFailure(runtime, agent, {
          route,
          kind: 'route_unavailable',
          text: '固定协议开销已超出目标顾问模型上下文窗口，本轮收尾复核未发送，请自行核对或换用更大窗口的模型。',
        })
        return
      }
      // 收尾复核保持单批：超窗只走既有裁剪/压缩与 coverage summary，绝不继承 tool 多批开关。
      const effectiveOutbound = outbound
      const { payloadText, images } = effectiveOutbound
      // 截断计数进诊断：下次用户说「顾问看到的是被截断的」，这里能直接查。
      void writeDiag('final-review:payload', {
        sessionId,
        turn,
        route,
        privacyTier: outbound.tier ?? 'full',
        images: images.length,
        imagesDropped: outbound.imagesDropped ?? 0,
        clippedMessages: outbound.clippedMessages ?? 0,
        compactedMessages: outbound.compactedMessages ?? 0,
        omittedMessages: outbound.omittedMessages ?? 0,
        bytes: Buffer.byteLength(payloadText, 'utf8'),
      })

      // 作废（取消 / 超时 / 任务版本或实际设置变了）的统一记账：
      // 旧建议**零送达、零覆盖**，但已派发的资源照记（usage 进决策日志）。
      const recordSuperseded = (blocked, extra = {}) => {
        runtime.recordAdvisorCall?.(sessionId, {
          status: blocked.status,
          route,
          finalReview: true,
          finalOutcome: 'superseded',
          failureKind: blocked.status === 'timeout' ? 'timeout' : 'cancelled',
          ...reviewMeta,
          ...extra,
        })
        void writeDiag('final-review:superseded', {
          sessionId,
          turn,
          status: blocked.status,
          reason: blocked.reason,
        })
      }
      // 阶段超时与取消都挂在守卫信号上；这一块只负责把结果记下来。
      {
        // 预算闸门**预检**（确认前，不占用额度）：带上本次预估消耗。
        // 真正的占用在派发前由预占原子完成。
        const pendingBudget = runtime.budgetCheck?.(sessionId, {
          pendingTokens: estimateTokens({
            bytes: Buffer.byteLength(payloadText, 'utf8'),
            maxTokens: effectiveMaxOutputTokens,
          }),
        }) ?? { allowed: true }
        if (pendingBudget.allowed !== true) {
          runtime.noteTurnSkipReason?.(agent.session, 'budget_exhausted')
          runtime.recordAdvisorCall?.(sessionId, {
            status: 'unavailable',
            route,
            finalReview: true,
            finalOutcome: 'blocked',
            dispatched: false,
            ...reviewMeta,
          })
          void writeDiag('budget:blocked', {
            sessionId, turn, route, reason: pendingBudget.reason, scope: pendingBudget.scope,
          })
          return
        }
        const replanForRoute = createRouteReplanner({
          lookupCapacity: lookupModelCapacity,
          config,
          channel: 'finalReview',
          primaryOutbound: effectiveOutbound,
          reviewProfile: config.reviewProfile,
          advisorMode: 'silent-review',
          imageCount: images.length,
          rebuildForCapacity: fallbackCapacity => prepareOutbound(conversation, snapshot, fallbackCapacity, true),
        })
        const prepared = await prepareDispatch(ctx, {
          agent, config, readConfig, route: routeInfo, readRoute: () => routeOf(sessionId),
          mainModel, outbound: effectiveOutbound, maxOutputTokens: effectiveMaxOutputTokens, signal: guard.signal, versionCheck: guard.check,
          replanForRoute,
          advisorSessionId: `${sessionId}:advisor`,
          // 物理派发的同步预占：并发名额 + 预算额度一次占住（每次派发各一条）；
          // 预占 TTL 与收尾复核超时对齐，并在流式传输中按事件续期。
          reserve: payload => (typeof runtime.reserveDispatch === 'function'
            ? runtime.reserveDispatch({
              sessionId,
              bytes: payload?.bytes,
              maxTokens: payload?.maxTokens,
              maxConcurrent: readConfig().maxConcurrentPerProfile,
              ttlMs: (readConfig().finalReviewTimeoutMs ?? 300000) + 60_000,
            })
            : { ok: true }),
          renewReservation: handle => { runtime.renewDispatch?.(handle) },
          settleReservation: handle => { runtime.settleDispatch?.(handle) },
          rebuild: async active => {
            const fresh = await readSessionSnapshot(ctx, runtime, agent.session, active, undefined, config.maxEvents)
            return prepareOutbound(buildConversation(fresh.events), fresh, primaryCapacity)
          },
        })
        if (!prepared.request) {
          runtime.recordAdvisorCall?.(sessionId, {
            status: prepared.status, route, finalReview: true,
            finalOutcome: prepared.status === 'not_confirmed' ? 'not_confirmed' : 'blocked',
            dispatched: false,
            ...reviewMeta,
          })
          // 用户明确不发：同一任务里巡检与收尾审阅都别再问了（不跨通道重弹同一请求）。
          if (isUserDeclined(prepared.status, prepared.reason)) {
            runtime.noteUserDeclined?.(agent.session, { channel: 'finalReview', reason: prepared.reason })
            runtime.noteTurnSkipReason?.(agent.session, 'declined')
          } else if (prepared.reason === 'no_answerer' || prepared.reason === 'no_answer' || prepared.reason === 'confirmation_timeout') {
            // 未获确认（无确认入口 / 卡片未回答 / 确认超时）时复用既有失败通知行（已有同任务去重），避免用户误读成「无异议」。
            const noticeText = prepared.reason === 'no_answerer'
              ? '当前环境没有发送前确认入口，已按确认设置取消本次收尾复核，本轮没有给出意见。'
              : prepared.reason === 'no_answer'
                ? '发送前确认卡未收到回答，已取消本次收尾复核，本轮没有给出意见。'
                : '发送前确认等待超时，已取消本次收尾复核，本轮没有给出意见。'
            noticeReviewFailure(runtime, agent, {
              route,
              kind: prepared.reason,
              text: noticeText,
            })
          }
          void writeDiag('final-review:blocked', { sessionId, turn, status: prepared.status, reason: prepared.reason })
          return
        }
        // 派发前最后一次复核（`prepareDispatch` 内部已经复核过确认后的那一次）。
        const beforeRequest = guard.check()
        if (beforeRequest) {
          recordSuperseded(beforeRequest, { dispatched: false })
          return
        }

        const startedAt = Date.now()
        const activity = runtime.beginAdvisorActivity?.({ sessionId, channel: 'finalReview', route })
        const response = await requestAdvisor(ctx, { ...prepared.request, signal: guard.signal, activity })
        reservations = response.reservations ?? []
        const durationMs = Date.now() - startedAt
        const payloadBytes = response.payloadBytes
        const recordUsage = response.usage
        const recordDispatched = response.dispatched === true
        const effectiveRoute = response.fallbackUsed === undefined
          ? route
          : `${response.fallbackUsed.provider}/${response.fallbackUsed.model}`
        if (response.fallbackUsed !== undefined) {
          runtime.recordAdvisorFallback?.({
            sessionId,
            channel: 'finalReview',
            from: route,
            to: effectiveRoute,
            reason: response.failureKind ?? 'unknown',
          })
        }

        // 返回后第一件事：复核任务版本与实际设置。
        // 顾问可能是在用户已经发完新消息之后才返回的——此时它的建议属于旧任务，
        // 一个字节都不许送出去（写覆盖、记送达、提交消息全部作废）。
        const afterResponse = guard.check()
        if (afterResponse) {
          recordSuperseded(afterResponse, {
            dispatched: recordDispatched,
            route: effectiveRoute,
            durationMs,
            payloadBytes,
            ...recordUsage === undefined ? {} : { usage: recordUsage },
          })
          return
        }

        const effectiveProvider = response.fallbackUsed?.provider ?? routeInfo.provider
        if (response.status !== 'ok') {
          const resolvedFailMaxTokens = response.effectiveRequest?.maxTokens ?? prepared.request.maxTokens ?? effectiveMaxOutputTokens
          const resolvedFailSource = response.effectiveRequest?.maxOutputTokensSource ?? effectiveMaxOutputTokensSource
          const failedOutputTruncation = response.status === 'truncated'
            ? buildOutputTruncation(response, undefined, {
              maxOutputTokens: resolvedFailMaxTokens,
              maxOutputTokensSource: resolvedFailSource,
              maxResponseBytes: config.maxResponseBytes,
            })
            : undefined
          const failedDiagnostics = buildOutputDiagnostics({
            provider: effectiveProvider,
            response,
            partialReasons: failedOutputTruncation?.causes ?? [],
            maxOutputTokens: resolvedFailMaxTokens,
            maxOutputTokensSource: resolvedFailSource,
            maxResponseBytes: config.maxResponseBytes,
            hostVisibility: 'not_delivered',
          })
          const effectiveFailureText = response.status === 'truncated' && response.reason === 'max_tokens'
            ? `${response.failureText ?? ''}（当前输出上限 maxTokens=${resolvedFailMaxTokens}，来源=${resolvedFailSource}，思考过程可能占满额度）`
            : (response.failureText ?? '')
          runtime.recordAdvisorCall?.(sessionId, {
            status: response.status,
            route: effectiveRoute,
            durationMs,
            finalReview: true,
            finalOutcome: 'failed',
            dispatched: recordDispatched,
            failureKind: response.failureKind,
            ...(failedOutputTruncation === undefined ? {} : { outputTruncation: failedOutputTruncation }),
            outputDiagnostics: failedDiagnostics,
            // 已派发的资源照记：失败/被取消的调用也可能已经花掉了 token。
            ...recordUsage === undefined ? {} : { usage: recordUsage },
            ...reviewMeta,
            payloadBytes,
            edited: prepared.request.edited === true,
          })
          void writeDiag('final-review:failed', {
            sessionId,
            turn,
            status: response.status,
            reason: response.reason,
            failureKind: response.failureKind,
            ...(failedOutputTruncation === undefined ? {} : { outputTruncation: failedOutputTruncation }),
            outputDiagnostics: failedDiagnostics,
            durationMs,
          })
          // 失败必须**看得见**：过去这里完全静默，用户会把「顾问没应答」读成
          // 「顾问看过没问题」。提示只进会话（notice 行），不交回主模型重写回复。
          noticeReviewFailure(runtime, agent, {
            route: effectiveRoute,
            kind: response.failureKind ?? 'unknown',
            text: effectiveFailureText,
          })
          return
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
          runtime.recordAdvisorCall?.(sessionId, {
            status: 'invalid_output',
            route: effectiveRoute,
            durationMs,
            finalReview: true,
            finalOutcome: 'failed',
            dispatched: recordDispatched,
            failureKind: 'unparsable_output',
            outputDiagnostics: invalidDiagnostics,
            ...recordUsage === undefined ? {} : { usage: recordUsage },
            ...reviewMeta,
            payloadBytes,
            edited: prepared.request.edited === true,
          })
          void writeDiag('final-review:invalid', { sessionId, turn, durationMs, outputDiagnostics: invalidDiagnostics })
          noticeReviewFailure(runtime, agent, {
            route: effectiveRoute,
            kind: 'unparsable_output',
            text: failureText('unparsable_output'),
          })
          return
        }
        const finalCoverage = effectiveReq.coverage
        const effectivePayloadTruncated = effectiveReq.payloadTruncated
        const outputTruncation = buildOutputTruncation(response, parsed, {
          maxOutputTokens: resolvedMaxTokens,
          maxOutputTokensSource: resolvedMaxTokensSource,
          maxResponseBytes: config.maxResponseBytes,
        })
        const { gate, verdict, outcome, partialReasons } = assessReview(effectiveReq, response, parsed)
        const partialSilentNotice = outcome === 'partial' && parsed.silent === true
        const outputDiagnostics = buildOutputDiagnostics({
          provider: effectiveProvider,
          response,
          parsed,
          partialReasons,
          maxOutputTokens: resolvedMaxTokens,
          maxOutputTokensSource: resolvedMaxTokensSource,
          maxResponseBytes: config.maxResponseBytes,
          hostVisibility: (gate.inject && !partialSilentNotice) ? 'unknown' : 'not_delivered',
        })
        void writeDiag('final-review:outcome', {
          sessionId,
          turn,
          outcome,
          verdict,
          partialReasons,
          outputDiagnostics,
          coverageStatus: finalCoverage?.status,
          gate: gate.gate,
          severity: gate.counts,
          dropped: gate.dropped,
          durationMs,
          adviceChars: (gate.inject && !partialSilentNotice) ? gate.advice.length : 0,
          usage: response.usage ?? null,
        })

        // 静默 / 门限丢弃 / 残缺零实质建议：不唤醒主模型；后者挂一条用户可见折叠 notice。
        if (!gate.inject || partialSilentNotice) {
          if (partialSilentNotice) {
            const beforeNotice = guard.check()
            if (beforeNotice) {
              recordSuperseded(beforeNotice, {
                dispatched: recordDispatched,
                durationMs,
                payloadBytes,
                ...recordUsage === undefined ? {} : { usage: recordUsage },
              })
              return
            }
            noticePartialReview(runtime, agent, { route: effectiveRoute, advice: gate.advice, partialReasons })
          }
          runtime.recordAdvisorCall?.(sessionId, {
            status: 'ok',
            verdict,
            route: effectiveRoute,
            durationMs,
            dispatched: recordDispatched,
            ...recordUsage === undefined ? {} : { usage: recordUsage },
            finalReview: true,
            finalOutcome: outcome,
            partialReasons,
            inputTruncation: effectivePayloadTruncated ? effectiveReq.inputTruncation : undefined,
            outputTruncation,
            outputDiagnostics,
            coverage: finalCoverage,
            channel: 'finalReview',
            severity: {
              ...gate.counts,
              dropped: gate.dropped,
              gate: gate.gate,
              injected: false,
            },
            ...reviewMeta,
            payloadBytes,
            edited: prepared.request.edited === true,
          })
          if (outcome !== 'partial' && prepared.request.edited !== true) {
            runtime.noteReviewAttempted(agent.session, { coverage: snapshotCoverage, scope: effectiveOutbound.tier ?? 'full' })
          }
          if (partialSilentNotice) {
            void writeDiag('final-review:partial-notice', { sessionId, turn, route: effectiveRoute, partialReasons })
          }
          return
        }

        // 有 blocker / concern（或未结构化时的保守回落）→ 交回主模型重写回复（next-step，回合不结束）。
        // 决策 id 先预留（注入消息里的令牌必须先于提交存在），**提交成功之后**才记送达。
        // 过去是「先记 injected:true + 推进覆盖基线，再去注入」：注入失败、宿主没有注入入口、
        // 或这一步被取消时，日志说已送达、采纳推断在等一条从未送达的建议，覆盖基线也白推了（B3）。
        const decisionId = runtime.reserveDecisionId?.() ?? ''
        const message = buildFinalReviewMessage({
          advice: gate.advice,
          route: effectiveRoute,
          decisionId,
          outcome,
          partialReasons,
        })
        // 提交消息前再复核一次：这是「返回后、注入前」那段窗口的最后一道路闸。
        const beforeInject = guard.check()
        if (beforeInject) {
          recordSuperseded(beforeInject, {
            dispatched: recordDispatched,
            durationMs,
            payloadBytes,
            ...recordUsage === undefined ? {} : { usage: recordUsage },
          })
          return
        }
        const recordHandoffFailure = reason => {
          runtime.recordAdvisorCall?.(sessionId, {
            id: decisionId,
            status: 'handoff_failed',
            route: effectiveRoute,
            durationMs,
            dispatched: recordDispatched,
            finalReview: true,
            finalOutcome: 'handoff_failed',
            failureKind: 'unknown',
            ...recordUsage === undefined ? {} : { usage: recordUsage },
            ...reviewMeta,
            payloadBytes,
            edited: prepared.request.edited === true,
          })
          if (decisionId !== '') {
            runtime.recordDelivery?.({ id: decisionId, sessionId, channel: 'finalReview', state: 'failed', reason })
          }
          void writeDiag('final-review:handoff-failed', { sessionId, turn, reason })
          // 顾问给了建议却没能交回主模型：用户必须看得见，否则会误以为「顾问看过没问题」。
          noticeReviewFailure(runtime, agent, {
            route: effectiveRoute,
            kind: 'handoff_failed',
            text: '顾问给出了建议，但运行时没能把它交回主模型（宿主没有注入入口，或注入失败）。本轮建议未送达，请自行复核。',
          })
        }
        const via = typeof agent.inject === 'function'
          ? 'inject'
          : typeof agent.steer === 'function' ? 'steer' : undefined
        if (via === undefined) {
          recordHandoffFailure('no_inject_api')
          return
        }
        try {
          if (via === 'inject') agent.inject(message)
          else agent.steer(message)
        } catch (error) {
          ctx.logger?.warn?.('consult-advisor: 审阅建议交回主模型失败：%s', String(error))
          recordHandoffFailure('inject_failed')
          return
        }
        // 已提交：现在才记送达、才推进覆盖基线、才让采纳推断开始等这条建议。
        runtime.recordAdvisorCall?.(sessionId, {
          id: decisionId,
          status: 'ok',
          verdict,
          route: effectiveRoute,
          durationMs,
          dispatched: recordDispatched,
          ...recordUsage === undefined ? {} : { usage: recordUsage },
          finalReview: true,
          finalOutcome: outcome,
          partialReasons,
          inputTruncation: effectivePayloadTruncated ? effectiveReq.inputTruncation : undefined,
          outputTruncation,
          outputDiagnostics,
          coverage: finalCoverage,
          channel: 'finalReview',
          advice: gate.advice,
          severity: {
            ...gate.counts,
            dropped: gate.dropped,
            gate: gate.gate,
            injected: true,
          },
          ...reviewMeta,
          payloadBytes,
          edited: prepared.request.edited === true,
        })
        if (outcome !== 'partial' && prepared.request.edited !== true) {
          runtime.noteReviewAttempted(agent.session, { coverage: snapshotCoverage, scope: effectiveOutbound.tier ?? 'full' })
        }
        if (decisionId !== '') {
          runtime.recordDelivery?.({ id: decisionId, sessionId, channel: 'finalReview', state: 'committed' })
        }
        void writeDiag('final-review:handed-back', {
          sessionId,
          turn,
          via,
          messageChars: message.content[0].text.length,
        })
      }
    } catch (error) {
      ctx.logger?.warn?.('consult-advisor: 交付前审阅失败（已忽略）：%s', String(error))
    } finally {
      // 预占在**记账之后**结算（幂等）：先有实际用量，再归还估算额度。
      runtime.settleDispatches?.(reservations)
      guard?.dispose()
      inFlight.delete(sessionId)
    }
  }
}
