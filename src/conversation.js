/**
 * 会话重建（纯函数）。
 *
 * MiniMax 顾问拿到的是**完整对话**（含工具调用参数、工具结果、图片），而不是本轮摘要。
 * 这里把宿主事件流重建成标准 messages 数组，并按顾问模型的上下文窗口裁剪：
 * 超窗时保留系统提示、第一条消息（原始任务）与最近的消息，中间用省略标记
 * 说明"这里漏了什么"——与 MiniMax 的行为一致。
 */

import { cutToBytes, snapshotStructuredArgs } from './redaction.js'
import {
  extractReplacedSourceSeq,
  extractReplaceRange,
  extractShadowedRange,
  extractToolResultText,
  HOST_PRUNE_MARKER,
  isHostPrunedToolResultEvent,
  isSeqInRanges,
} from './output-integrity.js'
import { ADVISOR_REVIEW_OPENING_TAG } from './review.js'

/** 一条消息最多保留的文本字节（单条超长时截断，避免一条日志吃掉整个窗口）。 */
export const MAX_MESSAGE_BYTES = 24_000

/** 单条工具调用参数最多保留的字节（避免整文件写入参数撑爆窗口）。 */
export const MAX_TOOL_ARGS_BYTES = 2_000

/** 会话事件读取与重建的默认上限（防止超长会话同步全量扫描冻结宿主）。 */
export const DEFAULT_MAX_SESSION_EVENTS = 20_000

/**
 * 图片块字段白名单快照：只保留允许转发的最小字段集，剥离 `attachment.path`/`name`、`alt`、`exif`、`url` 等
 * 未脱敏且确认卡不可见的附带元数据。
 * @param {unknown} block 原始图片块。
 * @returns {object|null} 白名单快照；非图片块返回 null。
 */
export function sanitizeImageBlock(block) {
  if (block === null || typeof block !== 'object' || block.type !== 'image') return null
  const out = { type: 'image' }
  if (typeof block.data === 'string') out.data = block.data
  if (typeof block.mediaType === 'string') out.mediaType = block.mediaType
  else if (typeof block.mimeType === 'string') out.mediaType = block.mimeType
  if (block.attachment !== null && typeof block.attachment === 'object') {
    const att = {}
    if (typeof block.attachment.attachmentId === 'string') att.attachmentId = block.attachment.attachmentId
    if (typeof block.attachment.bytes === 'number' && Number.isFinite(block.attachment.bytes) && block.attachment.bytes >= 0) {
      att.bytes = block.attachment.bytes
    }
    if (typeof block.attachment.mediaType === 'string') att.mediaType = block.attachment.mediaType
    if (typeof block.attachment.width === 'number' && Number.isSafeInteger(block.attachment.width) && block.attachment.width > 0) att.width = block.attachment.width
    if (typeof block.attachment.height === 'number' && Number.isSafeInteger(block.attachment.height) && block.attachment.height > 0) att.height = block.attachment.height
    if (Object.keys(att).length > 0) out.attachment = att
  }
  return out
}

/**
 * 对超大会话事件流施加有界上限：保留首条人工消息锚点、最近窗口与窗口内 `tool/result` 配对的 `tool/call`。
 * @param {readonly object[]} events 原始事件数组。
 * @param {number} [maxEvents=DEFAULT_MAX_SESSION_EVENTS] 事件上限。
 * @returns {{events: object[], overflow: boolean}} 有界事件快照。
 */
export function boundSessionEvents(events, maxEvents = DEFAULT_MAX_SESSION_EVENTS) {
  const list = Array.isArray(events) ? events : []
  const limit = Number.isInteger(maxEvents) && maxEvents > 0 ? maxEvents : DEFAULT_MAX_SESSION_EVENTS
  if (list.length <= limit) {
    return { events: list, overflow: false, droppedEvents: 0, droppedHumanMessages: 0, missingCallBackfills: 0 }
  }
  let anchorIdx = -1
  for (let i = 0; i < list.length; i += 1) {
    if (list[i]?.type === 'user/message' && list[i]?.data?.source?.kind === 'user') {
      anchorIdx = i
      break
    }
  }
  const reserveAnchor = anchorIdx >= 0 && anchorIdx < list.length - limit ? 1 : 0
  const tailStart = Math.max(0, list.length - (limit - reserveAnchor))
  const seenCallIds = new Set()
  const missingCallIds = new Set()
  for (let i = tailStart; i < list.length; i += 1) {
    const ev = list[i]
    if (ev?.type === 'tool/call' && typeof ev.data?.callId === 'string') {
      seenCallIds.add(ev.data.callId)
    } else if (ev?.type === 'tool/result') {
      const cid = ev.data?.message?.source?.callId
      if (typeof cid === 'string' && !seenCallIds.has(cid)) missingCallIds.add(cid)
    }
  }
  const extraIndices = []
  if (missingCallIds.size > 0) {
    for (let i = tailStart - 1; i >= 0 && missingCallIds.size > 0 && extraIndices.length < 64; i -= 1) {
      const ev = list[i]
      if (ev?.type === 'tool/call' && typeof ev.data?.callId === 'string' && missingCallIds.has(ev.data.callId)) {
        extraIndices.push(i)
        missingCallIds.delete(ev.data.callId)
      }
    }
    extraIndices.sort((a, b) => a - b)
  }
  const out = []
  const included = new Set()
  if (reserveAnchor === 1) {
    out.push(list[anchorIdx])
    included.add(anchorIdx)
  }
  for (const idx of extraIndices) {
    if (!included.has(idx)) {
      out.push(list[idx])
      included.add(idx)
    }
  }
  for (let i = tailStart; i < list.length; i += 1) {
    out.push(list[i])
  }
  let droppedHumanMessages = 0
  for (let i = 0; i < tailStart; i += 1) {
    if (included.has(i)) continue
    if (list[i]?.type === 'user/message' && list[i]?.data?.source?.kind === 'user') {
      droppedHumanMessages += 1
    }
  }
  return {
    events: out,
    overflow: true,
    droppedEvents: Math.max(0, list.length - out.length),
    droppedHumanMessages,
    missingCallBackfills: missingCallIds.size,
  }
}

