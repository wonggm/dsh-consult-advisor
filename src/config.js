/**
 * 配置解析与校验（纯函数，无外部依赖）。
 *
 * 对齐 MiniMax Code 顾问模式：默认关闭、固定一条顾问路由、固定一个试点 preset。
 * 任何一项不满足都在激活阶段拒绝注册，绝不"临时挑一条路由"兜底。
 *
 * 两种输入形态都要能读：
 *   - 普通字面配置（profile patch 里的 `config:`）；
 *   - volatile 引用（settings 表单投影出来的 `{ get() }`），见 `src/live.js`。
 */

import { readValue } from './live.js'
import { LEGACY_PERSISTED_MAX_OUTPUT_TOKENS } from './context-budget.js'

/** 旧版安装写入的会话事件窗口；当前默认是 4000，旧值不再限制审阅范围。 */
export const LEGACY_PERSISTED_MAX_EVENTS = 2000

/** 配置字段默认值。 */
export const DEFAULTS = Object.freeze({
  enabled: false,
  pilotPreset: '',
  route: '',
  provider: '',
  model: '',
  reasoningEffort: '',
  // 介入策略：'minimax' 节点把关；'breakthrough' 疑难会诊；'proactive' 定时巡检（对齐 MiniMax v3.1.22）。
  strategy: 'minimax',
  // 定时巡检间隔步数（对齐 MiniMax Code v3.1.22 reviewEverySteps，默认 10 步）。
  reviewEverySteps: 10,
  // 生效范围：'all' 所有主模型；'selected' 仅指定主模型（mainModels 列表）。
  scope: 'all',
  // 仅指定主模型时生效的主模型键列表（每项形如 "provider/model"）。
  mainModels: Object.freeze([]),
  // 历史校验兼容项（仅在用户显式配置时约束 maxOutputTokens <= maxInputTokens）；
  // 实际模型上下文窗口由路由/目录探测或 modelContextWindow 声明，外发对话字节上限由 maxConversationBytes 控制。
  maxInputTokens: 6000,
  // 基础输出 Token 默认值（未显式配置且命中思考/推理模型或 audit 通道时，会按模型容量自动预留推理空间，避免思考耗尽正文）。
  maxOutputTokens: 4096,
  // 顾问返回正文的本地字节上限（默认 32 KiB，可配范围 4 KiB–128 KiB；减少中文、代码与综合结论被本地硬截）。
  maxResponseBytes: 32768,
  // 可选：显式声明顾问模型的上下文窗口（Token，0 表示优先读宿主/路由元数据，未知时保守估算）。
  modelContextWindow: 0,
  // 顾问看的是完整对话；这是送给顾问的对话字节预算（总预算充足时单条正文与参数不再先按 24KB/2KB 硬截）。
  maxConversationBytes: 120000,
  // 上下文覆盖策略（独立于协作模式与 compact/full）：'economy' 经济 / 'smart' 智能 / 'complete' 完整。
  contextStrategy: 'smart',
  // 受控多批分块审阅开关：仅作用于主动 tool 通道，默认关闭；收尾复核始终单批。
  multiBatchEnabled: false,
  // tool 多批模式下，单次逻辑审阅允许的最大证据分块批数（不含综合调用，范围 1–16，默认 6）。
  maxBatchesPerReview: 6,
  // tool 多批模式下，单个失败分块最多补发次数（范围 0–3，默认 1）。
  maxChunkRetries: 1,
  // focus 提问文本上限（去首尾空白后的 Unicode 码点数，允许范围 256–8192，默认 2048；超限显式拒发并回报精确码点数）。
  maxFocusCodePoints: 2048,
  // 会话事件窗口上限：有界读取最近事件并保留首条人工锚点。长会话需要更大的窗口才能完整审阅。
  maxEvents: 20000,
  // 外发前是否弹一次确认预览。MiniMax 只在开启时提示一次；本机保留逐次确认
  // 作为默认（本机外发闸门），需要完全对齐 MiniMax 行为时设为 false。
  confirmBeforeSend: true,
  confirmationTimeoutMs: 900000,
  // MiniMax 默认 5 分钟；工具通道放宽到 10 分钟以免慢路由被误判超时。
  requestTimeoutMs: 600000,
  // 定时巡检独立超时预算（2 分钟）：高于慢思考模型实测审阅耗时（~70s），同时避免 pre-step 长时间阻塞主循环。
  proactiveTimeoutMs: 120000,
  maxConcurrentPerProfile: 2,
  // 外发前对完整对话做机器标识脱敏（路径/邮箱/长数字）与凭据处理。
  redactBeforeSend: true,
  // 正文命中高置信凭据时的动作：'mask' 原地打码（保留上下文）；'block' 整包拦截。
  secretPolicy: 'mask',
  // 上下文构造模式：'full' 完整转发（对齐 MiniMax）；'compact' 压缩早期只读输出以省 token。
  contextMode: 'full',
  // 隐私档位（外发内容的多寡）：
  //   'full'    完整转发本轮对话（含工具结果、工具参数、运行时通知）——对齐 MiniMax；
  //   'summary' 只转发**用户与助手的文字轮次**：工具结果、工具参数、运行时通知
  //             一律不出本机，尽量少把内容送出。
  privacyTier: 'full',
  // 图片外发总闸门：关掉就**完全不外发图片**（正文里的 [image] 占位仍在）。
  outboundImagesEnabled: true,
  // 一次外发最多带几张图片（0 = 不限）。
  maxOutboundImages: 4,
  // 单张图片的编码字节上限（超过的图片直接不带）。
  maxOutboundImageBytes: 1048576,
  // 默认审阅侧重点：'general' 通用三段复核；'security' 追加安全审计清单。
  reviewProfile: 'general',
  // 单轮最多允许的咨询次数（默认 4 次，足以覆盖同一任务内"动手前/卡住/换方向/收尾"）。
  maxConsultationsPerTurn: 4,
  // 难题突破模式下单轮默认上限（默认 2 次：一次破局 + 一次必要复核）。
  breakthroughMaxPerTurn: 2,
  // phase / focus 阶段契约：false 兼容旧调用并记录 legacy_default；true 严格拦截缺失项（零外发、不计额度）。
  strictPhaseContract: false,
  requireOwnerSource: true,
  // 改进轮次（取自 OpenHands Critic 的 iterative refinement）：
  // 顾问自评完成度低于阈值时，工具结果附跟进提示，并放宽本轮额度允许再咨询。
  refineEnabled: false,
  refineThreshold: 0.6,
  maxRefinements: 3,
  // Adapter contract for the single-dispatch guarantee. Default refuses adapters
  // known to re-dispatch below prepared.stream (antigravity); relax only after
  // verifying that specific adapter end-to-end.
  routeContract: 'single-dispatch',
  // 顾问调用要用的传输（只对 antigravity 有意义）：
  //   ''    不干预，适配器用自己的默认（acp，且失败会自动换 cli → 两次派发）
  //   'cli' 按调用传 agyTransport:'cli'，结构性去掉 ACP→CLI 自动换路
  // single-dispatch 契约下 antigravity 必须填 'cli'，否则整轮零确认零派发。
  routeTransport: '',
  // 降级路由（`provider/model`）：主路由遇到限流 / 5xx / 路由不可用时，
  // 换这条**用户显式配置**的路由再试一次；留空表示不降级，只报失败。
  // 这是失败路径上的「换一条路由」，与 #9 的 `gates.fallback`（顾问未按格式输出
  // → 保守打回）无关，两者不共用字段、不共用判定路径。
  fallbackRoute: '',
  // 按调用传 agySandbox:true（agy --sandbox，终端受限）。纵深防御，默认关闭：
  // 契约靠 route-observer 的事后观测强制，不靠沙箱。
  routeSandbox: false,
  // 可选的收尾复核，默认关闭。MiniMax Code 的普通模式由主模型决定何时请顾问，
  // 首答不会自动追加一次复核。需要额外的收尾检查时显式设为 true。
  // 开启后有建议就把建议交回主模型重写回复；NO_CONCERNS 或调用失败则回合照常关闭。
  finalReview: false,
  // 收尾审阅的总预算（毫秒）：含确认、请求与解析。对齐上游 ADVISOR_CALL_TIMEOUT_MS。
  finalReviewTimeoutMs: 300000,
  // 同一轮里最多审几次（防自激循环的硬闸门）。
  finalReviewMaxPerTurn: 2,
  // 「中途汇报」回合（只读巡检 / 把事情挂到稍后）怎么处理：
  //   'skip'   跳过这一次收尾审阅（默认；这一轮本来就没交付什么）
  //   'review' 照审，但用阶段巡检口径（REVIEW_NOTE_PROACTIVE），不拿「此刻没有东西
  //             留到以后」去审一个本来就留了东西的回合
  finalReviewInterimMode: 'skip',
  // proactive（定时巡检）模式下的早停兜底：回合没走到巡检步数就收尾时，
  // 补一次收尾审阅（否则短回合一次顾问都碰不到）。
  finalReviewProactiveFallback: true,
  // ---- 独立复核（audit，首版只做显式标记）----
  // 触发口径：'explicit' 只认 `/advisor audit` 的一次性标记（默认）；
  // 'off' 关掉这条通道（标记会被拒绝）。'suggest' / 'risk'（建议 / 按风险排队）属后续，
  // 现在写进配置也按 'explicit' 处理——**绝不因为配置里写了就自动外发**。
  auditPolicy: 'explicit',
  // 深度：首版只有 'blind'（一次盲答 + 主模型对照）。'blind_compare'（A2 核对）属后续，
  // 现在写进配置也按 'blind' 处理，并在状态里如实说明降级。
  auditDepth: 'blind',
  // 领域模板：首版只有 'general'（固定骨架 + 通用检查项）。领域模板属后续。
  auditTemplate: 'general',
  // 谱系口径：'prefer_different' 尽量不同模型即可，未核实也照发但如实标「谱系未核实」；
  // 'require_verified_different' 要求可核实的跨谱系——本机拿不到谱系证明，
  // 这种口径下不外发，并让用户选择路由或改回 prefer_different。
  auditFamilyPolicy: 'prefer_different',
  // A1 盲答请求的超时（毫秒）。独立复核是用户明确要求的一次性动作，不套用巡检的短超时。
  auditTimeoutMs: 100000,
  // 一次性标记的有效期（毫秒）：过期前没有下一条人工请求，标记作废且不发。
  auditMarkTtlMs: 1800000,
  // 决策日志：把每次顾问介入的元数据（不含正文）落盘，便于跨会话汇总效果。
  // 默认开；关掉即完全不写盘。
  decisionLogEnabled: true,
  // 决策日志文件路径；空串表示用默认路径（$DSH_HOME/consult-advisor/decisions.jsonl）。
  decisionLogPath: '',
  // 决策日志轮转阈值（字节）与保留文件数。
  decisionLogMaxBytes: 1048576,
  decisionLogMaxFiles: 3,
  // 预算上限（次数 / token）。0 或负数 = 不限。
  // 会话内：单个会话累计；每日：跨会话、跨重启（按本地自然日从日志统计）。
  budgetMaxCallsPerSession: 0,
  budgetMaxTokensPerSession: 0,
  budgetMaxCallsPerDay: 0,
  budgetMaxTokensPerDay: 0,
  // 疑难会诊模式（breakthrough）多信号「卡住」检测默认阈值（简单任务保持零打扰）。
  stuckConsecutiveErrorsThreshold: 2,
  stuckToolCallsThreshold: 16,
  stuckFileOpsThreshold: 5,
  stuckElapsedMs: 180000,
  stuckMinStepsForElapsed: 8,
  stuckNoProgressSteps: 10,
  stuckTestFailuresThreshold: 2,
})

