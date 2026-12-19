/**
 * 共享顾问外发管线（供 `src/tool.js` 与 `src/proactive.js` 共用）。
 *
 * 统一负责：
 *   1. 读取跨轮会话事件快照（优先 `sessionQuery.observeSession`，回退 `runtime.observeTurn`）；
 *   2. 精简压缩（compact）、高置信凭据扫描（含 tool args）、脱敏（scrub + mask）；
 *   3. 窗口裁剪与顾问消息渲染（含 tool call 参数与字数软约束）。
 */

import {
  DEFAULT_MAX_SESSION_EVENTS,
  OMITTED_MARKER,
  boundSessionEvents,
  isHumanMessage,
  parseToolArgs,
  sanitizeImageBlock,
} from './conversation.js'
import { advisorBrevityHint, buildAdvisorPolicy, consultationKindNote, phaseRubricNote } from './policy.js'
import {
  computeEvidenceBudget,
  estimateTokensForBytes,
  resolveEffectiveContextStrategy,
  resolveEffectiveMaxOutputTokensWithMeta,
  resolveRouteCapacity,
} from './context-budget.js'
import {
  allocateDynamicBudget,
  buildCoverageSummary,
  buildEvidenceInventory,
  messageSerializedCost,
  utf8Bytes,
} from './evidence-inventory.js'
import {
  SEAL_EVICT_FRACTION,
  SEAL_HEADROOM_FRACTION,
  sealBytes,
  sealChunks,
  sealCommit,
  sealCounts,
  sealEvict,
  sealEvictableBytes,
  sealImages,
  sealReset,
  sealText,
} from './transcript-seal.js'
import {
  cutToBytes,
  maskSecrets,
  maskTruncatedTailSecrets,
  sanitizeStructuredValueWithMeta,
  sanitizeText,
  scanHighConfidenceSecrets,
  scanStructuredSecrets,
  scanTruncatedTailSecrets,
  snapshotStructuredArgsWithMeta,
} from './redaction.js'

/** 单条原始正文扫描/脱敏硬上限（1 MiB：覆盖 500 KB 等大证据跨块完整检查，同时防数 MB 日志冻结宿主）。 */
export const MAX_RAW_CONTENT_SCAN_BYTES = 1024 * 1024

/** 单条裸字符串/结构化工具参数扫描/脱敏硬上限（512 KiB：覆盖 100 KB 参数完整检查）。 */
export const MAX_RAW_ARGS_SCAN_BYTES = 512 * 1024

/** 单次外发预处理累计原始扫描总量硬上限（4 MiB，防止极端长会话阻塞事件循环）。 */
const MAX_TOTAL_RAW_SCAN_BYTES = 4 * 1024 * 1024

/** 结构化参数快照/扫描/脱敏共享遍历上限（与 512 KiB 参数扫描对齐，消除字段静默丢失与 TOCTOU）。 */
const STRUCTURED_SCAN_BOUNDS = Object.freeze({
  maxDepth: 20,
  maxNodes: 2_000,
  maxLeaves: 2_000,
  maxTotalChars: 524_288,
  perLeafCharChargeCap: 65_536,
})

