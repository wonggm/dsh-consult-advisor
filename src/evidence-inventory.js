/**
 * 证据清单、去重与动态预算分配（P0 + P1 核心引擎，纯函数）。
 *
 * 设计原则：
 * 1. 先固定分母，再裁剪：在预算分配前冻结本次任务的证据清单（含每项必要性、可用性、
 *    脱敏后字节长度与进程内校验值），严禁把放不下的必要项移出分母。
 * 2. 四级分类确定性完成：只看消息角色、位置、工具类型与失败状态，不靠主观猜测：
 *    - `required_task`：首条/最新人工指令、中间用户纠正、audit 任务/请求证据；
 *    - `required_evidence`：本轮关键改动/命令/失败/验证结果、最近工具结果与最新助手答复、audit 全部入选证据；
 *    - `relevant_background`：较早助手结论、运行时通知、非重复早期上下文；
 *    - `optional_history`：相同内容的重复只读工具输出、早期只读大日志与历史顾问意见。
 * 3. 单条限制转为软预算参考（64 KB 参数 / 128 KB 正文）：总预算充足时借用剩余空间完整发送；
 *    竞争时先给其他必要项留位，通过注水法（water-filling）均衡分配，绝不让一条大项把更早的小项整批挤掉。
 * 4. 覆盖范围与审阅结论分开记录：空清单与未知分母（事件溢出）均绝不显示 100%。
 */

import { createHash } from 'node:crypto'

import {
  COMPACT_TOOL_KEEP,
  OMITTED_MARKER,
  clip,
  formatToolArgsWithMeta,
  isHumanMessage,
} from './conversation.js'
import { SOFT_MESSAGE_BYTES, SOFT_TOOL_ARGS_BYTES } from './context-budget.js'
import { READONLY_TOOLS } from './delivery.js'
import { cutToBytes } from './redaction.js'

/** 覆盖状态固定枚举。 */
export const COVERAGE_STATUSES = Object.freeze([
  'complete',
  'compacted',
  'chunked_complete',
  'partial',
])

/** 允许落盘与结果透传的覆盖缺口固定枚举（不含自由正文与动态工具名）。 */
export const COVERAGE_GAPS = Object.freeze([
  'source_overflow',
  'source_clipped',
  'scan_cap',
  'message_clip',
  'args_clip',
  'budget_trim',
  'edited_clip',
  'user_edited',
  'privacy_summary',
  'images_missing',
  'missing_chunks',
  'synthesis_condensed',
  'synthesis_truncated',
  'insufficient_capacity',
  'batch_budget_insufficient', // 仅兼容历史日志；新计划通过 batchSkipReason 解释跳批。
])

/** 证据必要性级别。 */
export const EVIDENCE_LEVELS = Object.freeze([
  'required_task',
  'required_evidence',
  'relevant_background',
  'optional_history',
])

/** compact 模式下早期只读工具正文预览上限（字节）。 */
const COMPACT_READ_PREVIEW_BYTES = 1200

/** compact 模式下早期只读工具参数预览上限（字节）。 */
const COMPACT_TOOL_ARGS_BYTES = 400

/** 每条消息在转录中的固定 framing 开销估算（字节）。 */
const MESSAGE_FRAMING_BYTES = 64

/** 带 Args 行时的额外 framing 开销（字节）。 */
const ARGS_FRAMING_BYTES = 16

/** 单条必需项被裁剪时的最小可用载荷下限（字节）。 */
const MIN_REQUIRED_BODY_BYTES = 128

/** 最新人工消息之前保留在必要集中的有界最近历史工具条数（防短跟进漏审刚完成的变更/部署，同时避免历史长链撑爆分母）。 */
const RECENT_HISTORY_REQUIRED_LIMIT = 3

/** 单条借用剩余预算的硬天花板（512 KiB，防止调大 maxConversationBytes 后单项膨胀到 ~1 MiB）。 */
export const HARD_MAX_SINGLE_ITEM_BYTES = 524_288

/** 明确确认为只读且无副作用的工具名集合（复用 delivery.js 单一数据源）；未列入的未知工具默认按必要证据处理。 */
export const KNOWN_READONLY_TOOLS = READONLY_TOOLS

/** 顾问历史意见的工具名集合（属于可选历史）。 */
const PRIOR_ADVICE_TOOL_NAMES = new Set(['consult_advisor', 'advisor_review'])

function sha256Hex(text) {
  return createHash('sha256').update(String(text ?? ''), 'utf8').digest('hex')
}

export function utf8Bytes(text) {
  return typeof text === 'string' && text.length > 0 ? Buffer.byteLength(text, 'utf8') : 0
}

export function messageSerializedCost(message) {
  const contentBytes = utf8Bytes(String(message?.content ?? ''))
  const argsBytes = typeof message?.args === 'string' && message.args.length > 0
    ? utf8Bytes(message.args) + ARGS_FRAMING_BYTES
    : 0
  return contentBytes + argsBytes + MESSAGE_FRAMING_BYTES
}

function isKeepTool(message) {
  if (message?.role !== 'tool') return false
  if (message.isError === true) return true
  const toolName = String(message.name ?? '').toLowerCase()
  return COMPACT_TOOL_KEEP.has(toolName)
}

function isPriorAdviceTool(message) {
  if (message?.role !== 'tool') return false
  return PRIOR_ADVICE_TOOL_NAMES.has(String(message.name ?? '').toLowerCase())
}

function isKnownReadOnlyTool(message) {
  if (message?.role !== 'tool') return false
  return KNOWN_READONLY_TOOLS.has(String(message.name ?? '').toLowerCase())
}

function isReadOnlyOptionalCandidate(message, index, recentToolIndices) {
  if (message?.role !== 'tool') return false
  if (message.isError === true || recentToolIndices.has(index)) return false
  if (isKeepTool(message) || isPriorAdviceTool(message)) return false
  return isKnownReadOnlyTool(message)
}

