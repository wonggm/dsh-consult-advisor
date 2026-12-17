/**
 * 按请求计算顾问上下文容量与证据预算（纯函数，无副作用）。
 *
 * 职责：
 * 1. 从可验证的路由/目录/显式配置中识别模型上下文窗口，不把历史校验项 `maxInputTokens`
 *    当作模型窗口声明；窗口未知时显式标记 `estimated: true` 并沿用保守估计。
 * 2. 扣除系统提示、协议槽位/焦点/尾注开销、图片估算、输出预留与安全余量，得出可用于
 *    对话证据的 Token 与 UTF-8 字节上限，并与用户配置的 `maxConversationBytes` 取交集。
 * 3. 提供单条正文与工具参数的软参考上限（超过参考值时可借用剩余总预算，不再先硬截）。
 */

/** 单条正文默认软预算参考（128 KB，十进制，与文档口径一致）。 */
export const SOFT_MESSAGE_BYTES = 128_000

/** 单条工具参数默认软预算参考（64 KB，十进制）。 */
export const SOFT_TOOL_ARGS_BYTES = 64_000

/** 保守估算换算比例：每 3 字节 UTF-8 约计 1 Token（与 `src/budget.js` 口径一致）。 */
export const BYTES_PER_TOKEN_CONSERVATIVE = 3

/** 单张图片的保守 Token 开销估算。 */
export const ESTIMATED_TOKENS_PER_IMAGE = 1000

/** 模型上下文窗口安全余量默认比例（10%）。 */
export const DEFAULT_SAFETY_MARGIN_RATIO = 0.1

/** 安全余量上下界（Token）。 */
export const MIN_SAFETY_MARGIN_TOKENS = 1024
export const MAX_SAFETY_MARGIN_TOKENS = 16384

/** 模型上下文窗口未知时采用的保守默认窗口（Token），用于预留输出与安全余量。 */
export const CONSERVATIVE_UNKNOWN_WINDOW_TOKENS = 128_000

/** `tool`、显式 `audit` 与 `finalReview` 在可信窗口下的自适应对话字节上限。 */
export const ADAPTIVE_MAX_CONVERSATION_BYTES = 320_000

/** 支持的上下文策略（独立于协作模式与 compact/full）。 */
export const CONTEXT_STRATEGIES = Object.freeze(['economy', 'smart', 'complete'])

function positiveSafeInt(value) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : 0
}

/**
 * 按保守口径将 UTF-8 字节数折算为 Token 数。
 * @param {number} bytes UTF-8 字节数。
 * @returns {number} 估算 Token 数（非负整数）。
 */
export function estimateTokensForBytes(bytes) {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) return 0
  return Math.ceil(bytes / BYTES_PER_TOKEN_CONSERVATIVE)
}

/**
 * 从路由配置或模型目录条目中提取可验证的上下文窗口大小。
 * 只读取明确声明窗口容量的数值字段，不猜测、不硬编码模型名查表。
 * @param {unknown} source 路由准备结果或模型目录条目。
 * @returns {number} 窗口 Token 数；未知返回 0。
 */
export function extractVerifiedContextWindow(source) {
  if (source === null || typeof source !== 'object') return 0
  const nested = positiveSafeInt(source.context?.contextWindow)
  if (nested > 0) return nested
  for (const key of [
    'contextWindow',
    'maxContextTokens',
    'contextLength',
    'context_length',
    'max_context_tokens',
    'inputTokenLimit',
  ]) {
    const candidate = positiveSafeInt(source[key])
    if (candidate > 0) return candidate
  }
  return 0
}

/**
 * 从路由配置或模型目录条目中提取可验证的模型最大输出硬上限（Token）。
 * 仅读取明确声明能力硬顶的字段，不把 DSH 适配器请求默认值 `defaultMaxTokens`
 * 当作模型能力硬上限，避免反过来压低思考模型预算或用户显式 `maxOutputTokens`。
 * @param {unknown} source 路由准备结果或模型目录条目。
 * @returns {number} 输出硬上限 Token 数；未知返回 0。
 */
export function extractVerifiedMaxOutputTokens(source) {
  if (source === null || typeof source !== 'object') return 0
  for (const key of ['maxOutputTokens', 'max_output_tokens', 'outputTokenLimit']) {
    const candidate = positiveSafeInt(source[key])
    if (candidate > 0) return candidate
  }
  return 0
}