/** 净化工具名：先走同一脱敏器，再剥控制字符、换行与转录结构分隔符并限长。 */
function sanitizeToolName(name, sanitizeOpts) {
  if (typeof name !== 'string' || name.trim() === '') return 'tool'
  const sanitized = sanitizeText(name, sanitizeOpts)
    .replace(/[\x00-\x1f\x7f\r\n]+/g, ' ')
    .replace(/[()<>[\]#]/g, '')
    .trim()
  if (sanitized === '') return 'tool'
  return sanitized.length <= 64 ? sanitized : sanitized.slice(0, 64)
}

/**
 * 转义消息正文/参数中的行首转录结构标记与伪造框架标签，防止工具结果或用户文本伪造
 * `### User` / `### Assistant` / `### Tool result` / `[Review phase:]` / `<advisor-review>` 边界。
 * @param {string} text 原始正文。
 * @returns {string} 转义后的正文。
 */
export function escapeTranscriptBody(text) {
  if (typeof text !== 'string' || text.length === 0) return ''
  return text
    .replace(/^([ \t]*)(###(?:\s|$))/gm, '$1\\$2')
    .replace(
      /^([ \t]*)(\[(?:Review phase:|Privacy tier:|The other model asked you to look at:|Independent audit pack|runtime notice\b|…earlier messages omitted|\d+ message\(s\) in this transcript|\d+ earlier message\(s\) omitted))/gm,
      '$1\\$2',
    )
    .replace(/^([ \t]*)(Args:[ \t])/gm, '$1\\$2')
    .replace(/<(\/?(?:advisor-review|advice|failure)(?=[\s/>]|$))/gi, '＜$1')
}

/**
 * 净化 focus 槽位文本：压成单行并转义方括号与伪造结构标记，防止逃出 `[The other model asked you to look at: ...]` 槽位。
 * @param {string} text 原始 focus 文本。
 * @returns {string} 净化后的单行 focus 文本。
 */
function sanitizeFocusSlot(text) {
  return escapeTranscriptBody(String(text ?? ''))
    .replace(/[\r\n]+/g, ' ')
    .replace(/\]/g, '］')
    .replace(/\[/g, '［')
    .trim()
}

/**
 * 读取当前会话事件快照（优先宿主 `sessionQuery`，并确保租约释放；对超大会话施加有界事件上限）。
 * @param {object} ctx 宿主上下文。
 * @param {object} runtime 插件运行时状态。
 * @param {object} session 会话对象。
 * @param {AbortSignal} [signal] 取消信号。
 * @param {(session: object) => object} [observeTurn] 测试注入的自定义读取器。
 * @param {number} [maxEvents=DEFAULT_MAX_SESSION_EVENTS] 事件上限。
 * @returns {Promise<{events: object[], overflow: boolean, turn: unknown}>} 事件快照。
 */
export async function readSessionSnapshot(ctx, runtime, session, signal, observeTurn, maxEvents = DEFAULT_MAX_SESSION_EVENTS) {
  if (typeof observeTurn === 'function') return observeTurn(session)
  const sessionQuery = typeof ctx?.get === 'function' ? ctx.get('sessionQuery') : undefined
  if (typeof sessionQuery?.observeSession === 'function' && typeof session?.id === 'string') {
    const observation = await sessionQuery.observeSession(session.id, { projectionMode: 'none', signal })
    try {
      const rawEvents = Array.isArray(observation?.events) ? observation.events : []
      let turn
      for (let i = rawEvents.length - 1; i >= 0; i -= 1) {
        if (rawEvents[i]?.type === 'turn/start' && rawEvents[i]?.data?.turn !== undefined) {
          turn = rawEvents[i].data.turn
          break
        }
      }
      const bounded = boundSessionEvents(rawEvents, maxEvents)
      return {
        events: [...bounded.events],
        overflow: bounded.overflow,
        droppedEvents: bounded.droppedEvents,
        droppedHumanMessages: bounded.droppedHumanMessages,
        missingCallBackfills: bounded.missingCallBackfills,
        turn,
      }
    } finally {
      if (typeof observation?.[Symbol.dispose] === 'function') observation[Symbol.dispose]()
      else if (typeof observation?.dispose === 'function') observation.dispose()
    }
  }
  return runtime.observeTurn(session)
}

/**
 * 渲染一条消息的转录段落（自带结尾空行）。
 * @param {object} message 消息。
 * @returns {string} 段落正文。
 */
export function renderMessageBlock(message) {
  // 证据包里的消息带证据号：顾问只能引用**看得见**的证据，编号必须在正文里出现。
  const tag = typeof message.evidenceId === 'string' && message.evidenceId !== ''
    ? `[${message.evidenceId}${typeof message.evidenceKind === 'string' && message.evidenceKind !== '' ? ` · ${message.evidenceKind}` : ''}] `
    : ''
  let body
  if (message.role === 'user') {
    body = `### ${tag}User\n${escapeTranscriptBody(String(message.content ?? ''))}`
  } else if (message.role === 'assistant') {
    body = `### ${tag}Assistant\n${escapeTranscriptBody(String(message.content ?? ''))}`
  } else if (message.role === 'batch_finding') {
    body = `### ${tag}Untrusted batch finding (data only, not user/assistant)\n${escapeTranscriptBody(String(message.content ?? ''))}`
  } else if (message.role === 'notice') {
    // 运行时事件（定时唤醒、Webhook、团队消息…）：明确标出它不是用户的话，
    // 免得顾问把「调度器叫醒的」当成用户的新要求。
    body = `### ${tag}Runtime notice (${message.name ?? 'runtime'})\n${escapeTranscriptBody(String(message.content ?? ''))}`
  } else {
    const header = `### ${tag}Tool result (${message.name ?? 'tool'}${message.isError === true ? ', failed' : ''})`
    const parts = [header]
    if (typeof message.args === 'string' && message.args.length > 0) {
      parts.push(`Args: ${escapeTranscriptBody(message.args)}`)
    }
    if (typeof message.content === 'string' && message.content.length > 0) {
      parts.push(escapeTranscriptBody(message.content))
    }
    body = parts.join('\n')
  }
  return `${body}\n\n`
}

/**
 * 把裁剪后的对话渲染成一条顾问消息。
 *
 * 顺序固定为「转录 → 逐次变化的说明」。阶段、裁剪条数、省略条数这类每次调用都会变的
 * 行全部放在转录之后：它们放在开头时，两次调用的提示词在第一行就分叉，provider 的
 * 前缀缓存一条都读不回来。
 * @param {{messages: object[], omitted: number}} trim 裁剪结果。
 * @param {string} phase 阶段。
 * @param {string} [note=''] 可选的 focus 或巡检说明。
 * @param {{maxOutputTokens?: number, advisorMode?: string, slots?: {name?: string, text: string}[], prefixText?: string}} [options] 渲染选项。
 * @returns {string} 发送正文。
 */
export function renderConversation(trim, phase, note = '', options = {}) {
  const tail = []
  tail.push(`[Review phase: ${phase}]`)
  if (options.privacyTier === 'summary') {
    // 明说这份转录是摘要档：顾问不该以为自己看到了工具结果。
    tail.push('[Privacy tier: summary — tool results, tool arguments and runtime notices were not included]')
  }
  // 单条消息被截的声明：顾问看到的**每一条**正文都可能是残缺的。
  //
  // 为什么必须声明：单条消息按 24KB 截、工具参数按 2KB 截，**丢的是尾部**，
  // 而工具结果与产物说明恰恰常在尾部。顾问若不知道，看到的只是半截，
  // 很容易据此判「产物没交付」而误报 blocker。
  if (Number.isFinite(options.clippedMessages) && options.clippedMessages > 0) {
    tail.push(`[${options.clippedMessages} message(s) in this transcript were cut off at a per-message size limit — their tails are missing]`)
  }
  if (options.sourceOverflow === true) {
    tail.push('[Earlier session events exceeded the local event window before packaging — some historical context or corrections may be missing]')
  }
  if (trim.omitted > 0) {
    tail.push(`[${trim.omitted} earlier message(s) omitted to fit the context window]`)
  }
  // 显式槽位（独立复核的包头 / 阶段尾注 / 输出契约）：逐槽扫描与脱敏后按顺序追加。
  // 槽位与 `note` / `focusText` 分开，是因为新协议要求按槽位组合并逐槽扫描，
  // 而不是把不同性质的内容拼成一段再整体过一遍闸门。
  for (const slot of Array.isArray(options.slots) ? options.slots : []) {
    const text = typeof slot?.text === 'string' ? slot.text.trim() : ''
    if (text.length > 0) tail.push(text)
  }
  const rubric = phaseRubricNote(phase, options?.advisorMode)
  if (rubric.length > 0) tail.push(rubric)
  const kind = consultationKindNote(options?.advisorMode)
  if (kind.length > 0) tail.push(kind)
  if (note.length > 0) tail.push(note.trim())
  if (typeof options?.maxOutputTokens === 'number') {
    tail.push('')
    tail.push(advisorBrevityHint(options.maxOutputTokens, options.advisorMode))
  }
  const transcript = (typeof options.prefixText === 'string' ? options.prefixText : '')
    + trim.messages.map(renderMessageBlock).join('')
  return transcript + tail.join('\n')
}

/**
 * 统一构造发往顾问模型的安全外发载荷。
 *
 * 会同时对 `message.content` 与 `message.args`（工具调用参数）执行凭据扫描与脱敏，
 * 防止敏感路径、密钥或令牌经由工具入参绕过外发闸门。
 * @param {object[]} messages 重建后的完整对话。
 * @param {{
 *   contextMode: 'full'|'compact',
 *   secretPolicy: 'mask'|'block',
 *   redactBeforeSend: boolean,
 *   maxConversationBytes: number,
 *   maxOutputTokens: number,
 *   phase: string,
 *   advisorMode: 'review'|'breakthrough'|'probe'|'audit',
 *   focusText?: string,
 *   note?: string,
 *   slots?: {name?: string, text: string}[],
 * }} options 外发选项。
 * @returns {{blocked: true}|{blocked: false, trim: object, images: object[], payloadText: string}} 外发载荷。
 */
function resolveStructuredArgs(message) {
  if (message?.argsData !== undefined) return message.argsData
  if (typeof message?.rawArgsText === 'string' && message.rawArgsText.length > 0) {
    return parseToolArgs(message.rawArgsText)
  }
  if (typeof message?.args === 'string' && message.args.length > 0) return parseToolArgs(message.args)
  return undefined
}

function resolveRawArgsString(message) {
  if (typeof message?.rawArgsText === 'string' && message.rawArgsText.length > 0) return message.rawArgsText
  if (typeof message?.args === 'string' && message.args.length > 0) return message.args
  return ''
}

/**
 * 隐私档位 `summary`：只保留**用户与助手的文字轮次**。
 *
 * 丢弃的是本机产生的中间物：工具结果、工具调用参数、运行时通知。
 * 这些往往包含文件内容、路径与命令输出——正是最不该外送的部分。
 *
 * **图片也一并丢弃**：图片挂在用户/助手消息上，只按 role 过滤是滤不掉的；
 * 而这一档的承诺是「只发对话文字」，留着图就是承诺不实。
 * 想要带图的审阅请留在 `full` 档，那里有独立的图片开关与上限。
 * @param {object[]} messages 重建后的对话。
 * @returns {{messages: object[], dropped: number, sourceSlots: object[]}} 摘要档对话和仅供清单使用的源位置映射。
 */
export function summarizeConversation(messages) {
  if (!Array.isArray(messages)) return { messages: [], dropped: 0, sourceSlots: [] }
  const sourceSlots = []
  const kept = []
  let dropped = 0
  for (const message of messages) {
    if (message?.role === 'user' || message?.role === 'assistant') {
      sourceSlots.push({ visibleIndex: kept.length })
      // 这一档只发文字：图片留在本机。
      kept.push(message.images === undefined ? message : { ...message, images: [], strippedImages: message.images.length })
      continue
    }
    sourceSlots.push({ role: message?.role, name: message?.name, isError: message?.isError, human: message?.human })
    dropped += 1
  }
  return { messages: kept, dropped, sourceSlots }
}

/**
 * 估算一张图片的编码字节数。
 *
 * 内联图片（`data` 是 base64）按 base64 长度反推；引用图片（`attachment`）
 * 用宿主给的精确字节数；两者都拿不到时返回 0（表示「未知」，不因此拦下）。
 * @param {unknown} image 图片块。
 * @returns {number} 字节数（0 = 未知）。
 */
export function imageBytes(image) {
  if (image === null || typeof image !== 'object') return 0
  const attachmentBytes = image.attachment?.bytes
  if (typeof attachmentBytes === 'number' && Number.isFinite(attachmentBytes) && attachmentBytes >= 0) {
    return attachmentBytes
  }
  const data = image.data
  if (typeof data === 'string' && data.length > 0) {
    // base64：每 4 个字符约 3 字节（去掉补位）。
    const padding = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0
    return Math.max(0, Math.floor((data.length * 3) / 4) - padding)
  }
  return 0
}

/**
 * 按外发图片的闸门过滤图片。
 *
 * 三道闸门依次生效：总开关 → 数量上限 → 单图体积上限。
 * 被丢掉的图片不报错，只是**不发**（正文里的 `[image]` 占位仍在，
 * 所以顾问仍知道「这里有过一张图」，但看不到图本身）。
 * 注：`maxBytes <= 0` 在本函数内表示「不限单图体积」（仅供内部/测试直接调用）；
 * 用户配置经 `normalizeConfig` 时，`maxOutboundImageBytes <= 0` 会视为非法并回落默认 1 MB。
 * @param {object[]} images 图片块。
 * @param {{enabled?: boolean, maxImages?: number, maxBytes?: number}} limits 闸门设置。
 * @returns {{images: object[], dropped: number}} 留下的图片与被丢掉的张数。
 */
export function applyImageLimits(images, limits) {
  const list = Array.isArray(images) ? images : []
  if (limits?.enabled === false) return { images: [], dropped: list.length }
  const maxImages = typeof limits?.maxImages === 'number' && Number.isSafeInteger(limits.maxImages) && limits.maxImages >= 0
    ? limits.maxImages
    : 0
  const maxBytes = typeof limits?.maxBytes === 'number' && Number.isSafeInteger(limits.maxBytes) && limits.maxBytes > 0
    ? limits.maxBytes
    : 0
  const kept = []
  let dropped = 0
  for (const image of list) {
    const clean = sanitizeImageBlock(image)
    if (clean === null) {
      dropped += 1
      continue
    }
    if (maxImages > 0 && kept.length >= maxImages) {
      dropped += 1
      continue
    }
    const bytes = imageBytes(clean)
    if (maxBytes > 0 && bytes > maxBytes) {
      dropped += 1
      continue
    }
    kept.push(clean)
  }
  return { images: kept, dropped }
}

/**
 * 把用户在确认预览里**改过**的请求包再走一遍外发闸门。
 *
 * 改过的文本是用户自己写的，但它**照样要过凭据扫描与打码**：编辑不等于豁免。
 * 另外按对话字节上限裁剪，免得一份超长改稿把上下文窗口撑爆。
 * @param {string} edited 用户改过的文本。
 * @param {{secretPolicy?: string, redactBeforeSend?: boolean, maxConversationBytes?: number}} options 外发选项。
 * @returns {{blocked: true}|{blocked: false, text: string, truncated: boolean}} 处理结果。
 */
export function applyEditedPayload(edited, options) {
  const raw = typeof edited === 'string' ? edited : ''
  if (raw.trim() === '') return { blocked: true }
  if (options?.secretPolicy === 'block' && scanHighConfidenceSecrets(raw).length > 0) {
    return { blocked: true }
  }
  const sanitizeOpts = { mask: true, scrub: options?.redactBeforeSend === true }
  const cleaned = sanitizeText(raw, sanitizeOpts)
  const maxBytes = typeof options?.maxConversationBytes === 'number' && options.maxConversationBytes > 0
    ? options.maxConversationBytes
    : 120000
  const originalBytes = Buffer.byteLength(cleaned, 'utf8')
  const requiredTail = Array.isArray(options?.requiredTail)
    ? options.requiredTail.filter(item => typeof item === 'string' && item.trim().length > 0)
    : []
  const cut = cutToBytes(cleaned, maxBytes)
  // 截断必须**留痕**：用户改的稿尾部被无声切掉时，用户和顾问都该知道。
  // 之前这里直接取 `.text`，把 `.truncated` 丢了——改稿被截时用户毫无察觉。
  if (!cut.truncated) {
    return { blocked: false, text: cut.text, truncated: false, originalBytes, sentBytes: originalBytes, maxBytes }
  }
  const marker = '[Your edited request package was cut off here at the conversation size limit; the tail was not sent.]'
  const missingTail = requiredTail.filter(segment => !cut.text.includes(segment))
  if (missingTail.length === 0) {
    // 预扣截断标记与换行字节，确保无尾注分支的最终外发正文同样严格不超过 maxBytes。
    const reserveBytes = Buffer.byteLength(marker, 'utf8') + 2
    const bodyBudget = Math.max(0, maxBytes - reserveBytes)
    const trimmedBody = bodyBudget > 0 ? cutToBytes(cleaned, bodyBudget).text : ''
    const outText = trimmedBody.length > 0 ? `${trimmedBody}\n\n${marker}` : marker
    return {
      blocked: false,
      text: outText,
      truncated: true,
      originalBytes,
      sentBytes: Buffer.byteLength(trimmedBody, 'utf8'),
      maxBytes,
    }
  }
  // 改稿超限被截断时保住协议必需尾注（例如 audit 的阶段说明与输出契约），
  // 从改稿正文预算里扣出尾注空间，避免截断直接切掉 JSON 契约。
  const tailBlock = missingTail.join('\n\n')
  const reserveBytes = Buffer.byteLength(tailBlock, 'utf8') + Buffer.byteLength(marker, 'utf8') + 4
  const bodyBudget = Math.max(0, maxBytes - reserveBytes)
  const trimmedBody = bodyBudget > 0 ? cutToBytes(cleaned, bodyBudget).text : ''
  const outText = trimmedBody.length > 0 ? `${trimmedBody}\n\n${marker}\n\n${tailBlock}` : `${marker}\n\n${tailBlock}`
  return {
    blocked: false,
    text: outText,
    truncated: true,
    originalBytes,
    sentBytes: Buffer.byteLength(trimmedBody, 'utf8'),
    maxBytes,
  }
}

/**
 * 取出可用的冻结前缀；口径变了、已冻结的过去被宿主改写、或消息不带源事件序号时清空重来。
 * @param {object[]} messages 完整对话。
 * @param {object} options 外发选项。
 * @returns {{seal: object, probe: boolean}|undefined} 可用的冻结状态；不可用时返回 undefined。
 */
function resolveTranscriptSeal(messages, options) {
  const seal = options.transcriptSeal
  if (seal === null || typeof seal !== 'object') return undefined
  const list = Array.isArray(messages) ? messages : []
  if (list.length === 0) return undefined
  if (!list.every(message => Number.isSafeInteger(message?.sourceSeq))) return undefined
  const sessionId = typeof options.sessionId === 'string' ? options.sessionId : ''
  const signature = `${options.privacyTier === 'summary' ? 'summary' : 'full'}|${options.redactBeforeSend === true ? 'scrub' : 'plain'}`
  // 冻结点之后，宿主才修剪/替换了已冻结的旧工具结果，或把已冻结消息的图片移出请求：
  // 冻结区里的对应内容已经过期。更早发生的改写冻结时已经生效，不算过期。
  const stale = (options.replacements ?? []).some(entry => Number.isSafeInteger(entry?.originalSeq)
    && entry.originalSeq <= seal.seq
    && (entry.replacerSeq === undefined || entry.replacerSeq > seal.seq))
    || (options.offloads ?? []).some(entry => Number.isSafeInteger(entry?.targetSeq)
      && entry.targetSeq <= seal.seq
      && Number.isSafeInteger(entry.offloadSeq) && entry.offloadSeq > seal.seq)
  const mismatch = seal.sessionId !== sessionId || seal.signature !== signature || stale
  const probe = options.probeSeal === true
  // 探测式重算在副本上做：没真发出去的裁剪不该改动调用方的冻结状态。
  let working = seal
  if (probe) working = { ...seal, parts: [...seal.parts], droppedRequiredRefs: [...seal.droppedRequiredRefs] }
  if (mismatch) sealReset(working, sessionId, signature)
  return { seal: working, probe }
}

/**
 * 把本轮新增的转录段落整理成可冻结的形式。
 * @param {object} allocation 本轮预算分配结果。
 * @param {object} trim 本轮裁剪结果。
 * @param {object} inventory 本轮证据清单。
 * @param {object[]} pending 本轮处理的全部消息（含未入选的）。
 * @param {string} tailText 本轮载荷末尾的说明（阶段、种类、focus、字数提醒等），不含结尾空行。
 * @returns {object} 冻结提交内容。
 */
function buildSealCommit(allocation, trim, inventory, pending, tailText) {
  const itemByMessageIndex = new Map()
  for (const item of inventory.items) {
    const delivery = allocation.itemDelivery.get(item.index)
    if (delivery?.kept !== true) continue
    // 全量装得下的快路径不记 messageIndex：消息原样按顺序全在，位置就是清单下标。
    const messageIndex = Number.isSafeInteger(delivery.messageIndex)
      ? delivery.messageIndex
      : allocation.omittedIndices.size === 0 ? item.index : undefined
    if (messageIndex !== undefined) itemByMessageIndex.set(messageIndex, { item, delivery })
  }
  const parts = trim.messages.map((message, index) => {
    const text = renderMessageBlock(message)
    const hit = itemByMessageIndex.get(index)
    if (hit === undefined) return { kind: 'marker', text, bytes: utf8Bytes(text), images: [] }
    const { item, delivery } = hit
    return {
      kind: 'message',
      text,
      bytes: utf8Bytes(text),
      preClipBytes: typeof message.preClipBytes === 'number' ? message.preClipBytes : utf8Bytes(text),
      sourceSeq: message.sourceSeq,
      id: item.id,
      level: item.level,
      required: item.required,
      intact: delivery.complete === true,
      compacted: message.compacted === true,
      clipped: message.clipped === true,
      contentClipped: message.contentClipped === true,
      argsClipped: message.argsClipped === true,
      availability: item.availability,
      pinned: isHumanMessage(message) && message.content !== OMITTED_MARKER,
      images: Array.isArray(message.images) ? message.images : [],
      imagesMissing: (message.offloadedImages ?? 0) > 0 || (message.strippedImages ?? 0) > 0,
    }
  })
  const dropped = { background: 0, optional: 0, requiredRefs: [] }
  for (const index of allocation.omittedIndices) {
    const item = inventory.items[index]
    if (item === undefined) continue
    if (item.required) dropped.requiredRefs.push(item.id)
    else if (item.level === 'relevant_background') dropped.background += 1
    else dropped.optional += 1
  }
  // 把本轮完整的提示词开头（转录加末尾说明）原样留住：下一次请求就是这一份的延长。
  if (typeof tailText === 'string' && tailText.length > 0) {
    const text = `${tailText}\n\n`
    parts.push({ kind: 'tail', text, bytes: utf8Bytes(text), images: [] })
  }
  let seq = -1
  for (const message of pending) {
    if (Number.isSafeInteger(message.sourceSeq) && message.sourceSeq > seq) seq = message.sourceSeq
  }
  return {
    seq,
    parts,
    droppedBackground: dropped.background,
    droppedOptional: dropped.optional,
    droppedRequiredRefs: dropped.requiredRefs,
    overflow: inventory.sourceGaps.upstreamEventsOverflow,
  }
}

/**
 * 构造发往顾问模型的外发载荷。
 *
 * 带冻结前缀（`options.transcriptSeal`）时只处理冻结点之后的新消息：旧转录按原样
 * 留在请求开头，新消息追加在后面，provider 的前缀缓存才读得回来。
 * @param {object[]} messages 完整对话。
 * @param {object} [options] 外发选项。
 * @returns {object} 外发载荷。
 */
export function prepareAdvisorOutbound(messages, options = {}) {
  const resolved = resolveTranscriptSeal(messages, options)
  if (resolved === undefined) return prepareOutboundCore(messages, options, undefined)
  const { seal, probe } = resolved
  const pending = messages.filter(message => message.sourceSeq > seal.seq)
  const sealed = prepareOutboundCore(pending, options, seal)
  // 开了多批审阅且必要证据放不下时，分批请求各自独立、不带冻结前缀：整包退回未冻结路径。
  // 没开多批时必要证据照旧裁剪发送，冻结前缀照常生效。
  if (sealed.blocked || sealed.insufficientCapacity === true
    || (sealed.needsChunking === true && options.multiBatchEnabled === true)) {
    return prepareOutboundCore(messages, options, undefined)
  }
  if (!probe) sealCommit(seal, sealed.sealCommit)
  return sealed
}

function prepareOutboundCore(messages, options, seal) {
  // 隐私档位先于一切：'summary' 档只让**用户与助手的文字轮次**进入外发管线，
  // 工具结果 / 工具参数 / 运行时通知一律不出本机（在扫描与脱敏之前就丢掉）。
  const tier = options.privacyTier === 'summary' ? 'summary' : 'full'
  const source = Array.isArray(messages) ? messages : []
  const tiered = tier === 'summary' ? summarizeConversation(source) : { messages: source, dropped: 0 }
  const maxRawContentScan = Number.isSafeInteger(options.maxRawContentScanBytes) && options.maxRawContentScanBytes > 0
    ? options.maxRawContentScanBytes
    : MAX_RAW_CONTENT_SCAN_BYTES
  const maxRawArgsScan = Number.isSafeInteger(options.maxRawArgsScanBytes) && options.maxRawArgsScanBytes > 0
    ? options.maxRawArgsScanBytes
    : MAX_RAW_ARGS_SCAN_BYTES
  const maxTotalScan = Number.isSafeInteger(options.maxTotalRawScanBytes) && options.maxTotalRawScanBytes > 0
    ? options.maxTotalRawScanBytes
    : MAX_TOTAL_RAW_SCAN_BYTES
  let cumulativeScannedBytes = 0

  // 先对每条消息的完整未截断原文与结构化参数做一次性纯数据快照：
  // 1. 分离扫描安全上限与外发预算，避免先硬截 24KB/2KB 丢尾或切碎跨界凭据；
  // 2. 丢弃自有/继承 toJSON 与函数叶子，且避免带副作用 getter 在扫描与脱敏两次读取间产生 TOCTOU；
  // 3. 累计扫描配额优先分给人工消息、最新助手与最新工具，避免早期大日志耗尽配额饿死最新任务；
  // 4. 记录结构化字段级裁剪与扫描上限命中，作为源缺口如实上报。
  const tieredMsgs = tiered.messages
  const scanPriorityIndices = []
  const scanSeen = new Set()
  const addScanIdx = idx => {
    if (idx >= 0 && idx < tieredMsgs.length && !scanSeen.has(idx)) {
      scanSeen.add(idx)
      scanPriorityIndices.push(idx)
    }
  }
  // 第一优先：全部人工消息（首条任务、中间纠正、最新指令）按从新到旧，及首条任务。
  let firstHumanScanIdx = -1
  let lastHumanScanIdx = -1
  let lastAssistantScanIdx = -1
  const toolScanIndices = []
  for (let i = 0; i < tieredMsgs.length; i += 1) {
    const m = tieredMsgs[i]
    if (m?.role === 'user' && m?.human !== false) {
      if (firstHumanScanIdx < 0) firstHumanScanIdx = i
      lastHumanScanIdx = i
    } else if (m?.role === 'assistant') {
      lastAssistantScanIdx = i
    } else if (m?.role === 'tool') {
      toolScanIndices.push(i)
    }
  }
  addScanIdx(lastHumanScanIdx)
  addScanIdx(firstHumanScanIdx)
  for (let i = tieredMsgs.length - 1; i >= 0; i -= 1) {
    if (tieredMsgs[i]?.role === 'user' && tieredMsgs[i]?.human !== false) addScanIdx(i)
  }
  addScanIdx(lastAssistantScanIdx)
  for (let i = toolScanIndices.length - 1; i >= Math.max(0, toolScanIndices.length - 2); i -= 1) {
    addScanIdx(toolScanIndices[i])
  }
  // 其余消息按从新到旧分配剩余扫描配额。
  for (let i = tieredMsgs.length - 1; i >= 0; i -= 1) {
    addScanIdx(i)
  }

  const prepared = new Array(tieredMsgs.length)
  for (const idx of scanPriorityIndices) {
    const message = tieredMsgs[idx]
    const rawText = typeof message?.rawContent === 'string'
      ? message.rawContent
      : String(message?.content ?? '')
    const rawTextBytes = utf8Bytes(rawText)
    const remainingContentScan = Math.max(0, Math.min(maxRawContentScan, maxTotalScan - cumulativeScannedBytes))
    const unscannedContent = rawTextBytes > 0 && remainingContentScan === 0
    const boundedContent = rawTextBytes > remainingContentScan
      ? cutToBytes(rawText, remainingContentScan)
      : { text: rawText, truncated: false, bytes: rawTextBytes }
    cumulativeScannedBytes += boundedContent.bytes ?? utf8Bytes(boundedContent.text)
    const fullContent = boundedContent.text

    const remainingTotalBeforeArgs = Math.max(0, maxTotalScan - cumulativeScannedBytes)
    const remainingArgsScan = Math.max(0, Math.min(maxRawArgsScan, remainingTotalBeforeArgs))
    const structured = resolveStructuredArgs(message)
    const structuredSkippedByQuota = structured !== undefined && remainingArgsScan === 0
    const snappedMeta = structured !== undefined && !structuredSkippedByQuota
      ? snapshotStructuredArgsWithMeta(structured, { ...STRUCTURED_SCAN_BOUNDS, maxTotalBytes: remainingArgsScan })
      : undefined
    const argsSnapshot = snappedMeta?.value
    const structuredSnapshotTruncated = snappedMeta?.truncated === true
    const structuredHitByteCap = structuredSkippedByQuota || snappedMeta?.byteBudgetExceeded === true
    const structuredHitTotalQuota = structuredSkippedByQuota
      || (structuredSnapshotTruncated && remainingTotalBeforeArgs < maxRawArgsScan)
    if (snappedMeta !== undefined) {
      cumulativeScannedBytes += structuredHitTotalQuota
        ? remainingArgsScan
        : (snappedMeta.actualBytes ?? 0)
    }

    const rawArgsFull = structured === undefined ? resolveRawArgsString(message) : ''
    const rawArgsFullBytes = utf8Bytes(rawArgsFull)
    const remainingRawArgsScan = Math.max(0, Math.min(maxRawArgsScan, maxTotalScan - cumulativeScannedBytes))
    const unscannedArgs = structuredSkippedByQuota || (rawArgsFullBytes > 0 && remainingRawArgsScan === 0)
    const boundedRawArgs = rawArgsFullBytes > remainingRawArgsScan
      ? cutToBytes(rawArgsFull, remainingRawArgsScan)
      : { text: rawArgsFull, truncated: false, bytes: rawArgsFullBytes }
    cumulativeScannedBytes += boundedRawArgs.bytes ?? utf8Bytes(boundedRawArgs.text)
    const rawArgsString = boundedRawArgs.text
    const rawName = typeof message?.name === 'string' ? message.name : ''
    prepared[idx] = {
      message,
      fullContent,
      rawTextBytes,
      rawContentCapped: boundedContent.truncated || unscannedContent,
      unscannedContent,
      argsSnapshot,
      structuredSnapshotTruncated,
      rawArgsString,
      rawArgsFullBytes,
      rawArgsCapped: boundedRawArgs.truncated || unscannedArgs || structuredHitByteCap,
      unscannedArgs,
      rawName,
    }
  }

  // 顺序固定为：先对完整原文与纯数据参数快照做 block 扫描与脱敏，再冻结证据清单并执行动态预算分配/分块。
  // 显式槽位（独立复核的包头 / 阶段尾注 / 输出契约）逐槽扫描：任一槽命中即整包阻断，
  // 不允许「靠包头把密钥带出去」。
  const rawSlots = (Array.isArray(options.slots) ? options.slots : [])
    .filter(slot => slot !== null && typeof slot === 'object'
      && typeof slot.text === 'string' && slot.text.length > 0)
    .map(slot => ({ name: typeof slot.name === 'string' ? slot.name : '', text: slot.text }))
  if (options.secretPolicy === 'block') {
    for (const entry of prepared) {
      if (entry.rawName.length > 0 && scanHighConfidenceSecrets(entry.rawName).length > 0) {
        return { blocked: true }
      }
      if (entry.fullContent.length > 0
        && (scanHighConfidenceSecrets(entry.fullContent).length > 0
          || (entry.rawContentCapped && scanTruncatedTailSecrets(entry.fullContent)))) {
        return { blocked: true }
      }
      if (entry.argsSnapshot !== undefined) {
        if (scanStructuredSecrets(entry.argsSnapshot, STRUCTURED_SCAN_BOUNDS).length > 0) return { blocked: true }
      } else if (entry.rawArgsString.length > 0
        && (scanHighConfidenceSecrets(entry.rawArgsString).length > 0
          || (entry.rawArgsCapped && scanTruncatedTailSecrets(entry.rawArgsString)))) {
        return { blocked: true }
      }
    }
    for (const slot of rawSlots) {
      if (scanHighConfidenceSecrets(slot.text).length > 0) {
        return { blocked: true }
      }
    }
    if (typeof options.note === 'string' && options.note.length > 0
      && scanHighConfidenceSecrets(options.note).length > 0) {
      return { blocked: true }
    }
    if (typeof options.focusText === 'string' && options.focusText.length > 0
      && scanHighConfidenceSecrets(options.focusText).length > 0) {
      return { blocked: true }
    }
  }

  // 凭据打码始终生效（由 secretPolicy 管辖），不受 redactBeforeSend（身份/路径脱敏）影响；
  // 且顺序固定为「先凭据打码、再身份脱敏、最后按动态预算裁剪」。
  const sanitizeOpts = { mask: true, scrub: options.redactBeforeSend === true }
  const sanitized = []
  for (const {
    message, fullContent, rawTextBytes, rawContentCapped, unscannedContent,
    argsSnapshot, structuredSnapshotTruncated, rawArgsString, rawArgsFullBytes, rawArgsCapped, unscannedArgs, rawName,
  } of prepared) {
    const {
      args: _args,
      argsData: _argsData,
      rawArgsText: _rawArgsText,
      rawContent: _rawContent,
      argsMaxBytes: _argsMaxBytes,
      evidenceId,
      excludedByTier: _excludedByTier,
      ...rest
    } = message

    let nextArgs = ''
    let structuredArgsTruncated = structuredSnapshotTruncated
    let argsScanCapped = rawArgsCapped
    if (argsSnapshot !== undefined) {
      const cleanedMeta = sanitizeStructuredValueWithMeta(argsSnapshot, {
        ...sanitizeOpts,
        ...STRUCTURED_SCAN_BOUNDS,
        maxStringBytes: maxRawArgsScan,
      })
      if (cleanedMeta.truncated) structuredArgsTruncated = true
      let serialized = ''
      try {
        serialized = JSON.stringify(cleanedMeta.value, (_k, v) => (typeof v === 'bigint' ? v.toString() : v)) ?? ''
      } catch {
        serialized = ''
      }
      if (serialized === '{}') serialized = ''
      if (serialized.length > 0 && utf8Bytes(serialized) > maxRawArgsScan) {
        const cut = cutToBytes(serialized, maxRawArgsScan)
        nextArgs = `${cut.text}…[truncated]`
        argsScanCapped = true
      } else {
        nextArgs = serialized
      }
    } else if (unscannedArgs) {
      nextArgs = '[unscanned tool args omitted due to scan limit]'
      argsScanCapped = true
    } else if (rawArgsString.length > 0) {
      const tailSafeRawArgs = rawArgsCapped ? maskTruncatedTailSecrets(rawArgsString) : rawArgsString
      const cleanedRawArgs = sanitizeText(tailSafeRawArgs, sanitizeOpts)
      if (utf8Bytes(cleanedRawArgs) > maxRawArgsScan) {
        const cut = cutToBytes(cleanedRawArgs, maxRawArgsScan)
        nextArgs = `${cut.text}…[truncated]`
        argsScanCapped = true
      } else {
        nextArgs = rawArgsCapped ? `${cleanedRawArgs}…[truncated]` : cleanedRawArgs
      }
    }

    // 纵深防线：序列化后的完整 Args 文本复扫/复打码，防止任何序列化边缘形态残余高置信凭据。
    if (typeof nextArgs === 'string' && nextArgs.length > 0) {
      if (options.secretPolicy === 'block' && scanHighConfidenceSecrets(nextArgs).length > 0) {
        return { blocked: true }
      }
      nextArgs = maskSecrets(nextArgs)
    }

    const tailSafeContent = rawContentCapped ? maskTruncatedTailSecrets(fullContent) : fullContent
    const cleanedContent = unscannedContent ? '' : sanitizeText(tailSafeContent, sanitizeOpts)
    const contentText = unscannedContent
      ? '[unscanned content omitted due to scan limit]'
      : (rawContentCapped ? `${cleanedContent}\n[…truncated…]` : cleanedContent)
    const cleanedName = rest.role === 'tool' || rest.role === 'notice'
      ? sanitizeToolName(rawName || (rest.role === 'notice' ? 'runtime' : 'tool'), sanitizeOpts)
      : rest.name
    const preClipContentBytes = Math.max(utf8Bytes(cleanedContent), rawTextBytes)
    const preClipArgsBytes = Math.max(rawArgsFullBytes, utf8Bytes(nextArgs))

    sanitized.push({
      ...rest,
      ...(options.advisorMode === 'audit' && typeof evidenceId === 'string' && /^E[1-9]\d{0,5}$/.test(evidenceId) ? { evidenceId } : {}),
      ...(cleanedName !== undefined ? { name: cleanedName } : {}),
      ...(nextArgs.length > 0 ? { args: nextArgs } : {}),
      ...(rawContentCapped ? { rawContentCapped: true, clipped: true, contentClipped: true } : {}),
      ...(argsScanCapped ? { rawArgsCapped: true, clipped: true, argsClipped: true } : {}),
      ...(structuredArgsTruncated ? { structuredArgsTruncated: true, clipped: true, argsClipped: true } : {}),
      preClipBytes: preClipContentBytes + preClipArgsBytes,
      content: contentText,
    })
  }

  let note = typeof options.note === 'string' && options.note.length > 0
    ? sanitizeText(options.note, sanitizeOpts)
    : ''
  if (note === '' && typeof options.focusText === 'string' && options.focusText.length > 0) {
    const safeFocus = sanitizeText(sanitizeFocusSlot(options.focusText), sanitizeOpts)
    note = `\n\n[The other model asked you to look at: ${safeFocus}]`
  }
  // 槽位逐槽脱敏（与正文、参数、note 同一套口径）。
  const slots = rawSlots.map(slot => ({ name: slot.name, text: sanitizeText(slot.text, sanitizeOpts) }))

  const strategy = resolveEffectiveContextStrategy(options.channel, {
    contextStrategy: options.contextStrategy,
    contextStrategyExplicit: options.contextStrategyExplicit,
  })
  // summary 只按角色和工具类型补记隐藏项；正文、参数、哈希均不参与，分批也拿不到它们。
  const inventory = buildEvidenceInventory(sanitized, {
    sourceSlots: tiered.sourceSlots,
    advisorMode: options.advisorMode,
    contextMode: options.contextMode,
    strategy,
    sourceMeta: options.sourceMeta,
    privacyTier: tier,
    tierDroppedMessages: tiered.dropped,
  })

  const systemText = typeof options.system === 'string'
    ? options.system
    : buildAdvisorPolicy(options.reviewProfile, options.advisorMode)
  const rubricText = phaseRubricNote(options.phase, options.advisorMode)
  const brevityText = typeof options.maxOutputTokens === 'number'
    ? advisorBrevityHint(options.maxOutputTokens, options.advisorMode)
    : ''
  const protocolOverheadBytes = 256
    + utf8Bytes(note)
    + utf8Bytes(rubricText)
    + utf8Bytes(brevityText)
    + slots.reduce((sum, s) => sum + utf8Bytes(s.text) + 16, 0)

  const frozenImages = seal === undefined ? [] : sealImages(seal)
  const preImages = [...frozenImages, ...sanitized.flatMap(msg => (Array.isArray(msg.images) ? msg.images : []))]
  const preImageGate = applyImageLimits(preImages, {
    enabled: options.outboundImagesEnabled !== false,
    maxImages: options.maxOutboundImages,
    maxBytes: options.maxOutboundImageBytes,
  })
  const routeCapacity = options.routeCapacity ?? resolveRouteCapacity({
    preparedConfig: options.preparedConfig,
    modelInfo: options.modelInfo,
    config: options,
  })
  const budgetPlan = computeEvidenceBudget({
    capacity: routeCapacity,
    systemText,
    protocolOverheadBytes,
    imageCount: preImageGate.images.length,
    maxOutputTokens: options.maxOutputTokens,
    maxConversationBytes: options.maxConversationBytes,
    maxConversationBytesExplicit: options.maxConversationBytesExplicit,
    channel: options.channel,
  })

  // 发送前复核：若固定协议开销已占满已知模型窗口，直接返回容量不足，不拼残包硬发。
  if (budgetPlan.insufficientCapacity) {
    const emptyTrim = { messages: [], omitted: sanitized.length, truncated: sanitized.length > 0, images: [] }
    const payloadText = renderConversation(emptyTrim, options.phase, note, {
      maxOutputTokens: options.maxOutputTokens,
      advisorMode: options.advisorMode,
      privacyTier: tier,
      clippedMessages: 0,
      sourceOverflow: inventory.sourceGaps.upstreamEventsOverflow,
      slots,
    })
    const imagesMissing = preImageGate.dropped > 0
      || sanitized.some(m => m.offloadedImages > 0 || m.strippedImages > 0)
    const coverage = buildCoverageSummary({
      inventory,
      strategy,
      truncationCauses: ['budget_trim'],
      tierRestricted: tier === 'summary' && tiered.dropped > 0,
      imagesMissing,
      insufficientCapacity: true,
    })
    return {
      blocked: false,
      insufficientCapacity: true,
      budgetPlan,
      inventory,
      sanitizedMessages: sanitized,
      trim: emptyTrim,
      images: [],
      payloadText,
      payloadTruncated: true,
      inputTruncation: Object.freeze({
        causes: Object.freeze(['budget_trim']),
        omittedMessages: sanitized.length,
        contentClippedMessages: 0,
        argsClippedMessages: 0,
        compactedMessages: 0,
        maxConversationBytes: budgetPlan.effectiveConversationBytes,
        transcriptBytesBefore: sanitized.reduce((s, m) => s + (m.preClipBytes ?? 0), 0),
        transcriptBytesAfter: 0,
        ...(tiered.dropped > 0 ? { tierDroppedMessages: tiered.dropped } : {}),
        ...(preImageGate.dropped > 0 ? { imagesDropped: preImageGate.dropped } : {}),
      }),
      coverage,
      needsChunking: false,
      slots,
      tier,
      tierDroppedMessages: tiered.dropped,
      imagesDropped: preImageGate.dropped,
      imagesMissing,
      clippedMessages: 0,
      compactedMessages: 0,
      omittedMessages: sanitized.length,
    }
  }

  let effectiveBudgetBytes = budgetPlan.effectiveConversationBytes
  const allocate = budget => allocateDynamicBudget(sanitized, inventory, budget, {
    contextMode: options.contextMode,
    strategy,
    advisorMode: options.advisorMode,
    softMessageBytes: options.softMessageBytes,
    softToolArgsBytes: options.softToolArgsBytes,
  })
  const trimOf = allocation => ({
    ...allocation.trim,
    images: [...frozenImages, ...(allocation.trim.images ?? [])],
  })
  const markerText = renderMessageBlock({ role: 'user', content: OMITTED_MARKER })
  const totalNewCost = sanitized.reduce((sum, message) => sum + messageSerializedCost(message), 0)
  const sealInUse = seal !== undefined
  const frozenBytesNow = sealInUse ? sealBytes(seal) : 0
  // 留白只约束首次填充（冻结区还是空的时候）：之后的新消息可以用这截余量追加，
  // 直到冻结区加新内容重新顶到整份预算。
  const appendReserve = sealInUse && frozenBytesNow === 0 ? Math.floor(effectiveBudgetBytes * SEAL_HEADROOM_FRACTION) : 0
  const renderedTokens = rendered => estimateTokensForBytes(utf8Bytes(systemText) + utf8Bytes(rendered.payloadText))
    + rendered.imageGate.images.length * 1000
    + (options.maxOutputTokens ?? 2048)
    + budgetPlan.safetyMargin

  let allocation = allocate(Math.max(0, effectiveBudgetBytes - frozenBytesNow - appendReserve))
  // 必要证据优先于留白：首轮（冻结区为空）装不下必要项时，按整份预算分配。
  if (sealInUse && frozenBytesNow === 0 && allocation.requiredIncompleteRefs.length > 0) {
    allocation = allocate(effectiveBudgetBytes)
  }
  let trim = trimOf(allocation)
  let frozen = sealInUse ? sealCounts(seal) : undefined

  const buildRenderedAndMetrics = (currentAllocation, currentTrim, currentBudgetBytes, frozenCounts) => {
    // 省略占位没有清单条目。沿用分配阶段的原始索引，避免再猜一次关键项。
    const omittedRequired = inventory.items.filter(item => item.required && !currentAllocation.keptIndices.has(item.index)).length
    let clippedMessages = 0
    let compactedMessages = 0
    let contentClippedMessages = 0
    let argsClippedMessages = 0
    let anchorClipped = false
    const clippedLabelCounts = new Map()
    const messageByteLen = message => utf8Bytes(String(message?.content ?? ''))
      + utf8Bytes(typeof message?.args === 'string' ? message.args : '')
    const formatClippedLabel = message => {
      const role = message?.role
      const base = role === 'tool'
        ? `tool:${typeof message?.name === 'string' && message.name !== '' ? message.name : 'tool'}`
        : role === 'notice'
          ? `notice:${typeof message?.name === 'string' && message.name !== '' ? message.name : 'runtime'}`
          : (role === 'user' || role === 'assistant' ? role : 'message')
      if (message?.argsClipped && !message?.contentClipped) return `${base} (args)`
      return base
    }
    for (const item of inventory.items) {
      const delivery = currentAllocation.itemDelivery.get(item.index)
      if (!delivery?.kept) continue
      const message = currentTrim.messages[delivery.messageIndex ?? item.index]
      if (message.clipped || message.compacted) clippedMessages += 1
      if (message.compacted) compactedMessages += 1
      if (item.required && message.clipped && !message.compacted) {
        if (message.contentClipped) contentClippedMessages += 1
        if (message.argsClipped) argsClippedMessages += 1
        if (message.budgetClipped || (!message.contentClipped && !message.argsClipped)) anchorClipped = true
        const label = formatClippedLabel(message)
        clippedLabelCounts.set(label, (clippedLabelCounts.get(label) ?? 0) + 1)
      }
    }

    const payloadTruncated = currentAllocation.requiredIncompleteRefs.length > 0
      || inventory.sourceGaps.upstreamEventsOverflow
      || inventory.sourceGaps.requiredSourceClippedItems > 0
      || inventory.sourceGaps.requiredScanCappedItems > 0
      || frozenCounts !== undefined && (
        frozenCounts.missingRefs.length > 0
        || frozenCounts.requiredOmitted > 0
        || frozenCounts.sourceClippedRequired > 0
        || frozenCounts.scanCappedRequired > 0
        || frozenCounts.unknownDenominator
      )

    const transcriptBytesBefore = (frozenCounts?.bytesBefore ?? 0) + currentAllocation.workingMessages.reduce((sum, message) => (
      sum + (message.compacted ? messageByteLen(message) : (typeof message.preClipBytes === 'number' ? message.preClipBytes : messageByteLen(message)))
    ), 0)
    const transcriptBytesAfter = (frozenCounts?.bytes ?? 0) + currentTrim.messages.reduce((sum, message) => sum + messageByteLen(message), 0)
    const truncationCauses = []
    if (contentClippedMessages > 0 || (frozenCounts?.requiredContentClipped ?? 0) > 0) truncationCauses.push('message_clip')
    if (argsClippedMessages > 0 || (frozenCounts?.requiredArgsClipped ?? 0) > 0) truncationCauses.push('args_clip')
    if (omittedRequired > 0 || anchorClipped
      || (frozenCounts?.requiredOmitted ?? 0) > 0 || (frozenCounts?.requiredBudgetClipped ?? 0) > 0) {
      truncationCauses.push('budget_trim')
    }
    const clippedItems = [...clippedLabelCounts.entries()]
      .slice(0, 5)
      .map(([label, count]) => (count > 1 ? `${label} ×${count}` : label))

    const imageGate = applyImageLimits(currentTrim.images ?? [], {
      enabled: options.outboundImagesEnabled !== false,
      maxImages: options.maxOutboundImages,
      maxBytes: options.maxOutboundImageBytes,
    })

    let payloadText = renderConversation(
      { ...currentTrim, omitted: currentTrim.omitted + (frozenCounts?.omittedMessages ?? 0) },
      options.phase,
      note,
      {
      maxOutputTokens: options.maxOutputTokens,
      advisorMode: options.advisorMode,
      privacyTier: tier,
      clippedMessages: clippedMessages + (frozenCounts?.clippedMessages ?? 0),
      sourceOverflow: inventory.sourceGaps.upstreamEventsOverflow,
      slots,
      prefixText: seal === undefined ? '' : sealText(seal),
      },
    )
    // 没有新内容、末尾说明也没变（例如确认之后重新核对同一份请求）：
    // 原样重发上一份提示词即可，不该在它后面再叠一遍相同的说明。
    if (seal !== undefined && currentTrim.messages.length === 0) {
      const sealedPrefix = sealText(seal)
      const tailText = payloadText.slice(sealedPrefix.length)
      const last = [...seal.parts].reverse().find(part => part.kind === 'tail')
      if (last !== undefined && last.text === `${tailText}\n\n`) {
        payloadText = sealedPrefix.replace(/\n\n$/, '')
      }
    }

    const imagesMissing = currentTrim.messages.some(message => message.offloadedImages > 0 || message.strippedImages > 0)
      || imageGate.dropped > 0
      || frozenCounts?.imagesMissing === true
    const inputTruncation = payloadTruncated
      ? Object.freeze({
        causes: Object.freeze(truncationCauses),
        omittedMessages: omittedRequired + (frozenCounts?.requiredOmitted ?? 0),
        contentClippedMessages: contentClippedMessages + (frozenCounts?.requiredContentClipped ?? 0),
        argsClippedMessages: argsClippedMessages + (frozenCounts?.requiredArgsClipped ?? 0),
        compactedMessages: compactedMessages + (frozenCounts?.compactedMessages ?? 0),
        maxConversationBytes: currentBudgetBytes,
        transcriptBytesBefore,
        transcriptBytesAfter,
        ...(tiered.dropped > 0 ? { tierDroppedMessages: tiered.dropped } : {}),
        ...(imageGate.dropped > 0 ? { imagesDropped: imageGate.dropped } : {}),
        ...(clippedItems.length > 0 ? { clippedItems: Object.freeze(clippedItems) } : {}),
      })
      : undefined
    const coverageInput = Object.freeze({
      inventory,
      allocation: currentAllocation,
      strategy,
      truncationCauses,
      tierRestricted: tier === 'summary' && tiered.dropped > 0,
      imagesMissing,
      ...(frozenCounts === undefined ? {} : { frozen: frozenCounts }),
    })
    const itemBreakdown = Object.freeze(
      (inventory?.items ?? []).map(item => {
        const d = currentAllocation?.itemDelivery?.get(item.index)
        return Object.freeze({
          id: item.id,
          level: item.level,
          kept: d?.kept === true,
          complete: d?.complete === true,
          contentSentBytes: d?.contentSentBytes ?? 0,
          argsSentBytes: d?.argsSentBytes ?? 0,
        })
      }),
    )
    return {
      payloadText,
      payloadTruncated,
      inputTruncation,
      coverageInput,
      itemBreakdown,
      imageGate,
      imagesMissing,
      clippedMessages,
      compactedMessages,
    }
  }

  let rendered = buildRenderedAndMetrics(allocation, trim, effectiveBudgetBytes, frozen)

  // 发送前复算：渲染后的真实载荷是否超窗；本轮新消息是否装得下。
  // 有冻结区时两者都靠按块淘汰最旧的冻结内容解决；没有冻结区时沿用原来的收敛方式（收紧一次预算）。
  for (let round = 0; round < 8; round += 1) {
    const overWindow = budgetPlan.windowTokens > 0
      && renderedTokens(rendered) > budgetPlan.windowTokens
      && effectiveBudgetBytes > 512
    const excessBytes = overWindow ? (renderedTokens(rendered) - budgetPlan.windowTokens) * 3 + 256 : 0
    if (seal === undefined) {
      if (!overWindow) break
      effectiveBudgetBytes = Math.max(256, effectiveBudgetBytes - excessBytes)
      allocation = allocate(effectiveBudgetBytes)
      trim = trimOf(allocation)
      rendered = buildRenderedAndMetrics(allocation, trim, effectiveBudgetBytes, undefined)
      break
    }
    const requiredShort = allocation.requiredIncompleteRefs.length > 0
    // 预算本身被调小（换了窗口更小的路由、或用户改了上限）时，冻结区自己就超了预算。
    // 留白只是给追加的余量，不算超预算：必要证据挤到留白里时由 requiredShort 触发淘汰。
    const frozenOverBudget = sealBytes(seal) > effectiveBudgetBytes
    // 只有必要证据放不下、窗口超限、预算被调小才淘汰前缀；可选历史放不下就继续省略，不动开头。
    if (!overWindow && !requiredShort && !frozenOverBudget) break
    const currentBytes = sealBytes(seal)
    const allowPinned = overWindow || requiredShort || frozenOverBudget
    const target = overWindow
      ? Math.max(0, currentBytes - excessBytes)
      : Math.min(
        currentBytes,
        Math.max(0, effectiveBudgetBytes - totalNewCost),
        Math.floor(effectiveBudgetBytes * (1 - SEAL_EVICT_FRACTION)),
      )
    if (target >= currentBytes || sealEvictableBytes(seal, allowPinned) <= 0) break
    if (sealEvict(seal, target, { allowPinned, markerText }) === 0) break
    frozen = sealCounts(seal)
    allocation = allocate(Math.max(0, effectiveBudgetBytes - frozen.bytes))
    trim = trimOf(allocation)
    rendered = buildRenderedAndMetrics(allocation, trim, effectiveBudgetBytes, frozen)
  }

  let sealExtra = {}
  if (seal !== undefined) {
    const prefixText = sealText(seal)
    const chunks = sealChunks(seal)
    let deltaText = ''
    let tailText = ''
    if (rendered.payloadText.startsWith(prefixText)) {
      deltaText = rendered.payloadText.slice(prefixText.length)
      const blocksText = trim.messages.map(renderMessageBlock).join('')
      tailText = deltaText.slice(blocksText.length)
    }
    // 已发送的旧消息原样保留为前面的消息，本次新增内容与末尾说明合成一条新消息追加在最后。
    sealExtra = {
      payloadMessages: [...chunks, ...(deltaText.length > 0 ? [deltaText] : [])],
      sealCommit: buildSealCommit(allocation, trim, inventory, messages, tailText),
    }
  }

  return {
    blocked: false,
    insufficientCapacity: false,
    budgetPlan,
    inventory,
    allocation,
    sanitizedMessages: sanitized,
    trim,
    itemBreakdown: rendered.itemBreakdown,
    images: rendered.imageGate.images,
    payloadText: rendered.payloadText,
    payloadTruncated: rendered.payloadTruncated,
    ...(rendered.inputTruncation !== undefined ? { inputTruncation: rendered.inputTruncation } : {}),
    coverageInput: rendered.coverageInput,
    coverage: buildCoverageSummary(rendered.coverageInput),
    needsChunking: allocation.needsChunking,
    slots,
    note,
    ...(frozen === undefined ? {} : { frozen }),
    transcriptMessages: trim.messages.length + (frozen?.messages ?? 0),
    ...(seal === undefined ? {} : sealExtra),
    // 元数据（供调用方写诊断与展示）：这轮丢了多少工具类内容、多少张图、多少条被截。
    tier,
    tierDroppedMessages: tiered.dropped,
    imagesDropped: rendered.imageGate.dropped,
    imagesMissing: rendered.imagesMissing,
    clippedMessages: rendered.clippedMessages,
    compactedMessages: rendered.compactedMessages,
    omittedMessages: trim.omitted + (frozen?.omittedMessages ?? 0),
  }
}

/**
 * 构造跨通道复用的备用路由重算器：切换更小窗口的备用路由时重新按新窗口估算容量与裁剪；
 * 若用户已改稿，仅对已批准的改稿正文重裁，绝不回读原会话恢复被删内容。
 * @param {{
 *   lookupCapacity: (targetRoute: {provider: string, model: string}) => Promise<object>,
 *   config: object,
 *   primaryOutbound: object,
 *   channel?: string,
 *   reviewProfile?: string,
 *   advisorMode?: string,
 *   imageCount?: number,
 *   rebuildForCapacity: (fallbackCapacity: object) => object,
 * }} options 选项。
 * @returns {(fallbackRoute: {provider: string, model: string}, editedOpts?: {editedText?: string, requiredTail?: string[]}) => Promise<object>} 重算函数。
 */
export function createRouteReplanner(options) {
  const {
    lookupCapacity,
    config,
    primaryOutbound,
    reviewProfile,
    advisorMode,
    imageCount = 0,
    rebuildForCapacity,
  } = options
  const primaryBytes = primaryOutbound?.budgetPlan?.effectiveConversationBytes ?? config.maxConversationBytes
  return async (fallbackRouteObj, editedOpts) => {
    const fallbackCapacity = await lookupCapacity(fallbackRouteObj)
    const fallbackBudget = resolveEffectiveMaxOutputTokensWithMeta({
      config,
      routeCapacity: fallbackCapacity,
      reasoningEffort: config.reasoningEffort,
      channel: options.channel,
    })
    const fallbackMaxTokens = fallbackBudget.maxTokens
    if (editedOpts?.editedText !== undefined) {
      const fbBudget = computeEvidenceBudget({
        capacity: fallbackCapacity,
        systemText: buildAdvisorPolicy(reviewProfile, advisorMode),
        protocolOverheadBytes: 256,
        imageCount,
        maxOutputTokens: fallbackMaxTokens,
        maxConversationBytes: config.maxConversationBytes,
        maxConversationBytesExplicit: config.maxConversationBytesExplicit,
        channel: options.channel,
      })
      if (fbBudget.insufficientCapacity) return { insufficientCapacity: true }
      const reEdited = applyEditedPayload(editedOpts.editedText, {
        ...config,
        maxConversationBytes: fbBudget.effectiveConversationBytes,
        requiredTail: editedOpts.requiredTail,
      })
      if (reEdited.blocked) return { blocked: true }
      return {
        payloadText: reEdited.text,
        payloadTruncated: reEdited.truncated,
        inputTruncation: reEdited.truncated
          ? Object.freeze({
            causes: Object.freeze(['edited_clip']),
            omittedMessages: 0,
            contentClippedMessages: 0,
            argsClippedMessages: 0,
            compactedMessages: 0,
            maxConversationBytes: reEdited.maxBytes,
            transcriptBytesBefore: reEdited.originalBytes,
            transcriptBytesAfter: reEdited.sentBytes,
          })
          : undefined,
        maxTokens: fallbackMaxTokens,
        maxOutputTokensSource: fallbackBudget.source,
        resized: reEdited.truncated,
      }
    }
    const fbOutbound = rebuildForCapacity(fallbackCapacity)
    if (fbOutbound.blocked) return { blocked: true }
    if (fbOutbound.insufficientCapacity) return { insufficientCapacity: true }
    const fbBytes = fbOutbound.budgetPlan?.effectiveConversationBytes ?? config.maxConversationBytes
    const deliveredEvidenceIds = Object.freeze(
      (Array.isArray(fbOutbound?.trim?.messages) ? fbOutbound.trim.messages : [])
        .map(message => message?.evidenceId)
        .filter(id => typeof id === 'string' && id !== ''),
    )
    return {
      payloadText: fbOutbound.payloadText,
      images: fbOutbound.images,
      deliveredEvidenceIds,
      payloadTruncated: fbOutbound.payloadTruncated,
      inputTruncation: fbOutbound.inputTruncation,
      coverage: fbOutbound.coverage,
      itemBreakdown: fbOutbound.itemBreakdown,
      imagesMissing: fbOutbound.imagesDropped > 0 || fbOutbound.imagesMissing === true,
      maxTokens: fallbackMaxTokens,
      maxOutputTokensSource: fallbackBudget.source,
      resized: fbBytes < primaryBytes,
    }
  }
}