/**
 * 冻结本次任务的证据清单（在预算分配与裁剪之前调用）。
 *
 * 规则：
 * - `audit` 模式下，证据包中所有条目均为必要项（任务/请求为 `required_task`，其余为 `required_evidence`），
 *   绝不混入主模型回复或做跨项合并。
 * - 非 `audit` 模式下：
 *   - 全部人工消息（首条任务、中间纠正、最新指令）均为 `required_task`；
 *   - 最新一条助手回复、最近 2 条工具结果、以及最新人工消息之后的变更/命令/失败工具结果为 `required_evidence`；
 *   - 与更晚条目完全同内容（工具名 + 参数 + 正文哈希一致）的早期只读工具输出标为 `optional_history` + `duplicateOf`
 *     （相同路径不同版本因哈希不同，绝不误合并）。
 *
 * @param {readonly object[]} sanitizedMessages 已完成隐私档位过滤、敏感检查与脱敏的完整候选消息。
 * @param {{
 *   advisorMode?: string,
 *   sourceMeta?: {overflow?: boolean, droppedEvents?: number, droppedHumanMessages?: number, missingCallBackfills?: number},
 *   privacyTier?: 'full'|'summary',
 *   tierDroppedMessages?: number,
 *   sourceSlots?: object[],
 * }} [options] 选项。
 * @returns {object} 冻结的证据清单。
 */