/** compact 模式下早期只读工具调用参数最多保留的字节。 */
const COMPACT_TOOL_ARGS_BYTES = 400

/** 省略标记。 */
export const OMITTED_MARKER = '[…earlier messages omitted to fit the advisor context window…]'

/**
 * 运行时事件来源（不是人工指令，但顾问必须看得见）。
 *
 * 依据两份证据确定：
 * 1. DSH 的 `MessageSourceMap` 类型声明；
 * 2. 本机 2218 份真实会话日志（401728 条事件）的 `user/message` 事件分布——
 *    共 23 种来源：`user`(3453)、`time-context`(2954)、`runtime-context`(2249)、
 *    `dsh-mnemon`(2146)、`agent-instructions`(1711)、`skill-catalog`(1048)、
 *    `dsh-ops:step-tail`(359)、`tool-jobs`(203)、`model-selection`(112)、
 *    `plugin:consult-advisor`(55)、`subagent-settled`(37)、`agent-message`(25)、
 *    `user-approval`(22)、`compact-checkpoint`(19)、`repeat-tool-reminder`(10)、
 *    `ptc-mode`(10)、`working-directory`(9)、`cc-safety-net`(9)、`goal`(7)、
 *    `plugin:agy-link`(5)、`tool-goal`(2)、`action-cards`(2)、`agent-teams`(1)。
 *
 * 旧实现保留了 `user`（人工输入），并在过滤前单独处理了 `plugin:consult-advisor`
 * （顾问自己的注入），**其余 21 种来源全部被丢掉**。
 *
 * 现在放行其中**会改变这一轮性质**的 10 类：
 * - `tool-jobs`：后台作业完成通知（实机原文：“background job pwsh-… finished
 *   [status: completed, exit code: 0]. Read its output with job_output.”）——
 *   旧实现把它整条丢掉，顾问因此「看不到后台任务的状态」；
 * - `schedule`：定时唤醒（DSH `dsh-schedule` 用 `source:{kind:'schedule'}` 注入）；
 * - `subagent-settled` / `agent-message` / `team-message` / `agent-teams`：后台代理与团队消息；
 * - `goal` / `tool-goal`：目标轮次与目标受阻通知（当前任务的权威口径）；
 * - `webhook` / `user-question-reply`：外部推送与用户回话。
 *
 * 其余（时间快照、运行时上下文、记忆快照、指令目录、重复工具提醒等）是每轮都会
 * 出现的系统噪声，放进转录只会挤占预算。
 *
 * 这些消息进转录时带 `[runtime notice · <kind>]` 标记，并且**绝不计入
 * `userMessages`**：`requireOwnerSource` 的语义是「这条会话里真的有主人」，
 * 调度唤醒、后台作业通知都不是主人。
 */
const RUNTIME_NOTICE_KINDS = new Set([
  'schedule',
  'webhook',
  'tool-jobs',
  'team-message',
  'agent-teams',
  'subagent-settled',
  'agent-message',
  'goal',
  'tool-goal',
  'user-question-reply',
])

/**
 * 判断一条消息是不是**人工指令**。
 *
 * 只认 `role: 'user'` 且没有被显式标成非人工的消息；运行时通知走 `role: 'notice'`，
 * 天然不满足这个条件。
 * @param {object} message 消息。
 * @returns {boolean} 是否人工指令。
 */
export function isHumanMessage(message) {
  return message?.role === 'user' && message?.human !== false
}

/**
 * 把内容块数组压成纯文本；图片保留为可转发的块。
 * @param {readonly object[]} blocks 内容块。
 * @param {ReadonlySet<number>} [offloadedIndexes] 宿主 `image/offload` 已移出的图片序号。
 * @returns {{text: string, images: object[], offloadedImages?: number}} 文本与图片块。
 */