/** 允许的审阅/求助阶段。 */
export const PHASES = Object.freeze(['plan', 'stuck', 'pivot', 'final', 'solve', 'decide'])

/** 允许的介入策略。 */
export const STRATEGIES = Object.freeze(['minimax', 'breakthrough', 'proactive'])

/** 允许的主模型生效范围。 */
export const SCOPES = Object.freeze(['all', 'selected'])

/**
 * 归一化模型键（provider/model）。
 * @param {unknown} provider 提供方。
 * @param {unknown} model 模型 id。
 * @returns {string} 归一化键，不完整时返回空串。
 */
export function normalizeModelKey(provider, model) {
  const p = typeof provider === 'string' ? provider.trim().toLowerCase() : ''
  const m = typeof model === 'string' ? model.trim() : ''
  return p !== '' && m !== '' ? `${p}/${m}` : ''
}

/**
 * 归一化主模型白名单（数组或逗号/换行分隔字符串）。
 * @param {unknown} raw 原始值。
 * @returns {string[]} 去重后的 "provider/model" 列表。
 */
export function normalizeModelList(raw) {
  const items = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(/[\n,]+/)
      : []
  const out = []
  const seen = new Set()
  for (const item of items) {
    if (typeof item !== 'string') continue
    const trimmed = item.trim()
    const slash = trimmed.indexOf('/')
    if (slash <= 0 || slash === trimmed.length - 1) continue
    const key = normalizeModelKey(trimmed.slice(0, slash), trimmed.slice(slash + 1))
    if (key === '' || seen.has(key)) continue
    seen.add(key)
    out.push(key)
  }
  return out
}