export function buildEvidenceInventory(sanitizedMessages, options = {}) {
  const visible = Array.isArray(sanitizedMessages) ? sanitizedMessages : []
  const list = options.sourceSlots?.map(slot => slot.visibleIndex === undefined
    ? slot : visible[slot.visibleIndex]) ?? visible
  const isAudit = options?.advisorMode === 'audit'
  const contextMode = options?.contextMode === 'compact' ? 'compact' : 'full'
  const strategy = options?.strategy ?? 'smart'
  const sourceMeta = options?.sourceMeta ?? {}

  const humanIndices = []
  const toolIndices = []
  let lastAssistantIndex = -1
  for (let i = 0; i < list.length; i += 1) {
    const msg = list[i]
    if (isHumanMessage(msg) && String(msg?.content ?? '') !== OMITTED_MARKER) {
      humanIndices.push(i)
    } else if (msg?.role === 'tool') {
      toolIndices.push(i)
    } else if (msg?.role === 'assistant') {
      lastAssistantIndex = i
    }
  }
  const firstHuman = humanIndices.length > 0 ? humanIndices[0] : -1
  const lastHuman = humanIndices.length > 0 ? humanIndices[humanIndices.length - 1] : -1
  const recentToolIndices = new Set(toolIndices.slice(-2))
  // 有界最近历史必要集：保留最新人工消息之前最近 K 条非只读/失败/未知工具，
  // 既防止 50 轮历史把分母撑爆，又防止上一轮关键 edit/deploy 在用户回一句 "continue?" 后被静默当背景省略。
  const recentHistoryRequiredIndices = new Set()
  if (!isAudit && lastHuman > 0) {
    for (let i = lastHuman - 1; i >= 0 && recentHistoryRequiredIndices.size < RECENT_HISTORY_REQUIRED_LIMIT; i -= 1) {
      const msg = list[i]
      if (msg?.role !== 'tool' || isPriorAdviceTool(msg)) continue
      if (msg.isError === true || isKeepTool(msg) || !isKnownReadOnlyTool(msg)) {
        recentHistoryRequiredIndices.add(i)
      }
    }
  }

  // 相同内容去重索引：仅对非错误、非写/命令类的只读工具按 (toolName + args + content) 精确哈希匹配，
  // 保留最晚出现的那一条，把更早的完全相同副本标为 duplicateOf；不同版本内容哈希不同，绝不误合并。
  const latestReadBySignature = new Map()
  if (!isAudit) {
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const msg = list[i]
      if (msg?.role !== 'tool' || msg.isError === true) continue
      if (isKeepTool(msg) || isPriorAdviceTool(msg) || !isKnownReadOnlyTool(msg)) continue
      const sig = sha256Hex(`${String(msg.name ?? '').toLowerCase()}\0${String(msg.args ?? '')}\0${String(msg.content ?? '')}`)
      if (!latestReadBySignature.has(sig)) {
        latestReadBySignature.set(sig, i)
      }
    }
  }

  // 预分配每条消息在本轮的稳定证据 ID（audit 沿用 pack 已有 evidenceId）。
  const assignedIds = list.map((msg, i) => (
    isAudit && typeof msg?.evidenceId === 'string' && /^E[1-9]\d{0,5}$/.test(msg.evidenceId) ? msg.evidenceId : `E${i + 1}`
  ))

  // 模型 focus 只作提问。只有明确标记的最新人工消息能点名可见背景。
  const instruction = list[lastHuman]?.human === true ? String(list[lastHuman].content ?? '') : ''
  const refs = new Set(instruction.match(/\bE[1-9]\d{0,5}\b/g) ?? [])
  let promotionsLeft = 8
  const items = []
  const excluded = []
  for (let i = 0; i < list.length; i += 1) {
    const msg = list[i]
    const id = assignedIds[i]
    const content = String(msg?.content ?? '')
    const args = typeof msg?.args === 'string' ? msg.args : ''
    const contentBytes = utf8Bytes(content)
    const argsBytes = utf8Bytes(args)
    const totalBytes = contentBytes + argsBytes
    const contentHash = sha256Hex(`${args}\0${content}`)

    let duplicateOf
    if (!isAudit && msg?.role === 'tool' && msg.isError !== true && !recentToolIndices.has(i)
      && !isKeepTool(msg) && !isPriorAdviceTool(msg) && contentBytes > 128) {
      const sig = sha256Hex(`${String(msg.name ?? '').toLowerCase()}\0${args}\0${content}`)
      const latestIdx = latestReadBySignature.get(sig)
      if (latestIdx !== undefined && latestIdx > i) {
        duplicateOf = assignedIds[latestIdx]
      }
    }

    let level = 'relevant_background'
    let priority = 50
    if (isAudit) {
      if (msg?.evidenceKind === 'task_anchor' || msg?.evidenceKind === 'user_request' || isHumanMessage(msg)) {
        level = 'required_task'
        priority = msg?.evidenceKind === 'user_request' ? 100 : 98
      } else {
        level = 'required_evidence'
        priority = 80
      }
    } else if (isHumanMessage(msg) && content !== OMITTED_MARKER) {
      level = 'required_task'
      if (i === lastHuman) priority = 100
      else if (i === firstHuman) priority = 98 // 原始任务锚点与最新指令同为双核心锚点
      else priority = 95 // 中间用户纠正按新旧优先，次于双核心锚点
    } else if (duplicateOf !== undefined) {
      level = 'optional_history'
      priority = 10
    } else if (isPriorAdviceTool(msg)) {
      level = 'optional_history'
      priority = 15
    } else if (i === lastAssistantIndex) {
      level = 'required_evidence'
      priority = 85
    } else if (msg?.role === 'tool') {
      const inCurrentTurn = lastHuman >= 0 ? i > lastHuman : true
      const knownReadOnly = isKnownReadOnlyTool(msg)
      if (inCurrentTurn && (msg.isError === true || recentToolIndices.has(i) || isKeepTool(msg))) {
        level = 'required_evidence'
        priority = msg.isError === true ? 84 : (recentToolIndices.has(i) ? 82 : 80)
      } else if (inCurrentTurn && (strategy === 'complete' || !knownReadOnly)) {
        level = 'required_evidence'
        priority = knownReadOnly ? 76 : 78
      } else if (inCurrentTurn && contextMode === 'compact') {
        level = 'optional_history'
        priority = 20
      } else if (inCurrentTurn && lastHuman >= 0) {
        level = 'relevant_background'
        priority = 65
      } else if (msg.callArgsMissing === true) {
        // 上游配对 tool/call 丢失导致工具身份不明：保留在必要集以暴露 source_clipped 缺口。
        level = 'required_evidence'
        priority = 72
      } else if (recentHistoryRequiredIndices.has(i)) {
        // 最新人工消息之前的有界最近历史关键工具（写/命令/失败/未知）：留必要集防短跟进漏审。
        level = 'required_evidence'
        priority = msg.isError === true ? 75 : 74
      } else if (msg.isError === true || isKeepTool(msg)) {
        level = 'relevant_background'
        priority = msg.isError === true ? 70 : 55
      } else if (recentToolIndices.has(i)) {
        level = 'relevant_background'
        priority = 60
      } else if (!knownReadOnly) {
        // 历史未知工具：complete 策略下保守进必要集，smart/economy 下归相关背景，避免历史长链虚撑必要分母。
        level = strategy === 'complete' ? 'required_evidence' : 'relevant_background'
        priority = strategy === 'complete' ? 72 : 52
      } else {
        level = 'optional_history'
        priority = 20
      }
    } else if (msg?.role === 'notice') {
      level = (lastHuman >= 0 && i > lastHuman) ? 'relevant_background' : 'optional_history'
      priority = (lastHuman >= 0 && i > lastHuman) ? 50 : 25
    } else {
      // 较早助手消息：保留为相关背景
      level = 'relevant_background'
      priority = 45
    }

    const hidden = options.sourceSlots !== undefined && options.sourceSlots[i].visibleIndex === undefined
    if (!hidden && level === 'relevant_background' && promotionsLeft > 0 && refs.has(id)) {
      level = 'required_evidence'
      priority = 86
      promotionsLeft--
    }
    const required = level === 'required_task' || level === 'required_evidence'
    let availability = 'complete'
    if (msg?.scanCapped === true || msg?.rawContentCapped === true || msg?.rawArgsCapped === true) {
      availability = 'scan_capped'
    } else if (msg?.sourceClipped === true || msg?.structuredArgsTruncated === true || msg?.callArgsMissing === true) {
      availability = 'source_clipped'
    }

    if (hidden) {
      excluded.push(Object.freeze({ id, level, required }))
      continue
    }
    items.push(Object.freeze({
      id,
      index: items.length,
      role: msg?.role ?? 'unknown',
      ...(typeof msg?.name === 'string' && msg.name !== '' ? { name: msg.name } : {}),
      level,
      priority,
      required,
      availability,
      contentBytes,
      argsBytes,
      totalBytes,
      contentHash,
      ...(duplicateOf !== undefined ? { duplicateOf } : {}),
    }))
  }

  const droppedEvents = Number.isSafeInteger(sourceMeta.droppedEvents) && sourceMeta.droppedEvents > 0
    ? sourceMeta.droppedEvents
    : 0
  const droppedHumanMessages = Number.isSafeInteger(sourceMeta.droppedHumanMessages) && sourceMeta.droppedHumanMessages > 0
    ? sourceMeta.droppedHumanMessages
    : 0
  const missingCallBackfills = Number.isSafeInteger(sourceMeta.missingCallBackfills) && sourceMeta.missingCallBackfills > 0
    ? sourceMeta.missingCallBackfills
    : 0
  const upstreamEventsOverflow = sourceMeta.overflow === true || droppedEvents > 0
  const unknownDenominator = upstreamEventsOverflow
  const requiredTotal = items.filter(item => item.required).length + excluded.filter(item => item.required).length
  const versionHash = sha256Hex(JSON.stringify([...items, ...excluded].map(item => [
    item.id, item.role, item.level, item.availability, item.totalBytes, item.contentHash,
  ]))).slice(0, 12)

  return Object.freeze({
    version: `inv1-${versionHash}`,
    items: Object.freeze(items),
    excluded: Object.freeze(excluded),
    requiredTotal,
    totalItems: items.length,
    emptyInventory: requiredTotal === 0,
    unknownDenominator,
    sourceGaps: Object.freeze({
      upstreamEventsOverflow,
      droppedEvents,
      droppedHumanMessages,
      missingCallBackfills,
      sourceClippedItems: items.filter(item => item.availability === 'source_clipped').length,
      scanCappedItems: items.filter(item => item.availability === 'scan_capped').length,
      requiredSourceClippedItems: items.filter(item => item.required && item.availability === 'source_clipped').length,
      requiredScanCappedItems: items.filter(item => item.required && item.availability === 'scan_capped').length,
    }),
  })
}

/**
 * 折叠单条早期只读工具输出（与 `compactConversation` 同口径，但可按需精准触发）。
 * @param {object} message 消息。
 * @param {object} [item] 对应清单条目。
 * @returns {object} 处理后的消息。
 */