export function splitBlocks(blocks, offloadedIndexes) {
  if (!Array.isArray(blocks)) return { text: '', images: [] }
  const parts = []
  const images = []
  let offloadedImages = 0
  let imageIndex = 0
  for (const block of blocks) {
    if (block === null || typeof block !== 'object') continue
    if (block.type === 'text' && typeof block.text === 'string') {
      if (block.text.length > 0) parts.push(block.text)
      continue
    }
    if (block.type === 'image') {
      // 宿主的 `image/offload` 决定哪些旧图片不再进入模型请求。顾问看到同一份可见图片，
      // 才能让“缺图”提示与宿主一致，也避免重新发送宿主已经移出的图片后触发路由拒收。
      const offloaded = block.offloaded === true || offloadedIndexes?.has(imageIndex) === true
      imageIndex += 1
      if (!offloaded) {
        const clean = sanitizeImageBlock(block)
        if (clean !== null) images.push(clean)
        parts.push('[image]')
      } else {
        parts.push('[image (offloaded)]')
        offloadedImages += 1
      }
      continue
    }
    if (block.type === 'file') {
      parts.push('[file attachment]')
      continue
    }
  }
  return { text: parts.join('\n'), images, ...(offloadedImages ? { offloadedImages } : {}) }
}

/**
 * 按 UTF-8 字节截断单条消息，保留头部（O(1) UTF-8 边界对齐）。
 * @param {string} text 文本。
 * @param {number} maxBytes 上限。
 * @returns {{text: string, truncated: boolean}} 结果。
 */
export function clip(text, maxBytes = MAX_MESSAGE_BYTES) {
  const cut = cutToBytes(text, maxBytes)
  if (!cut.truncated) return { text: cut.text, truncated: false }
  return { text: `${cut.text}\n[…truncated…]`, truncated: true }
}

/**
 * 按单条消息字节上限裁剪正文（供共享外发管线在脱敏完成后执行，避免脱敏前截断切碎凭据）。
 * @param {string} text 已脱敏的消息正文。
 * @param {number} [maxBytes=MAX_MESSAGE_BYTES] 字节上限。
 * @returns {string} 裁剪后的正文。
 */
export function clipMessageText(text, maxBytes = MAX_MESSAGE_BYTES) {
  return clip(text, maxBytes).text
}

/**
 * 尝试把 `tool/call` 的调用参数解析为非空结构化对象/数组；裸字符串或空对象返回 `undefined`。
 * 供外发管线在序列化前按字段名与未转义字符串值执行脱敏与凭据扫描。
 * @param {unknown} rawArgs 原始 arguments 字段。
 * @returns {unknown} 结构化对象/数组或 undefined。
 */
export function parseToolArgs(rawArgs) {
  if (rawArgs === undefined || rawArgs === null) return undefined
  if (typeof rawArgs === 'string') {
    const trimmed = rawArgs.trim()
    if (trimmed === '' || trimmed === '{}') return undefined
    try {
      const parsed = JSON.parse(trimmed)
      if (parsed !== null && typeof parsed === 'object') {
        if (!Array.isArray(parsed) && Object.keys(parsed).length === 0) return undefined
        return parsed
      }
    } catch {
      return undefined
    }
    return undefined
  }
  if (typeof rawArgs === 'object') {
    if (!Array.isArray(rawArgs) && Object.keys(rawArgs).length === 0) return undefined
    return rawArgs
  }
  return undefined
}

function jsonArgReplacer(_key, value) {
  return typeof value === 'bigint' ? value.toString() : value
}

/**
 * 把 `tool/call` 的调用参数归一化为紧凑文本；空对象 `{}` 或空值返回空串。
 * @param {unknown} rawArgs 原始 arguments 字段。
 * @param {number} [maxBytes=MAX_TOOL_ARGS_BYTES] 最大字节数。
 * @returns {string} 紧凑参数文本。
 */
export function formatToolArgs(rawArgs, maxBytes = MAX_TOOL_ARGS_BYTES) {
  return formatToolArgsWithMeta(rawArgs, maxBytes).text
}

/** 使用裁剪器的真实结果；参数原文也可能包含字面量 [truncated]。 */
export function formatToolArgsWithMeta(rawArgs, maxBytes = MAX_TOOL_ARGS_BYTES) {
  const cut = cutToBytes(normalizeToolArgs(rawArgs), maxBytes)
  return { text: cut.truncated ? `${cut.text}…[truncated]` : cut.text, truncated: cut.truncated }
}