/**
 * 提取适配器或目录声明的默认输出 Token 值（信息字段，不作硬上限钳制）。
 * @param {unknown} source 路由准备结果或模型目录条目。
 * @returns {number} 默认输出 Token 数；未知返回 0。
 */
export function extractDefaultMaxTokens(source) {
  if (source === null || typeof source !== 'object') return 0
  for (const key of ['defaultMaxTokens', 'maxTokens']) {
    const candidate = positiveSafeInt(source[key])
    if (candidate > 0) return candidate
  }
  return 0
}

/**
 * 从模型元数据中提取思考/推理能力声明（区分「支持思考」「支持关闭」与「默认开启档位」）。
 * @param {unknown} source 路由准备结果或模型目录条目。
 * @returns {{supportsReasoning: boolean, supportsOff: boolean, defaultReasoningEffort: string}}
 */
export function extractReasoningMetadata(source) {
  if (source === null || typeof source !== 'object') {
    return { supportsReasoning: false, supportsOff: false, defaultReasoningEffort: '' }
  }
  const defaultEffort = typeof source.reasoning?.defaultEffort === 'string'
    ? source.reasoning.defaultEffort.trim().toLowerCase()
    : ''
  const efforts = Array.isArray(source.reasoning?.efforts)
    ? source.reasoning.efforts
      .map(entry => (typeof entry === 'string' ? entry.trim().toLowerCase() : (typeof entry?.id === 'string' ? entry.id.trim().toLowerCase() : '')))
      .filter(Boolean)
    : []
  const hasActiveEffort = efforts.some(id => id !== 'off' && id !== 'none')
  const supportsOff = efforts.some(id => id === 'off' || id === 'none')
    || defaultEffort === 'off'
    || defaultEffort === 'none'
  const supportsReasoning = source.supportsThinking === true
    || hasActiveEffort
    || (defaultEffort !== '' && defaultEffort !== 'off' && defaultEffort !== 'none')
  return {
    supportsReasoning,
    supportsOff,
    defaultReasoningEffort: defaultEffort,
  }
}

/**
 * 解析当前目标路由的容量信息。
 * 优先级：路由准备态 (`preparedConfig`) > 宿主模型目录 (`modelInfo`) > 显式配置 (`config.modelContextWindow`) > 未知。
 * 明确忽略历史校验项 `config.maxInputTokens`。
 * @param {{preparedConfig?: object, modelInfo?: object, config?: object}} [input] 容量来源。
 * @returns {{contextWindow: number, maxOutputTokens: number, defaultMaxTokens: number, windowSource: 'route'|'catalog'|'config'|'unknown', estimated: boolean, supportsReasoning: boolean, supportsOff: boolean, defaultReasoningEffort: string}}
 */
export function resolveRouteCapacity(input = {}) {
  const fromRoute = extractVerifiedContextWindow(input?.preparedConfig)
  const fromCatalog = extractVerifiedContextWindow(input?.modelInfo)
  const fromConfig = positiveSafeInt(input?.config?.modelContextWindow)
  let contextWindow = 0
  let windowSource = 'unknown'
  if (fromRoute > 0) {
    contextWindow = fromRoute
    windowSource = 'route'
  } else if (fromCatalog > 0) {
    contextWindow = fromCatalog
    windowSource = 'catalog'
  } else if (fromConfig > 0) {
    contextWindow = fromConfig
    windowSource = 'config'
  }
  const maxOutputTokens = extractVerifiedMaxOutputTokens(input?.preparedConfig)
    || extractVerifiedMaxOutputTokens(input?.modelInfo)
    || 0
  const defaultMaxTokens = extractDefaultMaxTokens(input?.preparedConfig)
    || extractDefaultMaxTokens(input?.modelInfo)
    || 0
  const routeReasoning = extractReasoningMetadata(input?.preparedConfig)
  const catalogReasoning = extractReasoningMetadata(input?.modelInfo)
  const supportsReasoning = routeReasoning.supportsReasoning || catalogReasoning.supportsReasoning
  const supportsOff = routeReasoning.supportsOff || catalogReasoning.supportsOff
  const defaultReasoningEffort = routeReasoning.defaultReasoningEffort || catalogReasoning.defaultReasoningEffort
  return Object.freeze({
    contextWindow,
    maxOutputTokens,
    defaultMaxTokens,
    windowSource,
    estimated: windowSource === 'unknown',
    supportsReasoning,
    supportsOff,
    defaultReasoningEffort,
  })
}