function compactOptionalMessage(message, item) {
  if (message?.role !== 'tool') return message
  if (item?.duplicateOf) {
    const refText = `[duplicate of ${item.duplicateOf} (${message.name ?? 'tool'}); identical output shown later]`
    const rawArgs = typeof message.args === 'string' ? message.args : ''
    const needsCompactArgs = rawArgs.length > 0 && utf8Bytes(rawArgs) > COMPACT_TOOL_ARGS_BYTES
    const compactArgs = needsCompactArgs
      ? `${cutToBytes(rawArgs, COMPACT_TOOL_ARGS_BYTES).text}…[truncated]`
      : rawArgs
    return {
      ...message,
      compacted: true,
      deduplicated: true,
      ...(compactArgs.length > 0 ? { args: compactArgs } : {}),
      content: refText,
    }
  }
  const raw = String(message.content ?? '')
  const rawArgs = typeof message.args === 'string' ? message.args : ''
  const needsCompactArgs = rawArgs.length > 0 && utf8Bytes(rawArgs) > COMPACT_TOOL_ARGS_BYTES
  const compactArgs = needsCompactArgs
    ? `${cutToBytes(rawArgs, COMPACT_TOOL_ARGS_BYTES).text}…[truncated]`
    : rawArgs
  if (utf8Bytes(raw) <= COMPACT_READ_PREVIEW_BYTES) {
    return needsCompactArgs ? { ...message, args: compactArgs, compacted: true } : message
  }
  const preview = clip(raw, COMPACT_READ_PREVIEW_BYTES).text
  return {
    ...message,
    compacted: true,
    ...(compactArgs.length > 0 ? { args: compactArgs } : {}),
    content: `${preview}\n[earlier ${message.name ?? 'tool'} output compacted]`,
  }
}

/**
 * 按给定字节上限裁剪单条消息的正文与工具参数（保留各自应得份额）。
 * @param {object} message 完整脱敏消息。
 * @param {number} maxTotalCost 允许的 `messageSerializedCost` 上限。
 * @param {{softArgsBytes?: number, softBodyBytes?: number}} [limits] 软参考上限。
 * @returns {{message: object, contentClipped: boolean, argsClipped: boolean, contentSentBytes: number, argsSentBytes: number}}
 */
function fitMessageToBudget(message, maxTotalCost, limits = {}) {
  const currentCost = messageSerializedCost(message)
  const rawContent = String(message?.content ?? '')
  const rawArgs = typeof message?.args === 'string' ? message.args : ''
  const origContentBytes = utf8Bytes(rawContent)
  const origArgsBytes = utf8Bytes(rawArgs)
  if (currentCost <= maxTotalCost) {
    return {
      message,
      contentClipped: false,
      argsClipped: false,
      contentSentBytes: origContentBytes,
      argsSentBytes: origArgsBytes,
    }
  }
  const hasArgs = rawArgs.length > 0
  const overhead = MESSAGE_FRAMING_BYTES + (hasArgs ? ARGS_FRAMING_BYTES : 0)
  const payloadRoom = Math.max(0, maxTotalCost - overhead)
  const softArgs = limits.softArgsBytes ?? SOFT_TOOL_ARGS_BYTES
  const softBody = limits.softBodyBytes ?? SOFT_MESSAGE_BYTES

  let argsBudget = origArgsBytes
  let contentBudget = origContentBytes
  if (hasArgs && origContentBytes > 0) {
    if (origArgsBytes + origContentBytes > payloadRoom) {
      // 参数与正文同时存在时，按小项保完整、大项按比例/软上限缩减。
      const half = Math.floor(payloadRoom / 2)
      if (origArgsBytes <= Math.min(softArgs, half)) {
        argsBudget = origArgsBytes
        contentBudget = Math.max(0, payloadRoom - argsBudget)
      } else if (origContentBytes <= half) {
        contentBudget = origContentBytes
        argsBudget = Math.max(0, payloadRoom - contentBudget)
      } else {
        argsBudget = Math.min(origArgsBytes, Math.min(softArgs, Math.floor(payloadRoom * 0.4)))
        contentBudget = Math.max(0, payloadRoom - argsBudget)
      }
    }
  } else if (hasArgs) {
    argsBudget = Math.min(origArgsBytes, payloadRoom)
    contentBudget = 0
  } else {
    argsBudget = 0
    contentBudget = Math.min(origContentBytes, payloadRoom)
  }

  let nextArgs = rawArgs
  let argsClipped = false
  let argsBudgetClipped = false
  let argsSentBytes = origArgsBytes
  if (hasArgs && origArgsBytes > argsBudget) {
    // 预留 `…[truncated]` 后缀约 16 字节。
    const targetArgs = Math.max(0, argsBudget - 16)
    const formatted = formatToolArgsWithMeta(rawArgs, targetArgs)
    nextArgs = formatted.text
    if (formatted.truncated) {
      if (origArgsBytes > softArgs) argsClipped = true
      else argsBudgetClipped = true
    }
    argsSentBytes = targetArgs
  }

  let nextContent = rawContent
  let contentClipped = false
  let contentBudgetClipped = false
  let contentSentBytes = origContentBytes
  if (origContentBytes > contentBudget) {
    // 预留 `\n[…truncated…]` 后缀约 20 字节。
    const targetContent = Math.max(0, contentBudget - 20)
    const cut = clip(rawContent, targetContent)
    nextContent = cut.text
    if (cut.truncated) {
      if (origContentBytes > softBody) contentClipped = true
      else contentBudgetClipped = true
    }
    contentSentBytes = targetContent
  }

  const budgetClipped = argsBudgetClipped || contentBudgetClipped
  const changed = contentClipped || argsClipped || budgetClipped
  const outMsg = changed
    ? {
      ...message,
      content: nextContent,
      ...(hasArgs ? { args: nextArgs } : {}),
      clipped: true,
      ...(contentClipped ? { contentClipped: true } : {}),
      ...(argsClipped ? { argsClipped: true } : {}),
      ...(budgetClipped ? { budgetClipped: true } : {}),
    }
    : message
  return {
    message: outMsg,
    contentClipped,
    argsClipped,
    budgetClipped,
    contentSentBytes,
    argsSentBytes,
  }
}

/**
 * 注水法（water-filling）给一组条目分配字节预算：小项先拿满，剩余空间在超额大项之间公平分配。
 * @param {Array<{index: number, cost: number}>} entries 条目及所需字节。
 * @param {number} totalBudget 可用总字节。
 * @returns {Map<number, number>} 每个 index 分到的预算字节数。
 */