function normalizeToolArgs(rawArgs) {
  if (rawArgs === undefined || rawArgs === null) return ''
  let normalized = ''
  if (typeof rawArgs === 'string') {
    const trimmed = rawArgs.trim()
    if (trimmed === '' || trimmed === '{}') return ''
    try {
      const parsed = JSON.parse(trimmed)
      if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) && Object.keys(parsed).length === 0) {
        return ''
      }
      normalized = JSON.stringify(parsed, jsonArgReplacer)
    } catch {
      normalized = trimmed
    }
  } else if (typeof rawArgs === 'object') {
    if (!Array.isArray(rawArgs) && Object.keys(rawArgs).length === 0) return ''
    try {
      // 先快照为纯数据，丢弃自有/继承 toJSON 与函数叶子，禁止序列化钩子执行并重生秘密。
      const plain = snapshotStructuredArgs(rawArgs)
      if (plain === null || plain === undefined) return ''
      if (typeof plain === 'object' && !Array.isArray(plain) && Object.keys(plain).length === 0) return ''
      normalized = JSON.stringify(plain, jsonArgReplacer)
    } catch {
      return ''
    }
  } else {
    normalized = String(rawArgs).trim()
  }
  return normalized === '{}' ? '' : normalized
}

/**
 * 拆包桥接工具外壳（例如 `dsh-agy-link` 会把主模型的所有工具调用包成 `name: 'agy_tool'`，
 * 真实工具名与入参放在 `arguments.tool` 与 `arguments.input` 里）。
 * 不拆包会导致证据包在 full 档漏排除 `consult_advisor` 历史建议、工作量与工具分类也全部失真。
 * @param {unknown} name 原始工具名。
 * @param {unknown} rawArgs 原始调用参数。
 * @param {Record<string, unknown>|undefined} [parsedArgs] 已解析的参数对象（可选）。
 * @returns {{name: string, args: unknown}} 真实工具名与真实入参。
 */
export function unwrapToolCall(name, rawArgs, parsedArgs) {
  const baseName = typeof name === 'string' && name.trim() !== '' ? name.trim() : 'tool'
  if (baseName !== 'agy_tool') return { name: baseName, args: rawArgs }
  const data = parsedArgs !== undefined ? parsedArgs : parseToolArgs(rawArgs)
  if (data !== null && typeof data === 'object' && !Array.isArray(data) && typeof data.tool === 'string' && data.tool.trim() !== '') {
    return {
      name: data.tool.trim(),
      args: data.input !== undefined ? data.input : rawArgs,
    }
  }
  return { name: baseName, args: rawArgs }
}

/** 识别零实质建议的残缺终审本地状态通知（只留给用户看，不再外发给外部顾问）。 */
function isPartialSilentNoticeText(text) {
  if (!text.includes('without substantive findings from the advisor')) return false
  const open = text.indexOf('<advice>')
  const close = text.lastIndexOf('</advice>')
  if (open === -1 || close <= open) return true
  const body = text.slice(open + '<advice>'.length, close).trim()
  return /^\[Partial review:[^\r\n]+\]$/.test(body)
}

/**
 * 从会话事件重建完整对话。
 *
 * 顺序与角色对齐宿主真实历史：用户消息、助手正文、工具调用参数与工具结果。
 * 推理、系统提示、压缩摘要不进入对话。
 * @param {readonly {type: string, seq: number, data: any}[]} events 会话事件（按 seq 递增）。
 * @returns {{messages: object[], userMessages: string[], toolResultCount: number, replacements: {originalSeq: number, replacerSeq?: number}[], offloads: {targetSeq: number, offloadSeq: number}[]}} 重建结果。
 */