/** 旧版插件持久化默认输出上限（用于识别并提示迁移，绝不自动改写用户配置）。 */
export const LEGACY_PERSISTED_MAX_OUTPUT_TOKENS = 2048

/**
 * 计算本次顾问请求的实际 `maxTokens` 上限与来源元数据（将 API 硬顶与正文简洁建议解耦）。
 *
 * 思考/推理模型（Claude Extended Thinking、Gemini Thinking、OpenAI Reasoning 等）的
 * 思考链消耗计入 `max_tokens` 总额。仅在本次实际开启思考（显式指定非 off 档位，或
 * 模型默认档位非 off，或仅支持思考且不支持 off）且未显式锁死 `maxOutputTokens` 时
 * 自动预留推理空间；若用户显式配置了 `maxOutputTokens`（含旧版持久化 2048）或历史
 * `maxInputTokens`，严格遵守用户上界不自动改写配置，同时输出准确来源与只读迁移提示。
 * @param {{
 *   config?: {maxOutputTokens?: number, maxOutputTokensExplicit?: boolean, maxInputTokens?: number, maxInputTokensExplicit?: boolean, reasoningEffort?: string},
 *   routeCapacity?: {contextWindow?: number, maxOutputTokens?: number, defaultMaxTokens?: number, supportsReasoning?: boolean, supportsOff?: boolean, defaultReasoningEffort?: string},
 *   reasoningEffort?: string,
 *   channel?: string,
 * }} [options]
 * @returns {{
 *   maxTokens: number,
 *   source: 'default'|'dynamic_reasoning'|'dynamic_audit'|'legacy_persisted_2048'|'explicit_config',
 *   configuredValue?: number,
 *   reasoningActive: boolean,
 *   dynamicCandidate: number,
 *   clampedBy: 'none'|'model_cap'|'context_window'|'max_input_tokens',
 *   legacyMigrationHint: boolean,
 * }} 实际下发给路由的 `maxTokens` 与来源诊断。
 */
export function resolveEffectiveMaxOutputTokensWithMeta(options = {}) {
  const config = options?.config ?? {}
  const capacity = options?.routeCapacity ?? {}
  const base = positiveSafeInt(config.maxOutputTokens) || 4096
  const modelCap = positiveSafeInt(capacity.maxOutputTokens)
  const windowTokens = positiveSafeInt(capacity.contextWindow)
  const explicitInputCap = config.maxInputTokensExplicit === true ? positiveSafeInt(config.maxInputTokens) : 0

  const rawExplicitEffort = options?.reasoningEffort !== undefined
    ? options.reasoningEffort
    : config.reasoningEffort
  const explicitEffort = typeof rawExplicitEffort === 'string' ? rawExplicitEffort.trim().toLowerCase() : ''
  const defaultEffort = typeof capacity.defaultReasoningEffort === 'string'
    ? capacity.defaultReasoningEffort.trim().toLowerCase()
    : ''
  const effectiveEffort = explicitEffort !== '' ? explicitEffort : defaultEffort
  const explicitlyDisabled = explicitEffort === 'off' || explicitEffort === 'none'
  const defaultDisabled = explicitEffort === '' && (defaultEffort === 'off' || defaultEffort === 'none')
  const explicitActive = explicitEffort !== '' && !explicitlyDisabled
  const defaultActive = explicitEffort === '' && defaultEffort !== '' && !defaultDisabled
  const alwaysThinking = explicitEffort === '' && defaultEffort === '' && capacity.supportsReasoning === true && capacity.supportsOff !== true
  const reasoningActive = explicitActive || defaultActive || alwaysThinking

  // 先算「未显式锁定时」的动态目标值（用于动态路径与旧版 2048 迁移提示对照，绝不覆盖显式值）。
  const dynamicBase = config.maxOutputTokensExplicit === true ? 4096 : base
  let dynamicTarget = dynamicBase
  let dynamicSource = 'default'
  if (reasoningActive) {
    dynamicSource = 'dynamic_reasoning'
    if (effectiveEffort === 'minimal' || effectiveEffort === 'low') {
      dynamicTarget = Math.max(dynamicBase, 8192)
    } else if (effectiveEffort === 'medium') {
      dynamicTarget = Math.max(dynamicBase, 12288)
    } else {
      dynamicTarget = Math.max(dynamicBase, 16384)
    }
  } else if (options?.channel === 'audit') {
    dynamicSource = 'dynamic_audit'
    dynamicTarget = Math.max(dynamicBase, 8192)
  }

  // 256 仅作隐式默认下限；模型硬顶、窗口钳制与显式 maxInputTokens 上限必须具有更高优先级，绝不被反超。
  dynamicTarget = Math.max(256, dynamicTarget)
  let dynamicClampedBy = 'none'
  if (modelCap > 0 && modelCap < dynamicTarget) {
    dynamicTarget = modelCap
    dynamicClampedBy = 'model_cap'
  }
  if (windowTokens > 0) {
    const floor = Math.min(dynamicBase, modelCap > 0 ? modelCap : dynamicBase)
    const windowQuarter = Math.floor(windowTokens * 0.25)
    const windowCap = Math.max(floor, windowQuarter)
    if (windowCap < dynamicTarget) {
      dynamicTarget = windowCap
      dynamicClampedBy = 'context_window'
    }
  }
  if (explicitInputCap > 0 && explicitInputCap < dynamicTarget) {
    dynamicTarget = explicitInputCap
    dynamicClampedBy = 'max_input_tokens'
  }
  dynamicTarget = Math.max(1, dynamicTarget)

  if (config.maxOutputTokensExplicit === true) {
    let fixed = base
    let clampedBy = 'none'
    if (modelCap > 0 && modelCap < fixed) {
      fixed = modelCap
      clampedBy = 'model_cap'
    }
    if (explicitInputCap > 0 && explicitInputCap < fixed) {
      fixed = explicitInputCap
      clampedBy = 'max_input_tokens'
    }
    const maxTokens = Math.max(1, fixed)
    const isLegacy2048 = base === LEGACY_PERSISTED_MAX_OUTPUT_TOKENS
    const source = isLegacy2048 ? 'legacy_persisted_2048' : 'explicit_config'
    return Object.freeze({
      maxTokens,
      source,
      configuredValue: base,
      reasoningActive,
      dynamicCandidate: dynamicTarget,
      clampedBy,
      legacyMigrationHint: isLegacy2048 && (reasoningActive || dynamicTarget > maxTokens),
    })
  }

  return Object.freeze({
    maxTokens: dynamicTarget,
    source: dynamicSource,
    reasoningActive,
    dynamicCandidate: dynamicTarget,
    clampedBy: dynamicClampedBy,
    legacyMigrationHint: false,
  })
}

