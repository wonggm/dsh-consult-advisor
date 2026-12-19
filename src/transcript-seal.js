/**
 * 冻结前缀：把已经发给顾问的整段正文（转录加末尾说明）按原样留住，下一次只追加。
 *
 * 为什么需要：provider 的提示缓存按「提示词开头相同的部分」复用。转录每轮重新挑选、
 * 重新裁剪时，开头第一条消息就会变，命中为零。冻结之后，下一次请求的转录是上一次
 * 整份提示词的延长，开头逐字相同。上一次调用末尾的阶段与 focus 说明也原样留在原处，
 * 这样「上一份提示词是这一份的前缀」对整条前缀缓存也成立，而不只是对转录部分成立。
 *
 * 状态是纯数据，由运行时按会话持有；本模块只做纯函数变换，不读会话、不发请求。
 * 淘汰按块进行：一次至少腾出预算的一半，否则每次调用都要挪动开头，缓存同样命中不了。
 */

/** 预算吃紧时一次淘汰到这个比例的预算为止，让随后几次调用只需追加。 */
export const SEAL_EVICT_FRACTION = 0.5

/**
 * 冻结前缀之外为追加预留的预算比例。
 *
 * 第一次调用就装满预算的话，第二次调用只剩一条缝，稍大一点的新消息就得淘汰前缀，
 * 开头一变缓存又落空。留出这一截，之后的调用只追加。
 */
export const SEAL_HEADROOM_FRACTION = 0.1

/**
 * 新建一个空的冻结状态。
 * @param {string} sessionId 会话 id。
 * @returns {object} 冻结状态。
 */
export function createTranscriptSeal(sessionId) {
  return {
    sessionId: typeof sessionId === 'string' ? sessionId : '',
    signature: '',
    seq: -1,
    parts: [],
    evicted: 0,
    evictedRequired: 0,
    droppedBackground: 0,
    droppedOptional: 0,
    droppedRequiredRefs: [],
    overflowSeen: false,
  }
}

/**
 * 清空冻结状态（渲染口径变了，或已冻结的过去被宿主改写时）。
 * @param {object} seal 冻结状态。
 * @param {string} sessionId 会话 id。
 * @param {string} signature 渲染口径签名。
 * @returns {object} 同一个状态对象。
 */
export function sealReset(seal, sessionId, signature) {
  seal.sessionId = typeof sessionId === 'string' ? sessionId : ''
  seal.signature = typeof signature === 'string' ? signature : ''
  seal.seq = -1
  seal.parts = []
  seal.evicted = 0
  seal.evictedRequired = 0
  seal.droppedBackground = 0
  seal.droppedOptional = 0
  seal.droppedRequiredRefs = []
  seal.overflowSeen = false
  return seal
}

/**
 * 冻结区的字节数。
 * @param {object} seal 冻结状态。
 * @returns {number} 字节数。
 */
export function sealBytes(seal) {
  let bytes = 0
  for (const part of seal.parts) bytes += part.bytes
  return bytes
}

/**
 * 冻结区正文（各段首尾相接，每段自带结尾空行）。
 * @param {object} seal 冻结状态。
 * @returns {string} 正文。
 */
export function sealText(seal) {
  let text = ''
  for (const part of seal.parts) text += part.text
  return text
}

/**
 * 冻结区拆成已经发出去的那几条消息：每条到它自己的末尾说明（`tail` 段）为止。
 *
 * 为什么按消息拆：网关的提示缓存以消息为界，原样留住旧消息、每次追加一条新消息，
 * 下一次请求的开头才逐条相同。返回的每条都是去掉结尾空行后的完整消息正文。
 * @param {object} seal 冻结状态。
 * @returns {string[]} 已发送的消息正文。
 */
export function sealChunks(seal) {
  const chunks = []
  let current = ''
  for (const part of seal.parts) {
    current += part.text
    if (part.kind === 'tail') {
      chunks.push(current.replace(/\n\n$/, ''))
      current = ''
    }
  }
  if (current.length > 0) chunks.push(current.replace(/\n\n$/, ''))
  return chunks
}

/**
 * 冻结区里仍要随请求发送的图片。
 * @param {object} seal 冻结状态。
 * @returns {object[]} 图片块。
 */
export function sealImages(seal) {
  const images = []
  for (const part of seal.parts) {
    if (Array.isArray(part.images)) images.push(...part.images)
  }
  return images
}

/**
 * 冻结区的覆盖与裁剪计数（与本轮新消息的同类计数相加）。
 * @param {object} seal 冻结状态。
 * @returns {object} 计数。
 */