export function buildConversation(events) {
  const messages = []
  const userMessages = []
  let toolResultCount = 0
  // 宿主改写旧内容的记录：谁被哪条更晚的事件替换、哪条消息的图片被哪条事件移出。
  // 调用方据此判断已冻结的转录是否过期（只看冻结点之后才发生的改写）。
  const replacements = []
  const offloads = []
  if (!Array.isArray(events)) return { messages, userMessages, toolResultCount, replacements, offloads }

  // 工具调用名与调用参数按 callId 索引，配对到对应的 tool/result；
  // 同时识别 DSH compaction/prune 与 surfaceOp.replace（含 startSeq/endSeq 与 range.fromSeq/toSeq）
  // 以及无 linkage 仅 shadowedSeqs 的替换链，用区间数组 O(ranges) 匹配避免无界循环 DoS。
  const callMeta = new Map()
  const shadowedSeqs = new Set()
  const shadowedRanges = []
  const replacedToolResultSeqs = new Set()
  const replacerSeqByOriginal = new Map()
  const replacedRanges = []
  const toolResultEventsByCall = new Map()
  const offloadedImageIndexes = new Map()
  for (const event of events) {
    if (event.type === 'image/offload' && Array.isArray(event.data?.targets)) {
      for (const target of event.data.targets) {
        if (!Number.isSafeInteger(target?.seq) || !Array.isArray(target.imageIndexes)) continue
        if (Number.isSafeInteger(event.seq)) offloads.push({ targetSeq: target.seq, offloadSeq: event.seq })
        let indexes = offloadedImageIndexes.get(target.seq)
        if (indexes === undefined) {
          indexes = new Set()
          offloadedImageIndexes.set(target.seq, indexes)
        }
        for (const index of target.imageIndexes) {
          if (Number.isSafeInteger(index) && index >= 0) indexes.add(index)
        }
      }
      continue
    }
    if (event.type === 'tool/call' && typeof event.data?.callId === 'string') {
      const rawArgs = event.data.arguments ?? event.data.args ?? event.data.input
      const args = formatToolArgs(rawArgs)
      const argsData = parseToolArgs(rawArgs)
      const trimmedRawArgs = argsData === undefined && typeof rawArgs === 'string' ? rawArgs.trim() : ''
      const rawArgsText = trimmedRawArgs.length > 0 && trimmedRawArgs !== '{}' ? trimmedRawArgs : undefined
      const effective = unwrapToolCall(event.data.name, rawArgs, argsData)
      callMeta.set(event.data.callId, {
        name: effective.name,
        args,
        argsData,
        rawArgsText,
      })
    } else if (event.type === 'compaction/prune') {
      if (Array.isArray(event.data?.shadowedSeqs)) {
        for (const seq of event.data.shadowedSeqs) {
          if (Number.isSafeInteger(seq)) shadowedSeqs.add(seq)
        }
      }
      const sr = extractShadowedRange(event.data)
      if (sr !== undefined) shadowedRanges.push(sr)
    } else if (event.type === 'tool/result') {
      const cid = event.data?.message?.source?.callId
      if (typeof cid === 'string' && cid !== '') {
        let list = toolResultEventsByCall.get(cid)
        if (!list) {
          list = []
          toolResultEventsByCall.set(cid, list)
        }
        list.push(event)
      }
      if (event.surfaceOp !== null && typeof event.surfaceOp === 'object' && event.surfaceOp.op === 'replace') {
        if (Array.isArray(event.sourceEventSeqs)) {
          for (const seq of event.sourceEventSeqs) {
            if (Number.isSafeInteger(seq)) {
              replacedToolResultSeqs.add(seq)
              if (Number.isSafeInteger(event.seq)) replacerSeqByOriginal.set(seq, event.seq)
            }
          }
        }
        const range = extractReplaceRange(event.surfaceOp)
        if (range !== undefined) replacedRanges.push({ ...range, replacerEvent: event })
      }
    }
  }

  // 无 linkage（缺 surfaceOp.replace / sourceEventSeqs）兜底：若同 callId 存在已被 compaction/prune 遮蔽的原件，
  // 且后面出现含修剪标记的新 tool/result，则跳过旧原件并把新结果关联到原 seq。
  const shadowedReplacementOriginalByEvent = new WeakMap()
  const markerTrimmed = HOST_PRUNE_MARKER.trim()
  for (const list of toolResultEventsByCall.values()) {
    if (list.length < 2) continue
    let lastShadowedOrigSeq
    for (const ev of list) {
      const isReplace = ev.surfaceOp !== null && typeof ev.surfaceOp === 'object' && ev.surfaceOp.op === 'replace'
      const seq = ev.seq
      const isShadowed = Number.isSafeInteger(seq) && (shadowedSeqs.has(seq) || isSeqInRanges(seq, shadowedRanges))
      if (!isReplace && isShadowed) {
        lastShadowedOrigSeq = seq
      } else if (!isReplace && lastShadowedOrigSeq !== undefined && extractToolResultText(ev).includes(markerTrimmed)) {
        replacedToolResultSeqs.add(lastShadowedOrigSeq)
        if (Number.isSafeInteger(ev.seq)) replacerSeqByOriginal.set(lastShadowedOrigSeq, ev.seq)
        shadowedReplacementOriginalByEvent.set(ev, lastShadowedOrigSeq)
      }
    }
  }

  for (const event of events) {
    if (event.type === 'user/message') {
      const message = event.data
      const kind = message?.source?.kind
      if (kind === 'plugin:consult-advisor') {
        // 失败状态行（outcome=failed / <failure> / [Advisor patrol failed]）与零建议残缺通知只留本地给用户看，
        // 绝不再重发给外部顾问。
        if (message?.source?.outcome === 'failed') continue
        const { text } = splitBlocks(message.content)
        const trimmed = text.trim()
        if (trimmed.length > 0) {
          if (trimmed.startsWith('[Advisor patrol failed') || /<failure\b/i.test(trimmed)) {
            continue
          }
          if (message?.source?.outcome === 'partial' && isPartialSilentNoticeText(trimmed)) {
            continue
          }
          // 交付前审阅的建议用 <advisor-review> 标签包住（上游同款）：顾问看到自己
          // 之前的建议时，要能把它与「用户真话」分开。
          const isReview = trimmed.startsWith(ADVISOR_REVIEW_OPENING_TAG)
          const clipped = clip(text)
          messages.push({
            role: 'tool',
            name: isReview ? 'advisor_review' : 'consult_advisor',
            sourceSeq: event.seq,
            content: clipped.text,
            ...(clipped.truncated ? { rawContent: text } : {}),
            isError: false,
          })
        }
        continue
      }
      if (kind !== 'user') {
        if (!RUNTIME_NOTICE_KINDS.has(kind)) continue
        // 运行时事件：进转录，但带明确的角色标记，且不算人工指令。
        const { text } = splitBlocks(message.content)
        if (text.trim().length === 0) continue
        const clipped = clip(text)
          messages.push({
            role: 'notice',
            name: kind,
            sourceSeq: event.seq,
            content: `[runtime notice · ${kind}]\n${clipped.text}`,
          ...(clipped.truncated ? { rawContent: `[runtime notice · ${kind}]\n${text}` } : {}),
          isError: false,
        })
        continue
      }
      const { text, images, offloadedImages } = splitBlocks(message.content, offloadedImageIndexes.get(event.seq))
      if (text.trim().length === 0 && images.length === 0) continue
      const clipped = clip(text)
      userMessages.push(clipped.text)
      messages.push({
        role: 'user',
        sourceSeq: event.seq,
        content: clipped.text,
        ...(clipped.truncated ? { rawContent: text } : {}),
        human: true,
        ...(offloadedImages ? { offloadedImages } : {}),
        ...(images.length > 0 ? { images } : {}),
      })
      continue
    }
    if (event.type === 'assistant/message') {
      const message = event.data?.message
      const { text } = splitBlocks(message?.content)
      if (text.trim().length === 0) continue
      const clipped = clip(text)
      messages.push({
        role: 'assistant',
        sourceSeq: event.seq,
        content: clipped.text,
        ...(clipped.truncated ? { rawContent: text } : {}),
      })
      continue
    }
    if (event.type === 'tool/result') {
      const replacedByRange = Number.isSafeInteger(event.seq) && replacedRanges.find(r => (
        r.replacerEvent !== event
        && (!Number.isSafeInteger(r.replacerEvent?.seq) || event.seq < r.replacerEvent.seq)
        && event.seq >= r.start
        && event.seq <= r.end
      ))
      if ((Number.isSafeInteger(event.seq) && replacedToolResultSeqs.has(event.seq)) || replacedByRange) {
        // 旧结果已被宿主修剪或替换：记下它的 seq，调用方据此判断已冻结的转录是否过期。
        if (Number.isSafeInteger(event.seq)) {
          const replacerSeq = replacedByRange ? replacedByRange.replacerEvent?.seq : replacerSeqByOriginal.get(event.seq)
          replacements.push({ originalSeq: event.seq, ...(Number.isSafeInteger(replacerSeq) ? { replacerSeq } : {}) })
        }
        continue
      }
      const message = event.data?.message
      const callId = message?.source?.callId
      const sourceKind = message?.source?.kind
      // DSH 的 `ToolMessageSource` 恒为 `{ kind: 'tool', callId }`——原生工具、MCP 工具、
      // 任务板与定时器工具的结果都是这一种，所以这里不是过滤盲区。
      // 宽容分支只兜住「没有 source 但 callId 能对上已登记调用」的历史形态。
      if (sourceKind !== 'tool' && !(sourceKind === undefined && callMeta.has(callId))) continue
      const meta = callMeta.get(callId)
      const callArgsMissing = typeof callId === 'string' && callId !== '' && meta === undefined
      const name = meta?.name ?? 'tool'
      const args = meta?.args ?? ''
      const argsData = meta?.argsData
      const rawArgsText = meta?.rawArgsText
      const { text, images, offloadedImages } = splitBlocks(message.content, offloadedImageIndexes.get(event.seq))
      if (text.trim().length === 0 && images.length === 0 && args.length === 0 && rawArgsText === undefined) continue
      toolResultCount += 1
      const clipped = clip(text)
      const fallbackShadowedOrig = shadowedReplacementOriginalByEvent.get(event)
      const hostCompacted = isHostPrunedToolResultEvent(event, shadowedSeqs, {
        replacesShadowedSeq: fallbackShadowedOrig !== undefined,
      })
      const originalSeq = hostCompacted
        ? extractReplacedSourceSeq(event, fallbackShadowedOrig)
        : undefined
      messages.push({
        role: 'tool',
        name,
        sourceSeq: event.seq,
        ...(args.length > 0 ? { args } : {}),
        ...(argsData !== undefined ? { argsData } : {}),
        ...(rawArgsText !== undefined ? { rawArgsText } : {}),
        ...(callArgsMissing ? { callArgsMissing: true } : {}),
        ...(hostCompacted ? {
          hostVisibility: 'compacted',
          ...(originalSeq !== undefined ? { originalSeq } : {}),
          ...(Number.isSafeInteger(event.seq) ? { replacementSeq: event.seq } : {}),
        } : {}),
        content: clipped.text,
        ...(clipped.truncated ? { rawContent: text } : {}),
        isError: message.isError === true,
        ...(offloadedImages ? { offloadedImages } : {}),
        ...(images.length > 0 ? { images } : {}),
      })
    }
  }
  return { messages, userMessages, toolResultCount, replacements, offloads }
}