/**
 * 计算本次顾问请求的实际 `maxTokens` 上限（兼容只取数值的调用方）。
 * @param {Parameters<typeof resolveEffectiveMaxOutputTokensWithMeta>[0]} [options]
 * @returns {number} 实际下发给路由的 `maxTokens`。
 */
export function resolveEffectiveMaxOutputTokens(options = {}) {
  return resolveEffectiveMaxOutputTokensWithMeta(options).maxTokens
}

/**
 * 解析当前通道生效的上下文策略。
 * 用户显式设置时尊重用户选择；否则按通道给出建议默认：
 * - `proactive` → `economy`
 * - `audit` → `complete`
 * - `tool` / `finalReview` → `smart`
 * @param {'tool'|'finalReview'|'proactive'|'audit'|string} channel 通道。
 * @param {{contextStrategy?: string, contextStrategyExplicit?: boolean}} [config] 配置。
 * @returns {'economy'|'smart'|'complete'} 生效策略。
 */
export function resolveEffectiveContextStrategy(channel, config = {}) {
  if (config?.contextStrategyExplicit === true && CONTEXT_STRATEGIES.includes(config.contextStrategy)) {
    return config.contextStrategy
  }
  if (channel === 'proactive') return 'economy'
  if (channel === 'audit') return 'complete'
  if (CONTEXT_STRATEGIES.includes(config?.contextStrategy)) return config.contextStrategy
  return 'smart'
}

/**
 * 计算单次请求可用于对话证据的预算。
 *
 * 公式：
 *   可用证据 Token = 模型上下文窗口 − 系统提示与协议开销 − 图片开销 − 输出预留 − 安全余量
 *   同时满足：对话内容 UTF-8 字节数 ≤ maxConversationBytes
 *
 * 若固定协议开销已占满已知模型窗口，返回 `insufficientCapacity: true`。
 * @param {{
 *   capacity?: {contextWindow?: number, windowSource?: string, estimated?: boolean},
 *   systemText?: string,
 *   protocolOverheadBytes?: number,
 *   imageCount?: number,
 *   maxOutputTokens?: number,
 *   maxConversationBytes?: number,
 *   maxConversationBytesExplicit?: boolean,
 *   channel?: string,
 *   safetyMarginRatio?: number,
 * }} [options] 计算参数。
 * @returns {{
 *   insufficientCapacity: boolean,
 *   availableEvidenceTokens: number,
 *   effectiveConversationBytes: number,
 *   maxConversationBytes: number,
 *   tokenDerivedBytes: number,
 *   windowTokens: number,
 *   fixedTokens: number,
 *   safetyMargin: number,
 *   windowSource: string,
 *   estimated: boolean,
 *   bottleneck: 'none'|'fixed_overhead'|'model_window'|'conversation_bytes',
 * }}
 */