export function sealCounts(seal) {
  const counts = {
    messages: 0,
    bytes: 0,
    bytesBefore: 0,
    requiredTotal: seal.droppedRequiredRefs.length,
    requiredCovered: 0,
    missingRefs: [...seal.droppedRequiredRefs],
    omittedBackground: seal.droppedBackground,
    clippedBackground: 0,
    omittedOptional: seal.droppedOptional,
    clippedOptional: 0,
    compactedOptional: 0,
    sourceClippedRequired: 0,
    scanCappedRequired: 0,
    unknownDenominator: seal.overflowSeen === true,
    clippedMessages: 0,
    compactedMessages: 0,
    omittedMessages: seal.droppedBackground + seal.droppedOptional + seal.droppedRequiredRefs.length + seal.evicted,
    requiredOmitted: seal.droppedRequiredRefs.length,
    requiredContentClipped: 0,
    requiredArgsClipped: 0,
    requiredBudgetClipped: 0,
    imagesMissing: false,
  }
  for (const part of seal.parts) {
    counts.bytes += part.bytes
    if (part.kind !== 'message') continue
    counts.messages += 1
    counts.bytesBefore += typeof part.preClipBytes === 'number' ? part.preClipBytes : part.bytes
    const soft = !part.intact || part.compacted
    if (part.required) {
      counts.requiredTotal += 1
      if (part.intact) counts.requiredCovered += 1
      else counts.missingRefs.push(part.id)
      if (part.availability === 'source_clipped') counts.sourceClippedRequired += 1
      if (part.availability === 'scan_capped') counts.scanCappedRequired += 1
      if (part.contentClipped) counts.requiredContentClipped += 1
      if (part.argsClipped) counts.requiredArgsClipped += 1
      if (!part.intact && !part.contentClipped && !part.argsClipped) counts.requiredBudgetClipped += 1
    } else if (part.level === 'relevant_background') {
      if (soft) counts.clippedBackground += 1
    } else if (soft) {
      counts.clippedOptional += 1
    }
    if (part.clipped || part.compacted) counts.clippedMessages += 1
    if (part.compacted) counts.compactedMessages += 1
    if (part.imagesMissing) counts.imagesMissing = true
  }
  counts.compactedOptional = counts.omittedOptional + counts.clippedOptional
  counts.requiredOmitted += seal.evictedRequired
  return counts
}

/**
 * 冻结区里还能淘汰多少字节。
 * @param {object} seal 冻结状态。
 * @param {boolean} allowPinned 是否允许淘汰用户消息（首条用户消息永远保留）。
 * @returns {number} 可淘汰的字节数。
 */
export function sealEvictableBytes(seal, allowPinned) {
  let bytes = 0
  let anchorSeen = false
  for (const part of seal.parts) {
    if (part.kind !== 'message' && part.kind !== 'tail') continue
    const isAnchor = part.pinned && !anchorSeen
    if (part.pinned) anchorSeen = true
    if (part.pinned && (isAnchor || !allowPinned)) continue
    bytes += part.bytes
  }
  return bytes
}

/**
 * 从最旧的部分开始淘汰，直到冻结区不超过目标字节数。
 *
 * 用户消息钉在原位（首条用户消息永远保留），它们之间被淘汰的旧消息用省略标记隔开；
 * 标记一旦出现就不再消失，所以之后的转录开头仍然逐字相同。
 * @param {object} seal 冻结状态。
 * @param {number} targetBytes 淘汰后的冻结区字节上限。
 * @param {{allowPinned?: boolean, markerText?: string}} [options] 选项。
 * @returns {number} 淘汰的消息条数。
 */
export function sealEvict(seal, targetBytes, options = {}) {
  const allowPinned = options.allowPinned === true
  const markerText = typeof options.markerText === 'string' ? options.markerText : ''
  if (seal.parts.length === 0) return 0
  let bytes = sealBytes(seal)
  if (bytes <= targetBytes) return 0
  const marker = {
    kind: 'marker',
    text: markerText,
    bytes: Buffer.byteLength(markerText, 'utf8'),
    images: [],
  }
  const kept = []
  let anchorSeen = false
  let dropped = 0
  let removed = 0
  let gap = false
  const pushMarker = () => {
    if (kept.length > 0 && kept[kept.length - 1].kind === 'marker') return
    kept.push(marker)
  }
  for (const part of seal.parts) {
    if (part.kind === 'marker') {
      kept.push(part)
      gap = false
      continue
    }
    const isAnchor = part.pinned && !anchorSeen
    if (part.pinned) anchorSeen = true
    const protectedPart = part.pinned && (isAnchor || !allowPinned)
    if (bytes <= targetBytes || protectedPart) {
      if (gap) pushMarker()
      gap = false
      kept.push(part)
      continue
    }
    bytes -= part.bytes
    removed += 1
    if (part.kind === 'message') {
      dropped += 1
      if (part.required) seal.evictedRequired += 1
    }
    gap = true
  }
  if (gap) pushMarker()
  if (removed === 0) return 0
  seal.parts = kept
  seal.evicted += dropped
  return removed
}

/**
 * 把本轮新增的转录段落冻结起来。
 * @param {object} seal 冻结状态。
 * @param {{seq: number, parts: object[], droppedBackground?: number, droppedOptional?: number, droppedRequiredRefs?: string[], overflow?: boolean}} commit 本轮结果。
 * @returns {object} 同一个状态对象。
 */
export function sealCommit(seal, commit) {
  if (Number.isSafeInteger(commit.seq) && commit.seq > seal.seq) seal.seq = commit.seq
  for (const part of commit.parts) seal.parts.push(part)
  seal.droppedBackground += commit.droppedBackground ?? 0
  seal.droppedOptional += commit.droppedOptional ?? 0
  for (const ref of commit.droppedRequiredRefs ?? []) seal.droppedRequiredRefs.push(ref)
  if (commit.overflow === true) seal.overflowSeen = true
  return seal
}