function messageCost(message) {
  const contentBytes = Buffer.byteLength(String(message?.content ?? ''), 'utf8')
  const argsBytes = typeof message?.args === 'string' && message.args.length > 0
    ? Buffer.byteLength(message.args, 'utf8') + 16
    : 0
  return contentBytes + argsBytes + 64
}

/**
 * 把一条消息压到给定字节预算内（正文截断，参数原样保留）。
 * @param {object} message 消息。
 * @param {number} allowedBytes 允许的总字节。
 * @returns {object} 压短后的消息。
 */
function clipMessageToBudget(message, allowedBytes) {
  const argsBytes = typeof message?.args === 'string' && message.args.length > 0
    ? Buffer.byteLength(message.args, 'utf8') + 16
    : 0
  const room = Math.max(allowedBytes - 64 - argsBytes - 128, 0)
  const cut = clip(String(message?.content ?? ''), room)
  return cut.truncated ? { ...message, content: cut.text, clipped: true } : message
}

/**
 * 按顾问上下文窗口裁剪对话。
 *
 * 双锚点：**首条人工指令**（原始任务）与**最近一条人工指令**（最新诉求）。
 * 只锚首条会让几十轮前的旧诉求否决当前交付——实机表现是：会话从「P0 真机验收」
 * 推进到「P1 评测闭环」后，收尾审阅仍引用最开头保留的 P0 提示要求不得仅以 P1 结案。
 *
 * 预算分配顺序：**先给锚点预留**，剩下的再从尾部往前装；不够时按
 * 「保留最新指令 > 保留原始任务」的顺序降级，最后才截短锚点正文，绝不突破预算。
 * 输出保持原始顺序，缺口处插入省略标记。
 * @param {object[]} messages 完整对话。
 * @param {number} maxBytes 字节预算。
 * @returns {{messages: object[], omitted: number, truncated: boolean, images: object[]}} 裁剪结果。
 */