export function computeEvidenceBudget(options = {}) {
  const maxOutputTokens = positiveSafeInt(options?.maxOutputTokens) || 4096
  const systemBytes = typeof options?.systemText === 'string'
    ? Buffer.byteLength(options.systemText, 'utf8')
    : 0
  const protocolOverheadBytes = typeof options?.protocolOverheadBytes === 'number' && Number.isFinite(options.protocolOverheadBytes) && options.protocolOverheadBytes > 0
    ? Math.ceil(options.protocolOverheadBytes)
    : 0
  const imageCount = typeof options?.imageCount === 'number' && Number.isSafeInteger(options.imageCount) && options.imageCount > 0
    ? options.imageCount
    : 0
  const capacity = options?.capacity ?? {}
  const declaredWindowTokens = positiveSafeInt(capacity.contextWindow)
  const estimated = declaredWindowTokens <= 0
  const windowTokens = estimated ? CONSERVATIVE_UNKNOWN_WINDOW_TOKENS : declaredWindowTokens
  const windowSource = typeof capacity.windowSource === 'string' && capacity.windowSource !== ''
    ? capacity.windowSource
    : (declaredWindowTokens > 0 ? 'config' : 'unknown')

  const systemAndProtocolTokens = estimateTokensForBytes(systemBytes + protocolOverheadBytes)
  const imageTokens = imageCount * ESTIMATED_TOKENS_PER_IMAGE
  const outputReserve = maxOutputTokens

  const ratio = typeof options?.safetyMarginRatio === 'number' && Number.isFinite(options.safetyMarginRatio)
    && options.safetyMarginRatio >= 0 && options.safetyMarginRatio < 0.5
    ? options.safetyMarginRatio
    : DEFAULT_SAFETY_MARGIN_RATIO
  const rawMargin = Math.round(windowTokens * ratio)
  const safetyMargin = windowTokens >= MIN_SAFETY_MARGIN_TOKENS * 4
    ? Math.max(MIN_SAFETY_MARGIN_TOKENS, Math.min(MAX_SAFETY_MARGIN_TOKENS, rawMargin))
    : Math.min(Math.floor(windowTokens * 0.2), rawMargin)

  const fixedTokens = systemAndProtocolTokens + imageTokens + outputReserve + safetyMargin
  const availableEvidenceTokens = windowTokens - fixedTokens
  const tokenDerivedBytes = Math.max(0, availableEvidenceTokens) * BYTES_PER_TOKEN_CONSERVATIVE
  const adaptive = (options?.channel === 'tool' || options?.channel === 'audit' || options?.channel === 'finalReview')
    && (options.maxConversationBytes === undefined
      || (options.maxConversationBytesExplicit === false && options.maxConversationBytes === 120_000))
    && !estimated && capacity.estimated !== true
    && ['route', 'catalog', 'config'].includes(windowSource)
  const maxConversationBytes = adaptive
    ? ADAPTIVE_MAX_CONVERSATION_BYTES
    : positiveSafeInt(options?.maxConversationBytes) || 120_000
  if (availableEvidenceTokens <= 0) {
    return Object.freeze({
      insufficientCapacity: true,
      availableEvidenceTokens: 0,
      effectiveConversationBytes: 0,
      maxConversationBytes,
      tokenDerivedBytes: 0,
      windowTokens,
      fixedTokens,
      safetyMargin,
      windowSource,
      estimated,
      bottleneck: 'fixed_overhead',
    })
  }

  const effectiveConversationBytes = Math.min(maxConversationBytes, tokenDerivedBytes)
  return Object.freeze({
    insufficientCapacity: false,
    availableEvidenceTokens,
    effectiveConversationBytes,
    maxConversationBytes,
    tokenDerivedBytes,
    windowTokens,
    fixedTokens,
    safetyMargin,
    windowSource,
    estimated,
    bottleneck: tokenDerivedBytes < maxConversationBytes ? 'model_window' : 'conversation_bytes',
  })
}