function waterFillAllocations(entries, totalBudget) {
  const allocations = new Map()
  if (entries.length === 0) return allocations
  const remaining = [...entries].sort((a, b) => a.cost - b.cost)
  let budgetLeft = Math.max(0, totalBudget)
  let countLeft = remaining.length
  for (const entry of remaining) {
    const share = Math.floor(budgetLeft / countLeft)
    if (entry.cost <= share) {
      allocations.set(entry.index, entry.cost)
      budgetLeft -= entry.cost
    } else {
      allocations.set(entry.index, share)
      budgetLeft -= share
    }
    countLeft -= 1
  }
  return allocations
}

/**
 * 在冻结的证据清单与有效字节预算下，动态分配每条消息的外发预算。
 *
 * 行为保证：
 * 1. 总预算装得下时，单条 3 KB 工具参数与 30 KB 消息正文零裁剪完整发送；
 * 2. `contextMode === 'compact'` 或 `strategy === 'economy'` 时先去重并压缩可选历史；
 * 3. 超预算时先压缩/去重/省略 `optional_history`，再为所有 `required` 项预留预算，
 *    最后从新到旧填充能装下的 `relevant_background`（跳过放不下的大项以容纳更早小项），
 *    若仍有剩余空间则回补给受软上限约束的必要项。
 *
 * @param {readonly object[]} sanitizedMessages 脱敏后的完整候选消息。
 * @param {ReturnType<typeof buildEvidenceInventory>} inventory 冻结的证据清单。
 * @param {number} maxBytes 可用于对话消息的总字节预算。
 * @param {{
 *   contextMode?: 'full'|'compact',
 *   strategy?: 'economy'|'smart'|'complete',
 *   advisorMode?: string,
 *   softMessageBytes?: number,
 *   softToolArgsBytes?: number,
 * }} [options] 分配选项。
 * @returns {object} 裁剪与覆盖分配结果。
 */
