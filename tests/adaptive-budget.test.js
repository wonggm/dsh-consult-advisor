import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { normalizeConfig } from '../src/config.js'
import { computeEvidenceBudget, resolveRouteCapacity } from '../src/context-budget.js'
import { COMPACT_TOOL_KEEP } from '../src/conversation.js'
import { allocateDynamicBudget, buildEvidenceInventory, KNOWN_READONLY_TOOLS } from '../src/evidence-inventory.js'

const normalized = raw => normalizeConfig(raw).config
const capacity = contextWindow => resolveRouteCapacity({ modelInfo: { contextWindow } })

test('归一化区分缺省与显式 120000，包括 volatile 值', () => {
  for (const value of [undefined, 120_000]) {
    for (const maxConversationBytes of [value, { get: () => value }]) {
      const config = normalized({ maxConversationBytes })
      assert.equal(config.maxConversationBytes, 120_000)
      assert.equal(config.maxConversationBytesExplicit, value !== undefined)
    }
  }
})

test('二次归一化保留原始配置来源，显式覆盖不沿用旧的缺省标志', () => {
  const implicit = normalized({})
  assert.equal(normalized(implicit).maxConversationBytesExplicit, false)
  for (const maxConversationBytes of [120_000, 65_536, 500_000]) {
    const explicit = normalized({ ...implicit, maxConversationBytes })
    assert.equal(explicit.maxConversationBytesExplicit, true)
    assert.equal(normalized(explicit).maxConversationBytesExplicit, true)
    assert.equal(normalized(explicit).maxConversationBytes, maxConversationBytes)
  }
})

test('主动 tool、显式 audit 与 finalReview 且缺省上限时，可用字节由已核实模型的剩余窗口决定', () => {
  const config = normalized(normalized({}))
  const catalog = capacity(200_000)
  const route = resolveRouteCapacity({ preparedConfig: { contextWindow: 1_000_000 } })
  const nested = resolveRouteCapacity({ modelInfo: { context: { contextWindow: 1_000_000 }, defaultMaxTokens: 128_000 } })
  for (const channel of ['tool', 'audit', 'finalReview']) {
    for (const source of [catalog, route, nested]) {
      const budget = computeEvidenceBudget({ ...config, channel, capacity: source })
      assert.equal(budget.maxConversationBytes, budget.tokenDerivedBytes)
      assert.equal(budget.effectiveConversationBytes, budget.tokenDerivedBytes)
      assert.equal(budget.bottleneck, 'model_window')
    }
  }
  const small = computeEvidenceBudget({ ...config, channel: 'tool', capacity: catalog })
  const large = computeEvidenceBudget({ ...config, channel: 'tool', capacity: route })
  assert.ok(small.effectiveConversationBytes > 320_000, '20 万窗口的模型不再被旧的 32 万字节硬上限压住')
  assert.ok(large.effectiveConversationBytes > 1_500_000, '100 万窗口的模型应能容纳当前长会话')
  assert.ok(large.effectiveConversationBytes > small.effectiveConversationBytes)
  const pinned = computeEvidenceBudget({
    ...config, channel: 'tool', capacity: route, maxConversationBytes: 640_000, maxConversationBytesExplicit: true,
  })
  assert.equal(pinned.maxConversationBytes, 640_000, '显式配置仍是上限')
  assert.equal(pinned.effectiveConversationBytes, 640_000)
})

test('显式 120000、未知窗口与自动通道都保持原行为', () => {
  const cases = [
    { channel: 'tool', capacity: capacity(200_000) },
    { channel: 'tool', maxConversationBytesExplicit: true, capacity: capacity(200_000) },
    { channel: 'tool', maxConversationBytesExplicit: false, capacity: capacity(0) },
    { channel: 'tool', maxConversationBytesExplicit: false, capacity: { ...capacity(200_000), estimated: true } },
    { channel: 'tool', maxConversationBytesExplicit: false, capacity: { ...capacity(200_000), windowSource: 'unknown' } },
    { channel: 'audit', maxConversationBytesExplicit: true, capacity: capacity(200_000) },
    { channel: 'proactive', maxConversationBytesExplicit: false, capacity: capacity(200_000) },
  ]
  for (const options of cases) {
    const budget = computeEvidenceBudget({ ...options, maxConversationBytes: 120_000, systemText: '', maxOutputTokens: 2_048 })
    assert.equal(budget.maxConversationBytes, 120_000)
    assert.equal(budget.effectiveConversationBytes, Math.min(120_000, budget.tokenDerivedBytes))
  }
})