export function trimConversation(messages, maxBytes) {
  if (!Array.isArray(messages) || messages.length === 0) {
    return { messages: [], omitted: 0, truncated: false, images: [] }
  }
  const collectImages = list => list.flatMap(message => (Array.isArray(message.images) ? message.images : []))
  const size = list => list.reduce((sum, message) => sum + messageCost(message), 0)
  if (size(messages) <= maxBytes) return { messages, omitted: 0, truncated: false, images: collectImages(messages) }

  const markerBytes = Buffer.byteLength(OMITTED_MARKER, 'utf8') + 64
  // 最多三处缺口：锚点之前、两个锚点之间、锚点之后。
  const markerReserve = markerBytes * 3

  const humanIndices = []
  for (let i = 0; i < messages.length; i += 1) {
    if (isHumanMessage(messages[i])) humanIndices.push(i)
  }
  const firstHuman = humanIndices.length > 0 ? humanIndices[0] : -1
  const lastHuman = humanIndices.length > 1 ? humanIndices[humanIndices.length - 1] : firstHuman

  // 锚点降级：预算不够时先丢最老的（原始任务），保最新指令。
  let anchorIndexes = []
  if (firstHuman >= 0) anchorIndexes.push(firstHuman)
  if (lastHuman >= 0 && lastHuman !== firstHuman) anchorIndexes.push(lastHuman)
  while (anchorIndexes.length > 1 && size(anchorIndexes.map(i => messages[i])) + markerReserve > maxBytes) {
    anchorIndexes.shift()
  }
  let anchorMessages = anchorIndexes.map(i => messages[i])
  if (anchorIndexes.length === 1 && size(anchorMessages) + markerBytes * 2 > maxBytes) {
    anchorMessages = [clipMessageToBudget(messages[anchorIndexes[0]], maxBytes - markerBytes * 2)]
  }
  const anchorCost = size(anchorMessages)

  // 剩下的预算从尾部往前装最近的消息（锚点本身已经在固定位，不再重复装）。
  const anchorSet = new Set(anchorIndexes)
  const tail = []
  let used = 0
  const tailBudget = Math.max(maxBytes - anchorCost - markerReserve, 0)
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (anchorSet.has(i)) continue
    const cost = messageCost(messages[i])
    if (used + cost > tailBudget) break
    tail.unshift(i)
    used += cost
  }

  const kept = new Set([...anchorIndexes, ...tail])
  const result = []
  let gap = 0
  for (let i = 0; i < messages.length; i += 1) {
    if (kept.has(i)) {
      if (gap > 0) {
        result.push({ role: 'user', content: OMITTED_MARKER })
        gap = 0
      }
      const anchorSlot = anchorIndexes.indexOf(i)
      result.push(anchorSlot >= 0 ? anchorMessages[anchorSlot] : messages[i])
      continue
    }
    gap += 1
  }
  if (gap > 0) result.push({ role: 'user', content: OMITTED_MARKER })

  const omitted = messages.length - kept.size
  return {
    messages: result,
    omitted,
    truncated: omitted > 0 || anchorMessages.some((message, i) => message !== messages[anchorIndexes[i]]),
    images: collectImages(result),
  }
}