export function allocateDynamicBudget(sanitizedMessages, inventory, maxBytes, options = {}) {
  const list = Array.isArray(sanitizedMessages) ? sanitizedMessages : []
  if (list.length === 0) {
    return {
      trim: { messages: [], omitted: 0, truncated: false, images: [] },
      workingMessages: [],
      keptIndices: new Set(),
      omittedIndices: new Set(),
      compactedOptionalCount: 0,
      deduplicatedCount: 0,
      requiredCoveredCount: 0,
      requiredIncompleteRefs: [],
      needsChunking: false,
      itemDelivery: new Map(),
    }
  }

  const isAudit = options?.advisorMode === 'audit'
  const contextMode = options?.contextMode === 'compact' ? 'compact' : 'full'
  const strategy = options?.strategy ?? 'smart'
  const softBodyBytes = options?.softMessageBytes ?? SOFT_MESSAGE_BYTES
  const softArgsBytes = options?.softToolArgsBytes ?? SOFT_TOOL_ARGS_BYTES
  const budget = Math.max(0, Math.floor(maxBytes))
  const itemByIndex = new Map(inventory.items.map(item => [item.index, item]))
  const collectImages = msgs => msgs.flatMap(msg => (Array.isArray(msg?.images) ? msg.images : []))

  const toolIndices = []
  for (let i = 0; i < list.length; i += 1) {
    if (list[i]?.role === 'tool') toolIndices.push(i)
  }
  const recentToolIndices = new Set(toolIndices.slice(-2))

  // 工作副本：记录压缩/去重后的消息。
  const working = list.map(msg => msg)
  let deduplicatedCount = 0
  let compactedOptionalCount = 0

  const applyDuplicateCollapse = () => {
    if (isAudit) return
    for (let i = 0; i < working.length; i += 1) {
      const item = itemByIndex.get(i)
      if (!item?.duplicateOf || working[i]?.deduplicated === true) continue
      const next = compactOptionalMessage(working[i], item)
      if (next !== working[i]) {
        working[i] = next
        deduplicatedCount += 1
        compactedOptionalCount += 1
      }
    }
  }

  const applyOptionalCompaction = () => {
    if (isAudit) return
    for (let i = 0; i < working.length; i += 1) {
      if (working[i]?.compacted === true) continue
      const item = itemByIndex.get(i)
      if (item?.required === true) continue
      if (!isReadOnlyOptionalCandidate(working[i], i, recentToolIndices)) continue
      const next = compactOptionalMessage(working[i], item)
      if (next !== working[i]) {
        working[i] = next
        compactedOptionalCount += 1
      }
    }
  }

  // `compact` 模式或 `economy` 策略先做可选历史去重与压缩（与旧 compact 行为保持一致）。
  if (!isAudit && (contextMode === 'compact' || strategy === 'economy')) {
    applyDuplicateCollapse()
    applyOptionalCompaction()
  }

  const totalCostOf = indices => indices.reduce((sum, idx) => sum + messageSerializedCost(working[idx]), 0)
  const hasOverHardCap = () => working.some(m => messageSerializedCost(m) > HARD_MAX_SINGLE_ITEM_BYTES)
  const allIndices = list.map((_, i) => i)

  // --- 快路径：全量直接装得下（且无单项超过硬天花板） ---
  if (totalCostOf(allIndices) <= budget && !hasOverHardCap()) {
    const itemDelivery = new Map()
    let requiredCoveredCount = 0
    const requiredIncompleteRefs = []
    for (const item of inventory.items) {
      const msg = working[item.index]
      const intact = item.availability === 'complete'
        && msg.clipped !== true
        && msg.compacted !== true
        && msg.deduplicated !== true
      itemDelivery.set(item.index, {
        id: item.id,
        kept: true,
        complete: intact,
        contentSentBytes: utf8Bytes(String(msg.content ?? '')),
        argsSentBytes: utf8Bytes(typeof msg.args === 'string' ? msg.args : ''),
      })
      if (item.required) {
        if (intact) requiredCoveredCount += 1
        else requiredIncompleteRefs.push(item.id)
      }
    }
    return {
      trim: {
        messages: working,
        omitted: 0,
        truncated: false,
        images: collectImages(working),
      },
      workingMessages: working,
      keptIndices: new Set(allIndices),
      omittedIndices: new Set(),
      compactedOptionalCount,
      deduplicatedCount,
      requiredCoveredCount,
      requiredIncompleteRefs,
      needsChunking: false,
      itemDelivery,
    }
  }

  // --- 第二步：超总预算时，优先去重与压缩可选历史（不动必要项与 audit 包） ---
  if (!isAudit) {
    applyDuplicateCollapse()
    if (totalCostOf(allIndices) > budget) {
      applyOptionalCompaction()
    }
    if (totalCostOf(allIndices) <= budget && !hasOverHardCap()) {
      const itemDelivery = new Map()
      let requiredCoveredCount = 0
      const requiredIncompleteRefs = []
      for (const item of inventory.items) {
        const msg = working[item.index]
        const intact = item.availability === 'complete'
          && msg.clipped !== true
          && msg.compacted !== true
          && msg.deduplicated !== true
        itemDelivery.set(item.index, {
          id: item.id,
          kept: true,
          complete: intact,
          contentSentBytes: utf8Bytes(String(msg.content ?? '')),
          argsSentBytes: utf8Bytes(typeof msg.args === 'string' ? msg.args : ''),
        })
        if (item.required) {
          if (intact) requiredCoveredCount += 1
          else requiredIncompleteRefs.push(item.id)
        }
      }
      return {
        trim: {
          messages: working,
          omitted: 0,
          truncated: false,
          images: collectImages(working),
        },
        workingMessages: working,
        keptIndices: new Set(allIndices),
        omittedIndices: new Set(),
        compactedOptionalCount,
        deduplicatedCount,
        requiredCoveredCount,
        requiredIncompleteRefs,
        needsChunking: false,
        itemDelivery,
      }
    }
  }

  // --- 第三步：先保必要项，再按需填相关背景与可选历史，软上限允许借用剩余空间 ---
  const markerCost = utf8Bytes(OMITTED_MARKER) + MESSAGE_FRAMING_BYTES
  // 保守预留至多 3 处省略标记空间；仅单条消息时无需省略标记。
  const maxMarkerReserve = list.length <= 1 ? 0 : Math.min(markerCost * 3, Math.floor(budget * 0.25))
  const usableBudget = Math.max(0, budget - maxMarkerReserve)

  const requiredItems = inventory.items.filter(item => item.required)
  const backgroundItems = inventory.items.filter(item => item.level === 'relevant_background')
  const optionalItems = inventory.items.filter(item => item.level === 'optional_history')

  // 必要项按优先级降序（最新人工 > 用户纠正 > 首条锚点 > 失败/最新工具/最新助手），同优先级偏新。
  const requiredByPriority = [...requiredItems].sort((a, b) => (
    b.priority !== a.priority ? b.priority - a.priority : b.index - a.index
  ))

  const minSliceCost = MESSAGE_FRAMING_BYTES + MIN_REQUIRED_BODY_BYTES
  const minCostOf = item => Math.min(messageSerializedCost(working[item.index]), minSliceCost)
  let selectedRequired = [...requiredByPriority]
  let selectedMinCostSum = selectedRequired.reduce((sum, item) => sum + minCostOf(item), 0)
  // 若必要项数量极多导致连最小切片都装不下，按实际最小占位降级省略最低优先级项（确保至少保留最高优先级 1 项）。
  while (selectedRequired.length > 1 && selectedMinCostSum > usableBudget) {
    const popped = selectedRequired.pop()
    selectedMinCostSum -= minCostOf(popped)
  }

  const keptIndices = new Set(selectedRequired.map(item => item.index))
  const softCapFor = msg => {
    const hasArgs = typeof msg?.args === 'string' && msg.args.length > 0
    return Math.min(
      HARD_MAX_SINGLE_ITEM_BYTES,
      softBodyBytes + (hasArgs ? softArgsBytes + ARGS_FRAMING_BYTES : 0) + MESSAGE_FRAMING_BYTES,
    )
  }

  // 第一轮：先给每个入选必要项计算「软封顶需求」，为背景项留出公平呼吸空间。
  const requiredSoftDemand = selectedRequired.map(item => ({
    index: item.index,
    cost: Math.min(messageSerializedCost(working[item.index]), softCapFor(working[item.index])),
  }))
  const totalRequiredSoft = requiredSoftDemand.reduce((sum, e) => sum + e.cost, 0)

  const allocatedByIndex = new Map()
  let remainingBudget = usableBudget

  if (totalRequiredSoft <= usableBudget) {
    for (const entry of requiredSoftDemand) {
      allocatedByIndex.set(entry.index, entry.cost)
      remainingBudget -= entry.cost
    }
  } else {
    // 必要项本身在软封顶内也超预算：注水法保住所有小必要项，仅压超额大项。
    const filled = waterFillAllocations(requiredSoftDemand, usableBudget)
    for (const [idx, bytes] of filled.entries()) {
      allocatedByIndex.set(idx, bytes)
      remainingBudget -= bytes
    }
    remainingBudget = Math.max(0, remainingBudget)
  }

  // 从新到旧填充相关背景项（跳过放不下的大项，允许更早的小背景项进入，避免被大项一刀切；同样受 512 KiB 单项硬天花板约束）。
  const backgroundNewestFirst = [...backgroundItems].sort((a, b) => b.index - a.index)
  for (const item of backgroundNewestFirst) {
    const cost = Math.min(messageSerializedCost(working[item.index]), HARD_MAX_SINGLE_ITEM_BYTES)
    if (cost <= remainingBudget) {
      keptIndices.add(item.index)
      allocatedByIndex.set(item.index, cost)
      remainingBudget -= cost
    }
  }

  // 第二轮回补（借用剩余空间）：若有必要项因软封顶被压低且当前还有余量，先补足必要项（受单项硬天花板约束）！
  if (remainingBudget > 0) {
    const needyRequired = selectedRequired
      .map(item => {
        const fullCost = Math.min(messageSerializedCost(working[item.index]), HARD_MAX_SINGLE_ITEM_BYTES)
        const currentAlloc = allocatedByIndex.get(item.index) ?? 0
        return { index: item.index, deficit: Math.max(0, fullCost - currentAlloc) }
      })
      .filter(entry => entry.deficit > 0)
    if (needyRequired.length > 0) {
      const extra = waterFillAllocations(
        needyRequired.map(e => ({ index: e.index, cost: e.deficit })),
        remainingBudget,
      )
      for (const [idx, gain] of extra.entries()) {
        allocatedByIndex.set(idx, (allocatedByIndex.get(idx) ?? 0) + gain)
        remainingBudget -= gain
      }
      remainingBudget = Math.max(0, remainingBudget)
    }
  }

  // 若仍有剩余预算，最后从新到旧填充可选历史项（同样受 512 KiB 单项硬天花板约束）。
  if (remainingBudget > 0) {
    const optionalNewestFirst = [...optionalItems].sort((a, b) => b.index - a.index)
    for (const item of optionalNewestFirst) {
      const cost = Math.min(messageSerializedCost(working[item.index]), HARD_MAX_SINGLE_ITEM_BYTES)
      if (cost <= remainingBudget) {
        keptIndices.add(item.index)
        allocatedByIndex.set(item.index, cost)
        remainingBudget -= cost
      }
    }
  }

  // 组装最终按原时间顺序排列的消息与省略标记。
  const finalMessages = []
  const itemDelivery = new Map()
  const omittedIndices = new Set()
  let omittedOptionalCount = 0
  let requiredCoveredCount = 0
  const requiredIncompleteRefs = []
  let anyClipped = false

  let gap = 0
  for (let i = 0; i < working.length; i += 1) {
    const item = itemByIndex.get(i)
    if (!keptIndices.has(i)) {
      omittedIndices.add(i)
      gap += 1
      if (item?.level === 'optional_history') omittedOptionalCount += 1
      if (item) {
        itemDelivery.set(i, {
          id: item.id,
          kept: false,
          complete: false,
          contentSentBytes: 0,
          argsSentBytes: 0,
        })
        if (item.required) requiredIncompleteRefs.push(item.id)
      }
      continue
    }
    if (gap > 0) {
      finalMessages.push({ role: 'user', content: OMITTED_MARKER })
      gap = 0
    }
    const alloc = allocatedByIndex.get(i) ?? messageSerializedCost(working[i])
    const fitted = fitMessageToBudget(working[i], alloc, { softArgsBytes, softBodyBytes })
    if (fitted.contentClipped || fitted.argsClipped || fitted.budgetClipped) anyClipped = true
    finalMessages.push(fitted.message)
    if (item) {
      const intact = item.availability === 'complete' && !fitted.contentClipped && !fitted.argsClipped && !fitted.budgetClipped
      itemDelivery.set(i, {
        id: item.id,
        kept: true,
        complete: intact,
        messageIndex: finalMessages.length - 1,
        contentSentBytes: fitted.contentSentBytes,
        argsSentBytes: fitted.argsSentBytes,
      })
      if (item.required) {
        if (intact) requiredCoveredCount += 1
        else requiredIncompleteRefs.push(item.id)
      }
    }
  }
  if (gap > 0) {
    finalMessages.push({ role: 'user', content: OMITTED_MARKER })
  }

  const omitted = omittedIndices.size
  // 只有当必要项在单次窗口内被裁剪或遗漏时，才需要触发 P2 分批审阅。
  const needsChunking = requiredIncompleteRefs.some(id => {
    const entry = inventory.items.find(it => it.id === id)
    if (!entry) return false
    const del = itemDelivery.get(entry.index)
    return !del?.kept || del.contentSentBytes < entry.contentBytes || del.argsSentBytes < entry.argsBytes
  })

  return {
    trim: {
      messages: finalMessages,
      omitted,
      truncated: omitted > 0 || anyClipped,
      images: collectImages(finalMessages),
    },
    workingMessages: working,
    keptIndices,
    omittedIndices,
    compactedOptionalCount: compactedOptionalCount + omittedOptionalCount,
    deduplicatedCount,
    requiredCoveredCount,
    requiredIncompleteRefs,
    needsChunking,
    itemDelivery,
  }
}