test('显式 modelContextWindow 足以启用自适应，小窗口按含图片和提示词的安全容量限流', () => {
  const config = normalized({ modelContextWindow: 80_000 })
  const budget = computeEvidenceBudget({
    ...config, channel: 'tool', capacity: resolveRouteCapacity({ config }),
    imageCount: 1, systemText: 'test', protocolOverheadBytes: 5,
  })
  assert.equal(budget.effectiveConversationBytes, (80_000 - 8_000 - 4_096 - 1_000 - 3) * 3)
  assert.equal(budget.bottleneck, 'model_window')
})

test('新安装补丁省略 maxConversationBytes / maxOutputTokens / maxInputTokens / maxEvents，避免把旧缺省写成固定上限', () => {
  const patch = readFileSync(new URL('../cordis.patch.yml', import.meta.url), 'utf8')
  for (const key of ['maxConversationBytes', 'maxOutputTokens', 'maxInputTokens', 'maxEvents']) {
    assert.equal(new RegExp(`^\\s*${key}\\s*:`, 'm').test(patch), false, `cordis.patch.yml 不得硬编码 ${key}`)
  }
})

test('P0-1 回归：KNOWN_READONLY_TOOLS 复用只读全集，包含 web_fetch / skill / skill_view / read_page', () => {
  for (const name of ['web_fetch', 'webfetch', 'skill', 'skill_view', 'read_page', 'x_search', 'search_web']) {
    assert.equal(KNOWN_READONLY_TOOLS.has(name), true, `应识别为只读工具: ${name}`)
  }
})

test('P0-1 回归：COMPACT_TOOL_KEEP 优先于 KNOWN_READONLY_TOOLS，compact + smart 下关键状态工具仍归 required_evidence 且不压缩为 1200B 预览', () => {
  const keepTools = ['task_board_get', 'job_output', 'terminal_read', 'ask_user_question']
  for (const name of keepTools) {
    assert.equal(KNOWN_READONLY_TOOLS.has(name), true, `${name} 应同时在 KNOWN_READONLY_TOOLS 中`)
    assert.equal(COMPACT_TOOL_KEEP.has(name), true, `${name} 应同时在 COMPACT_TOOL_KEEP 中`)
  }
  const largePayload = tag => `${tag}_START_` + 'x'.repeat(2400) + `_${tag}_END`
  const messages = [
    { role: 'user', human: true, content: '核对任务板、后台作业与问答状态' },
    ...keepTools.map(name => ({ role: 'tool', name, args: '{}', content: largePayload(name), isError: false })),
    { role: 'tool', name: 'read', args: '{"path":"a.log"}', content: largePayload('plain_read'), isError: false },
    // 尾部再放两条普通工具调用，确保上述工具不在 recentToolIndices（最近 2 条）内
    { role: 'tool', name: 'read', args: '{"path":"tail1.txt"}', content: 'tail1', isError: false },
    { role: 'tool', name: 'read', args: '{"path":"tail2.txt"}', content: 'tail2', isError: false },
    { role: 'assistant', content: '已核对完毕。' },
  ]
  const opts = { contextMode: 'compact', strategy: 'smart' }
  const inventory = buildEvidenceInventory(messages, opts)
  const allocation = allocateDynamicBudget(messages, inventory, 320_000, opts)

  for (const name of keepTools) {
    const item = inventory.items.find(entry => entry.name === name)
    assert.ok(item, `清单应包含 ${name}`)
    assert.equal(item.level, 'required_evidence', `${name} 必须归入 required_evidence`)
    const delivered = allocation.trim.messages.find(msg => msg.name === name)
    assert.ok(delivered, `输出消息应保留 ${name}`)
    assert.notEqual(delivered.compacted, true, `${name} 不得被压缩`)
    assert.equal(delivered.content, largePayload(name), `${name} 应完整保留超 1200B 输出`)
  }

  const plainReadItem = inventory.items.find(entry => entry.name === 'read' && entry.totalBytes > 2000)
  assert.equal(plainReadItem?.level, 'optional_history', '普通超长只读工具在 compact + smart 下应归入 optional_history')
  const compactedRead = allocation.trim.messages.find(msg => msg.name === 'read' && msg.args === '{"path":"a.log"}')
  assert.equal(compactedRead?.compacted, true, '普通超长只读工具应被压缩为 1200B 预览')
  assert.ok(!compactedRead.content.includes('_plain_read_END'), '普通只读工具预览不应保留尾部')
})