/**
 * 压缩模式下**完整保留**的工具结果。
 *
 * 两类：
 * 1. 文件与命令类（写文件、跑命令）——改动本身就是审阅对象。
 * 2. **控制/状态类**——任务板、定时器、协作团队、子代理、待办清单、问答、后台作业与
 *    终端读取。这类工具的返回值是「事情排到哪儿了」的唯一证据。
 *
 * 依据（本机真实日志按 callId 配对 `tool/call` 与 `tool/result`，2218 个会话 / 60505 条
 * 配对结果，命令见交接记录）：
 * - 任务板与定时器类返回体确实远超 1200 字节的预览阈值：`task_board_get` 18/18 条超阈
 *   （中位 3604B，最大 18550B）、`task_board_manage` 2/2（8230B）、`schedule_create` 2/3
 *   （中位 1784B）、`agent_teams_claim_task` 1/1（3419B）、`task_board_update` 1/1（3437B）；
 * - 后台作业输出同样超阈：`job_output` 6 条中 3 条超阈（最大 12101B），`terminal_read`
 *   38 条中 5 条超阈；
 * - 这类结果被截成 1200 字节预览后，顾问看到的就是残缺 JSON——实机表现是审阅模型反复说
 *   「看不到任务状态与调度确认」，并要求主模型撤回已经真实读到的状态。
 *
 * 未列入的 `consult_advisor`（自身建议，262 条里 196 条超阈）**有意**仍走压缩：
 * 建议正文被截短的影响远小于状态丢失，而保留全文会显著推高顾问侧的 token 成本。
 */
const COMPACT_TOOL_KEEP = new Set([
  'write', 'edit', 'apply_patch', 'patch', 'bash', 'pwsh', 'shell', 'terminal', 'run_command', 'write_file', 'edit_file',
  // 任务板
  'task_board_create', 'task_board_get', 'task_board_list', 'task_board_run', 'task_board_schedule',
  'task_board_update', 'task_board_manage', 'task_board_set_parent',
  // 定时器
  'schedule_create', 'schedule_edit', 'schedule_list', 'schedule_view',
  // 协作团队
  'agent_teams_create', 'agent_teams_approve', 'agent_teams_edit_plan', 'agent_teams_add_member',
  'agent_teams_remove_member', 'agent_teams_create_task', 'agent_teams_reassign_task',
  'agent_teams_claim_task', 'agent_teams_update_task', 'agent_teams_amend_task',
  'agent_teams_send_message', 'agent_teams_status', 'agent_teams_resume', 'agent_teams_delete',
  // 其它状态面
  'todo_write', 'ask_user_question', 'wait_agent', 'job_output', 'job_list',
  'terminal_read',
  'subagent', 'subagent_fork', 'workflow', 'ralph',
  'remote_create_session', 'remote_send_message', 'remote_read_session', 'remote_wait_sessions',
])

/**
 * compact 模式下完整保留的工具名集合（导出给回归测试与离线分析用）。
 * @type {Set<string>}
 */
export { COMPACT_TOOL_KEEP }
const COMPACT_READ_PREVIEW_BYTES = 1200

/**
 * 精简模式上下文压缩（参考 consult-llm 的增量聚焦思路）：
 * 保留全部用户消息、助手正文、失败与变更/命令类工具结果，以及最近 2 条工具结果；
 * 更早的只读类大段文件输出压缩为简短预览，同时保留调用参数摘要（路径/关键词等诊断线索）。
 * @param {object[]} messages 完整对话。
 * @returns {object[]} 压缩后的对话。
 */
export function compactConversation(messages) {
  if (!Array.isArray(messages) || messages.length === 0) return []
  const toolIndices = []
  for (let i = 0; i < messages.length; i += 1) {
    if (messages[i]?.role === 'tool') toolIndices.push(i)
  }
  const recentTools = new Set(toolIndices.slice(-2))
  return messages.map((message, index) => {
    if (message?.role !== 'tool') return message
    if (message.isError === true || recentTools.has(index)) return message
    const toolName = String(message.name ?? '').toLowerCase()
    if (COMPACT_TOOL_KEEP.has(toolName)) return message
    const raw = String(message.content ?? '')
    const rawArgs = typeof message.args === 'string' ? message.args : ''
    const needsCompactArgs = rawArgs.length > 0 && Buffer.byteLength(rawArgs, 'utf8') > COMPACT_TOOL_ARGS_BYTES
    const compactArgs = needsCompactArgs
      ? `${cutToBytes(rawArgs, COMPACT_TOOL_ARGS_BYTES).text}…[truncated]`
      : rawArgs
    const argsCap = needsCompactArgs ? { argsMaxBytes: COMPACT_TOOL_ARGS_BYTES } : {}
    if (Buffer.byteLength(raw, 'utf8') <= COMPACT_READ_PREVIEW_BYTES) {
      return needsCompactArgs ? { ...message, args: compactArgs, ...argsCap, compacted: true } : message
    }
    const preview = clip(raw, COMPACT_READ_PREVIEW_BYTES).text
    return {
      ...message,
      compacted: true,
      ...(compactArgs.length > 0 ? { args: compactArgs, ...argsCap } : {}),
      content: `${preview}\n[earlier ${message.name ?? 'tool'} output compacted]`,
    }
  })
}