/**
 * 汇总覆盖范围元数据（供结果、决策日志与工具卡统一使用）。
 *
 * 严格遵循口径：
 * - 空清单 → `emptyInventory: true`，不标 `complete`；
 * - 未知分母（事件溢出）→ `unknownDenominator: true`，强制 `partial`；
 * - 隐私档位排除工具结果或图片缺失 → 强制 `partial`；
 * - 多批模式下只有分块齐全、同版本有效且综合未截断才标 `chunked_complete`。
 *
 * @param {{
 *   inventory: ReturnType<typeof buildEvidenceInventory>,
 *   allocation?: ReturnType<typeof allocateDynamicBudget>,
 *   strategy?: 'economy'|'smart'|'complete',
 *   truncationCauses?: readonly string[],
 *   tierRestricted?: boolean,
 *   imagesMissing?: boolean,
 *   edited?: boolean,
 *   editedClipped?: boolean,
 *   insufficientCapacity?: boolean,
 *   frozen?: {
 *     requiredTotal: number, requiredCovered: number, missingRefs?: string[],
 *     omittedBackground?: number, clippedBackground?: number, omittedOptional?: number, clippedOptional?: number,
 *     compactedOptional?: number, sourceClippedRequired?: number, scanCappedRequired?: number, unknownDenominator?: boolean,
 *   },
 *   batchSkipReason?: string,
 *   plannedBatches?: number,
 *   maxBatches?: number,
 *   batchSummary?: {
 *     batchesPlanned: number,
 *     batchesCompleted: number,
 *     synthesized: boolean,
 *     requiredCovered: number,
 *     missingRefs?: string[],
 *     synthesisTruncated?: boolean,
 *     totalDispatches?: number,
 *     totalPayloadBytes?: number,
 *     totalTokens?: number,
 *   },
 * }} input 汇总输入。
 * @returns {object} 冻结的覆盖元数据。
 */