function positiveInt(value, fallback) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : fallback
}

/**
 * 归一化「正数上限」：与 `nonNegativeInt` 一样接受数字字符串，但 0 与负数非法。
 *
 * 之所以单独一个：图片体积上限是**正数**上限（0 不表示「不限」，而是非法值，
 * 非法即回落默认），而张数上限允许 0 表示「不限」。两个字段的语义不同，
 * 解析口径必须跟着语义走。
 * @param {unknown} value 原始值。
 * @param {number} fallback 默认值。
 * @returns {number} 归一化后的上限。
 */
function positiveIntLoose(value, fallback) {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return value
  if (typeof value === 'string') {
    const parsed = Number(value)
    if (Number.isSafeInteger(parsed) && parsed > 0) return parsed
  }
  return fallback
}

/**
 * 归一化「可为 0 的上限」：0 是合法值（表示不限），负数与非法值退回默认值。
 * @param {unknown} value 原始值。
 * @param {number} fallback 默认值。
 * @returns {number} 归一化后的上限。
 */
function nonNegativeInt(value, fallback) {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return value
  if (typeof value === 'string') {
    const parsed = Number(value)
    if (Number.isSafeInteger(parsed) && parsed >= 0) return parsed
  }
  return fallback
}

function text(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function bool(value, fallback) {
  return typeof value === 'boolean' ? value : fallback
}

// 只信任本模块生成的缺省值。复制后显式写回与缺省同值，也必须按用户显式配置处理。
const implicitConversationBudgets = new WeakSet()
const implicitOutputBudgets = new WeakSet()
const implicitInputBudgets = new WeakSet()

/**
 * 归一化插件行配置。
 * @param {unknown} raw 插件行里的 config 对象（字面值或 volatile 引用字段）。
 * @param {{migrateLegacyPersistedBudgets?: boolean}} [options] 插件激活时把旧版保存的
 *   2048 输出上限与 6000 输入上限视为未设置，让模型能力与实际推理档位决定输出预算。
 * @returns {{ok: boolean, config: typeof DEFAULTS, problems: string[]}} 归一化结果与问题列表。
 */
export function normalizeConfig(raw, options = {}) {
  const source = typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? raw : {}
  const read = (key, fallback) => readValue(source[key], fallback)
  const problems = []
  const config = { ...DEFAULTS }
  const migrateLegacyPersistedBudgets = options?.migrateLegacyPersistedBudgets === true

  config.enabled = read('enabled', DEFAULTS.enabled) === true
  config.pilotPreset = text(read('pilotPreset', DEFAULTS.pilotPreset))
  config.route = text(read('route', DEFAULTS.route))
  config.provider = text(read('provider', DEFAULTS.provider))
  config.model = text(read('model', DEFAULTS.model))
  if (config.provider === '' && config.model === '' && config.route !== '') {
    const slash = config.route.indexOf('/')
    if (slash > 0 && slash < config.route.length - 1) {
      config.provider = config.route.slice(0, slash).trim()
      config.model = config.route.slice(slash + 1).trim()
    }
  }
  config.reasoningEffort = text(read('reasoningEffort', DEFAULTS.reasoningEffort))
  const rawStrategy = read('strategy', DEFAULTS.strategy)
  config.strategy = STRATEGIES.includes(rawStrategy) ? rawStrategy : DEFAULTS.strategy
  const rawSteps = read('reviewEverySteps', DEFAULTS.reviewEverySteps)
  const parsedSteps = positiveInt(typeof rawSteps === 'string' ? Number(rawSteps) : rawSteps, DEFAULTS.reviewEverySteps)
  config.reviewEverySteps = Math.max(1, Math.min(100, parsedSteps))
  config.scope = read('scope', DEFAULTS.scope) === 'selected' ? 'selected' : 'all'
  config.mainModels = normalizeModelList(read('mainModels', DEFAULTS.mainModels))
  config.requireOwnerSource = bool(read('requireOwnerSource', DEFAULTS.requireOwnerSource), DEFAULTS.requireOwnerSource)
  config.confirmBeforeSend = bool(read('confirmBeforeSend', DEFAULTS.confirmBeforeSend), DEFAULTS.confirmBeforeSend)
  config.redactBeforeSend = bool(read('redactBeforeSend', DEFAULTS.redactBeforeSend), DEFAULTS.redactBeforeSend)
  const rawSecretPolicy = read('secretPolicy', undefined)
  if (rawSecretPolicy === undefined || rawSecretPolicy === '') {
    config.secretPolicy = DEFAULTS.secretPolicy
  } else if (rawSecretPolicy === 'mask' || rawSecretPolicy === 'block') {
    config.secretPolicy = rawSecretPolicy
  } else {
    // 隐私字段 fail-closed：非法凭据策略回落为最严格的 block 并显式报错，绝不静默降级为宽松模式。
    config.secretPolicy = 'block'
    problems.push(`secretPolicy 配置非法（${String(rawSecretPolicy)}），已按安全优先回落为 block`)
  }
  const rawPrivacyTier = read('privacyTier', undefined)
  if (rawPrivacyTier === undefined || rawPrivacyTier === '') {
    config.privacyTier = DEFAULTS.privacyTier
  } else if (rawPrivacyTier === 'full' || rawPrivacyTier === 'summary') {
    config.privacyTier = rawPrivacyTier
  } else {
    // 隐私字段 fail-closed：非法隐私档位回落为最小外发 summary 并显式报错，避免拼写错误静默退回 full。
    config.privacyTier = 'summary'
    problems.push(`privacyTier 配置非法（${String(rawPrivacyTier)}），已按安全优先回落为 summary`)
  }
  config.outboundImagesEnabled = bool(read('outboundImagesEnabled', DEFAULTS.outboundImagesEnabled), DEFAULTS.outboundImagesEnabled)
  config.maxOutboundImages = nonNegativeInt(read('maxOutboundImages', DEFAULTS.maxOutboundImages), DEFAULTS.maxOutboundImages)
  config.maxOutboundImageBytes = positiveIntLoose(read('maxOutboundImageBytes', DEFAULTS.maxOutboundImageBytes), DEFAULTS.maxOutboundImageBytes)
  const rawContextMode = read('contextMode', undefined)
  config.contextModeExplicit = rawContextMode === 'compact' || rawContextMode === 'full'
  config.contextMode = rawContextMode === 'compact' ? 'compact' : 'full'
  const rawContextStrategy = read('contextStrategy', undefined)
  config.contextStrategyExplicit = rawContextStrategy === 'economy' || rawContextStrategy === 'smart' || rawContextStrategy === 'complete'
  config.contextStrategy = config.contextStrategyExplicit ? rawContextStrategy : DEFAULTS.contextStrategy
  config.multiBatchEnabled = bool(read('multiBatchEnabled', DEFAULTS.multiBatchEnabled), DEFAULTS.multiBatchEnabled)
  config.maxBatchesPerReview = Math.min(16, Math.max(1, positiveInt(read('maxBatchesPerReview', DEFAULTS.maxBatchesPerReview), DEFAULTS.maxBatchesPerReview)))
  config.maxChunkRetries = Math.min(3, nonNegativeInt(read('maxChunkRetries', DEFAULTS.maxChunkRetries), DEFAULTS.maxChunkRetries))
  config.reviewProfile = read('reviewProfile', DEFAULTS.reviewProfile) === 'security' ? 'security' : 'general'
  config.routeContract = read('routeContract', DEFAULTS.routeContract) === 'allow-unverified' ? 'allow-unverified' : 'single-dispatch'
  config.routeTransport = read('routeTransport', DEFAULTS.routeTransport) === 'cli' ? 'cli' : ''
  config.routeSandbox = read('routeSandbox', DEFAULTS.routeSandbox) === true
  // 降级路由：只接受 `provider/model` 这一种显式写法；写坏了就当没配（不降级）。
  config.fallbackRoute = text(read('fallbackRoute', DEFAULTS.fallbackRoute))

  // pilotPreset 为空串表示不按 preset 筛选：没有 agent preset 的部署
  // （例如 SDK profile）里所有原生顶层会话都在范围内。

  const rawMaxInputTokens = read('maxInputTokens', undefined)
  const legacyPersistedInputCap = migrateLegacyPersistedBudgets
    && rawMaxInputTokens === DEFAULTS.maxInputTokens
  config.maxInputTokensExplicit = rawMaxInputTokens !== undefined
    && !legacyPersistedInputCap
    && !(rawMaxInputTokens === DEFAULTS.maxInputTokens && implicitInputBudgets.has(source))
  if (!config.maxInputTokensExplicit) implicitInputBudgets.add(config)
  config.maxInputTokens = positiveInt(rawMaxInputTokens, DEFAULTS.maxInputTokens)
  const rawMaxOutputTokens = read('maxOutputTokens', undefined)
  const legacyPersistedOutputCap = migrateLegacyPersistedBudgets
    && rawMaxOutputTokens === LEGACY_PERSISTED_MAX_OUTPUT_TOKENS
  config.maxOutputTokensExplicit = rawMaxOutputTokens !== undefined
    && !legacyPersistedOutputCap
    && !(rawMaxOutputTokens === DEFAULTS.maxOutputTokens && implicitOutputBudgets.has(source))
  if (!config.maxOutputTokensExplicit) implicitOutputBudgets.add(config)
  config.maxOutputTokens = legacyPersistedOutputCap
    ? DEFAULTS.maxOutputTokens
    : positiveInt(rawMaxOutputTokens, DEFAULTS.maxOutputTokens)
  if (config.maxInputTokensExplicit && !config.maxOutputTokensExplicit && config.maxOutputTokens > config.maxInputTokens) {
    config.maxOutputTokens = config.maxInputTokens
  }
  config.maxResponseBytes = Math.min(131072, Math.max(4096, positiveInt(read('maxResponseBytes', DEFAULTS.maxResponseBytes), DEFAULTS.maxResponseBytes)))
  config.modelContextWindow = nonNegativeInt(read('modelContextWindow', DEFAULTS.modelContextWindow), DEFAULTS.modelContextWindow)
  const rawConversationBytes = read('maxConversationBytes', undefined)
  const legacyPersistedConversationCap = migrateLegacyPersistedBudgets
    && rawConversationBytes === DEFAULTS.maxConversationBytes
  config.maxConversationBytesExplicit = rawConversationBytes !== undefined
    && !legacyPersistedConversationCap
    && !(rawConversationBytes === DEFAULTS.maxConversationBytes && implicitConversationBudgets.has(source))
  if (!config.maxConversationBytesExplicit) implicitConversationBudgets.add(config)
  config.maxConversationBytes = Math.min(1_048_576, positiveInt(rawConversationBytes, DEFAULTS.maxConversationBytes))
  config.maxFocusCodePoints = Math.min(8192, Math.max(256, positiveInt(read('maxFocusCodePoints', DEFAULTS.maxFocusCodePoints), DEFAULTS.maxFocusCodePoints)))
  const rawMaxEvents = read('maxEvents', undefined)
  const legacyPersistedEventsWindow = migrateLegacyPersistedBudgets
    && rawMaxEvents === LEGACY_PERSISTED_MAX_EVENTS
  config.maxEvents = legacyPersistedEventsWindow
    ? DEFAULTS.maxEvents
    : positiveInt(rawMaxEvents, DEFAULTS.maxEvents)
  config.confirmationTimeoutMs = positiveInt(read('confirmationTimeoutMs', DEFAULTS.confirmationTimeoutMs), DEFAULTS.confirmationTimeoutMs)
  config.requestTimeoutMs = positiveInt(read('requestTimeoutMs', DEFAULTS.requestTimeoutMs), DEFAULTS.requestTimeoutMs)
  config.proactiveTimeoutMs = positiveInt(read('proactiveTimeoutMs', DEFAULTS.proactiveTimeoutMs), DEFAULTS.proactiveTimeoutMs)
  config.maxConcurrentPerProfile = positiveInt(read('maxConcurrentPerProfile', DEFAULTS.maxConcurrentPerProfile), DEFAULTS.maxConcurrentPerProfile)
  config.maxConsultationsPerTurn = positiveInt(read('maxConsultationsPerTurn', DEFAULTS.maxConsultationsPerTurn), DEFAULTS.maxConsultationsPerTurn)
  config.breakthroughMaxPerTurn = positiveInt(read('breakthroughMaxPerTurn', DEFAULTS.breakthroughMaxPerTurn), DEFAULTS.breakthroughMaxPerTurn)
  config.strictPhaseContract = bool(read('strictPhaseContract', DEFAULTS.strictPhaseContract), DEFAULTS.strictPhaseContract)
  config.refineEnabled = read('refineEnabled', DEFAULTS.refineEnabled) === true
  const threshold = read('refineThreshold', DEFAULTS.refineThreshold)
  config.refineThreshold = typeof threshold === 'number' && Number.isFinite(threshold)
    && threshold >= 0 && threshold <= 1
    ? threshold
    : DEFAULTS.refineThreshold
  config.maxRefinements = positiveInt(read('maxRefinements', DEFAULTS.maxRefinements), DEFAULTS.maxRefinements)
  config.finalReview = read('finalReview', DEFAULTS.finalReview) === true
  config.finalReviewTimeoutMs = positiveInt(read('finalReviewTimeoutMs', DEFAULTS.finalReviewTimeoutMs), DEFAULTS.finalReviewTimeoutMs)
  config.finalReviewMaxPerTurn = positiveInt(read('finalReviewMaxPerTurn', DEFAULTS.finalReviewMaxPerTurn), DEFAULTS.finalReviewMaxPerTurn)
  config.finalReviewInterimMode = read('finalReviewInterimMode', DEFAULTS.finalReviewInterimMode) === 'review' ? 'review' : 'skip'
  config.finalReviewProactiveFallback = bool(read('finalReviewProactiveFallback', DEFAULTS.finalReviewProactiveFallback), DEFAULTS.finalReviewProactiveFallback)
  // 独立复核：只认已实现的口径，写错或写了未实现的值一律回落默认（不因为配置坏了就自动外发）。
  const rawAuditPolicy = read('auditPolicy', DEFAULTS.auditPolicy)
  config.auditPolicy = rawAuditPolicy === 'off' ? 'off' : 'explicit'
  // 深度与模板：首版只有 'blind' + 'general'。配置里写了别的值也按这个执行，
  // 状态里如实说明「按首版口径执行」，不假装做到了配置要求的深度。
  void read('auditDepth', DEFAULTS.auditDepth)
  config.auditDepth = 'blind'
  config.auditTemplate = 'general'
  const rawAuditFamily = read('auditFamilyPolicy', DEFAULTS.auditFamilyPolicy)
  config.auditFamilyPolicy = rawAuditFamily === 'require_verified_different' ? 'require_verified_different' : 'prefer_different'
  config.auditTimeoutMs = positiveInt(read('auditTimeoutMs', DEFAULTS.auditTimeoutMs), DEFAULTS.auditTimeoutMs)
  config.auditMarkTtlMs = nonNegativeInt(read('auditMarkTtlMs', DEFAULTS.auditMarkTtlMs), DEFAULTS.auditMarkTtlMs)
  config.decisionLogEnabled = bool(read('decisionLogEnabled', DEFAULTS.decisionLogEnabled), DEFAULTS.decisionLogEnabled)
  config.decisionLogPath = text(read('decisionLogPath', DEFAULTS.decisionLogPath))
  config.decisionLogMaxBytes = positiveInt(read('decisionLogMaxBytes', DEFAULTS.decisionLogMaxBytes), DEFAULTS.decisionLogMaxBytes)
  config.decisionLogMaxFiles = positiveInt(read('decisionLogMaxFiles', DEFAULTS.decisionLogMaxFiles), DEFAULTS.decisionLogMaxFiles)
  config.budgetMaxCallsPerSession = nonNegativeInt(read('budgetMaxCallsPerSession', DEFAULTS.budgetMaxCallsPerSession), DEFAULTS.budgetMaxCallsPerSession)
  config.budgetMaxTokensPerSession = nonNegativeInt(read('budgetMaxTokensPerSession', DEFAULTS.budgetMaxTokensPerSession), DEFAULTS.budgetMaxTokensPerSession)
  config.budgetMaxCallsPerDay = nonNegativeInt(read('budgetMaxCallsPerDay', DEFAULTS.budgetMaxCallsPerDay), DEFAULTS.budgetMaxCallsPerDay)
  config.budgetMaxTokensPerDay = nonNegativeInt(read('budgetMaxTokensPerDay', DEFAULTS.budgetMaxTokensPerDay), DEFAULTS.budgetMaxTokensPerDay)
  config.stuckConsecutiveErrorsThreshold = positiveInt(read('stuckConsecutiveErrorsThreshold', DEFAULTS.stuckConsecutiveErrorsThreshold), DEFAULTS.stuckConsecutiveErrorsThreshold)
  config.stuckToolCallsThreshold = positiveInt(read('stuckToolCallsThreshold', DEFAULTS.stuckToolCallsThreshold), DEFAULTS.stuckToolCallsThreshold)
  config.stuckFileOpsThreshold = positiveInt(read('stuckFileOpsThreshold', DEFAULTS.stuckFileOpsThreshold), DEFAULTS.stuckFileOpsThreshold)
  config.stuckElapsedMs = positiveInt(read('stuckElapsedMs', DEFAULTS.stuckElapsedMs), DEFAULTS.stuckElapsedMs)
  config.stuckMinStepsForElapsed = positiveInt(read('stuckMinStepsForElapsed', DEFAULTS.stuckMinStepsForElapsed), DEFAULTS.stuckMinStepsForElapsed)
  config.stuckNoProgressSteps = positiveInt(read('stuckNoProgressSteps', DEFAULTS.stuckNoProgressSteps), DEFAULTS.stuckNoProgressSteps)
  config.stuckTestFailuresThreshold = positiveInt(read('stuckTestFailuresThreshold', DEFAULTS.stuckTestFailuresThreshold), DEFAULTS.stuckTestFailuresThreshold)

  if (config.enabled) {
    if (config.provider === '') problems.push('enabled=true 时必须配置 provider')
    if (config.model === '') problems.push('enabled=true 时必须配置 model')
  }
  if (rawMaxInputTokens !== undefined && config.maxOutputTokens > config.maxInputTokens) {
    problems.push('maxOutputTokens 不得大于 maxInputTokens')
  }
  if (config.modelContextWindow > 0 && config.maxOutputTokens >= config.modelContextWindow) {
    problems.push('maxOutputTokens 不得大于或等于 modelContextWindow')
  }
  return { ok: problems.length === 0, config, problems }
}

/**
 * 判断某个 agent 是否属于试点范围。
 *
 * `pilotPreset` 为空字符串表示"不按 preset 筛选"：这类部署（例如 SDK profile，
 * 它根本没有 agent preset）里所有原生顶层会话都在范围内。
 * @param {string|undefined} presetId 该 agent 实际绑定的 preset id。
 * @param {typeof DEFAULTS} config 归一化配置。
 * @returns {boolean} 是否属于试点范围。
 */
export function isPilotPreset(presetId, config) {
  if (config.pilotPreset === '') return true
  return typeof presetId === 'string' && presetId === config.pilotPreset
}

/**
 * 读出某个 agent 当前实际绑定的 preset id。
 *
 * 优先用注册表按会话投影读到的"已提交选择"（会话中途换过 preset 也会跟着变），
 * 再回退到会话头里记录的创建时 preset。
 * @param {object} ctx 宿主上下文。
 * @param {object} agent 宿主 agent。
 * @returns {string|undefined} preset id。
 */
export function resolvePresetId(ctx, agent) {
  const session = agent?.session
  try {
    const registry = typeof ctx?.get === 'function' ? ctx.get('agentPresets') : undefined
    const recorded = registry?.presetForSession?.(session)
    if (typeof recorded === 'string' && recorded.length > 0) return recorded
  } catch {
    // 注册表不可用时回退到会话头。
  }
  const header = session?.header
  return typeof header?.agentPreset === 'string' ? header.agentPreset : undefined
}

/**
 * 判断会话是否为原生顶层会话（排除子代理、团队成员等非顶层会话）。
 *
 * `isSeeded` 只表示会话带有继承前缀。WSL 的标准会话和用户主动创建的分支都属于这一类，
 * 也都能直接接收用户消息，因此不能仅凭该标志隐藏顾问工具。真正的子代理与团队成员由
 * `origin` 或 `delegationDepth` 标识，继续排除。
 * @param {{session?: {header?: {origin?: string, delegationDepth?: number, isSeeded?: boolean}}}} agent 宿主 agent。
 * @returns {boolean} 是否为原生顶层会话。
 */
export function isNativeTopLevel(agent) {
  const header = agent?.session?.header
  if (header === undefined) return false
  if (header.origin === 'subagent') return false
  if (typeof header.delegationDepth === 'number' && header.delegationDepth > 0) return false
  return true
}

/**
 * 判断当前主模型是否与顾问模型完全相同（防自问自答）。
 * @param {{provider?: string, model?: string}|undefined} modelSelection 当前主模型选择。
 * @param {{provider?: string, model?: string}|undefined} route 顾问路由。
 * @returns {boolean} 是否为同一模型。
 */
export function isSameModel(modelSelection, route) {
  const mainKey = normalizeModelKey(modelSelection?.provider, modelSelection?.model)
  const advisorKey = normalizeModelKey(route?.provider, route?.model)
  return mainKey !== '' && advisorKey !== '' && mainKey === advisorKey
}

/**
 * 判断当前主模型是否在顾问生效范围内。
 *
 * 会话内若通过 `/advisor <provider>/<model>` 手动接管了顾问模型，则无视全局主模型筛选直接放行。
 * @param {{provider?: string, model?: string}|undefined} modelSelection 当前主模型选择。
 * @param {typeof DEFAULTS} config 归一化配置。
 * @param {{provider?: string, model?: string}|undefined} [sessionOverride] 会话级覆盖。
 * @returns {boolean} 是否命中生效范围。
 */
export function matchesMainModel(modelSelection, config, sessionOverride) {
  if (sessionOverride && (sessionOverride.provider || sessionOverride.model)) return true
  if (config?.scope !== 'selected') return true
  const currentKey = normalizeModelKey(modelSelection?.provider, modelSelection?.model)
  if (currentKey === '') return false
  const allowed = Array.isArray(config.mainModels) ? config.mainModels : []
  return allowed.includes(currentKey)
}