export function buildCoverageSummary(input) {
  const inventory = input.inventory
  const allocation = input.allocation
  const frozen = input.frozen
  const strategy = input.strategy ?? 'smart'
  const gaps = new Set()

  if (inventory?.sourceGaps?.upstreamEventsOverflow) gaps.add('source_overflow')
  if ((inventory?.sourceGaps?.requiredSourceClippedItems ?? 0) > 0) gaps.add('source_clipped')
  if ((inventory?.sourceGaps?.requiredScanCappedItems ?? 0) > 0) gaps.add('scan_cap')
  if (frozen?.unknownDenominator === true) gaps.add('source_overflow')
  if ((frozen?.sourceClippedRequired ?? 0) > 0) gaps.add('source_clipped')
  if ((frozen?.scanCappedRequired ?? 0) > 0) gaps.add('scan_cap')

  for (const cause of Array.isArray(input.truncationCauses) ? input.truncationCauses : []) {
    if (COVERAGE_GAPS.includes(cause)) gaps.add(cause)
  }
  const excluded = inventory?.excluded ?? []
  // 受限项只计入覆盖分母和隐私缺口，不向主模型返回隐藏编号。
  if (excluded.some(item => item.required) || (input.tierRestricted && !excluded.length)) gaps.add('privacy_summary')
  if (input.imagesMissing) gaps.add('images_missing')
  if (input.edited) gaps.add('user_edited')
  if (input.editedClipped) gaps.add('edited_clip')
  if (input.insufficientCapacity) gaps.add('insufficient_capacity')
  // 未分批只解释发送方式；证据缺口由实际交付决定。
  const batchSkipReason = typeof input.batchSkipReason === 'string' ? input.batchSkipReason : undefined

  const requiredTotal = (inventory?.requiredTotal ?? 0) + (frozen?.requiredTotal ?? 0)
  const unknownDenominator = inventory?.unknownDenominator === true || frozen?.unknownDenominator === true
  const emptyInventory = (inventory?.emptyInventory === true || (inventory?.requiredTotal ?? 0) === 0)
    && (frozen?.requiredTotal ?? 0) === 0
  // 只看最终交付；先压缩再省略也只计一次。多批只投递必要项。
  const soft = { omittedBackground: 0, clippedBackground: 0, omittedOptional: 0, clippedOptional: 0 }
  for (const item of inventory?.items ?? []) {
    if (item.required) continue
    const delivery = allocation?.itemDelivery?.get(item.index)
    const background = item.level === 'relevant_background'
    if (input.batchSummary || delivery?.kept === false) {
      soft[background ? 'omittedBackground' : 'omittedOptional']++
    } else if (delivery && (!delivery.complete || allocation.workingMessages?.[item.index]?.compacted)) {
      soft[background ? 'clippedBackground' : 'clippedOptional']++
    }
  }
  for (const item of excluded) {
    if (!item.required) soft[item.level === 'relevant_background' ? 'omittedBackground' : 'omittedOptional']++
  }
  const compactedOptional = allocation?.itemDelivery || input.batchSummary
    ? soft.omittedOptional + soft.clippedOptional
    : allocation?.compactedOptionalCount ?? 0
  soft.omittedBackground += frozen?.omittedBackground ?? 0
  soft.clippedBackground += frozen?.clippedBackground ?? 0
  soft.omittedOptional += frozen?.omittedOptional ?? 0
  soft.clippedOptional += frozen?.clippedOptional ?? 0
  const compactedOptionalTotal = compactedOptional + (frozen?.compactedOptional ?? 0)

  let requiredCovered = (allocation?.requiredCoveredCount ?? 0) + (frozen?.requiredCovered ?? 0)
  let missingRefs = Array.isArray(allocation?.requiredIncompleteRefs)
    ? [...allocation.requiredIncompleteRefs]
    : []
  missingRefs.push(...(frozen?.missingRefs ?? []))
  let batchesPlanned = 1
  let batchesCompleted = 1
  let synthesized = false
  let totalDispatches
  let totalPayloadBytes
  let totalTokens

  if (input.batchSummary !== undefined) {
    batchesPlanned = input.batchSummary.batchesPlanned
    batchesCompleted = input.batchSummary.batchesCompleted
    synthesized = input.batchSummary.synthesized === true
    requiredCovered = input.batchSummary.requiredCovered + (frozen?.requiredCovered ?? 0)
    missingRefs = [
      ...(Array.isArray(input.batchSummary.missingRefs) ? input.batchSummary.missingRefs : []),
      ...(frozen?.missingRefs ?? []),
    ]
    if (missingRefs.length > 0 || batchesCompleted < batchesPlanned) gaps.add('missing_chunks')
    if (input.batchSummary.synthesisInputCondensed === true) gaps.add('synthesis_condensed')
    if (input.batchSummary.synthesisTruncated === true) gaps.add('synthesis_truncated')
    if (Number.isSafeInteger(input.batchSummary.totalDispatches)) totalDispatches = input.batchSummary.totalDispatches
    if (Number.isSafeInteger(input.batchSummary.totalPayloadBytes)) totalPayloadBytes = input.batchSummary.totalPayloadBytes
    if (Number.isSafeInteger(input.batchSummary.totalTokens)) totalTokens = input.batchSummary.totalTokens
  }

  const hasHardGap = unknownDenominator
    || emptyInventory
    || requiredCovered < requiredTotal
    || gaps.has('privacy_summary')
    || input.imagesMissing === true
    || input.edited === true
    || input.editedClipped === true
    || input.insufficientCapacity === true
    || gaps.has('message_clip')
    || gaps.has('args_clip')
    || gaps.has('budget_trim')
    || gaps.has('source_clipped')
    || gaps.has('scan_cap')
    || gaps.has('missing_chunks')
    || gaps.has('synthesis_condensed')
    || gaps.has('synthesis_truncated')

  let status = 'partial'
  if (input.batchSummary !== undefined) {
    status = !hasHardGap && synthesized && batchesCompleted >= batchesPlanned
      ? 'chunked_complete'
      : 'partial'
  } else if (!hasHardGap) {
    status = compactedOptionalTotal + soft.omittedBackground + soft.clippedBackground > 0 ? 'compacted' : 'complete'
  }

  return Object.freeze({
    status,
    strategy,
    requiredTotal,
    requiredCovered: Math.min(requiredCovered, requiredTotal),
    unknownDenominator,
    emptyInventory,
    compactedOptional: compactedOptionalTotal,
    ...soft,
    ...(batchSkipReason ? { batchSkipReason } : {}),
    plannedBatches: input.plannedBatches ?? (input.batchSummary?.batchesPlanned ?? undefined),
    maxBatches: input.maxBatches,
    batchesPlanned,
    batchesCompleted,
    synthesized,
    gaps: Object.freeze([...gaps]),
    ...(missingRefs.length > 0 ? { missingRefs: Object.freeze(missingRefs.slice(0, 8)) } : {}),
    ...(totalDispatches !== undefined ? { totalDispatches } : {}),
    ...(totalPayloadBytes !== undefined ? { totalPayloadBytes } : {}),
    ...(totalTokens !== undefined ? { totalTokens } : {}),
  })
}
