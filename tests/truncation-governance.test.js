import assert from 'node:assert/strict'
import test from 'node:test'

import { requestAdvisor } from '../src/advisor-client.js'
import { normalizeConfig } from '../src/config.js'
import {
  extractDefaultMaxTokens,
  extractReasoningMetadata,
  extractVerifiedContextWindow,
  extractVerifiedMaxOutputTokens,
  resolveEffectiveMaxOutputTokens,
  resolveRouteCapacity,
} from '../src/context-budget.js'
import { readModelMetadata } from '../src/dsh-go/model-catalog.js'
import { buildEvidenceInventory } from '../src/evidence-inventory.js'
import { applyEditedPayload, prepareAdvisorOutbound } from '../src/outbound.js'
import { createRuntime } from '../src/runtime.js'
import { isShadowVerifier } from '../src/stuck-detector.js'
import { createTool } from '../src/tool.js'

const normalized = raw => normalizeConfig(raw).config

test('readModelMetadata 优先读取 DSH resolveModelInfo 的嵌套 contextWindow、defaultMaxTokens 与 reasoning', async () => {
  const ctx = {
    llm: {
      listModels: async () => [{ provider: 'custom-claude', id: 'claude-opus-5-5', name: 'Opus 5.5' }],
      resolveModelInfo: async (provider, model) => ({
        provider,
        id: model,
        name: 'Claude Opus 5.5',
        context: { contextWindow: 1_000_000 },
        defaultMaxTokens: 128_000,
        reasoning: {
          efforts: [{ id: 'low', name: 'Low' }, { id: 'high', name: 'High' }],
          defaultEffort: 'high',
        },
      }),
    },
  }
  const meta = await readModelMetadata(ctx, 'custom-claude', 'claude-opus-5-5')
  assert.equal(meta.contextWindow, 1_000_000)
  assert.equal(meta.context?.contextWindow, 1_000_000)
  assert.equal(meta.defaultMaxTokens, 128_000)
  assert.deepEqual(meta.reasoning?.efforts, ['low', 'high'])
  assert.equal(meta.reasoning?.defaultEffort, 'high')

  const cap = resolveRouteCapacity({ modelInfo: meta })
  assert.equal(cap.contextWindow, 1_000_000)
  // defaultMaxTokens 为适配器默认值，保留在 defaultMaxTokens，不当作硬上限 maxOutputTokens
  assert.equal(cap.maxOutputTokens, 0)
  assert.equal(cap.defaultMaxTokens, 128_000)
  assert.equal(cap.windowSource, 'catalog')
  assert.equal(cap.estimated, false)
  assert.equal(cap.supportsReasoning, true)
  assert.equal(cap.defaultReasoningEffort, 'high')
})

test('readModelMetadata 在 resolveModelInfo 缺失、抛错或身份不匹配时回退，并对部分字段合并', async () => {
  const ctxFallback = {
    llm: {
      resolveModelInfo: async () => { throw new Error('not supported') },
      listModels: async () => [{ provider: 'p', id: 'm', name: 'M', contextWindow: 200_000, maxOutputTokens: 32_768, maxTokens: 8_192 }],
    },
  }
  const meta = await readModelMetadata(ctxFallback, 'p', 'm')
  assert.equal(extractVerifiedContextWindow(meta), 200_000)
  assert.equal(extractVerifiedMaxOutputTokens(meta), 32_768)
  assert.equal(extractDefaultMaxTokens(meta), 8_192)

  // 身份不匹配（resolver 返回别的模型）必须拒绝并回退 listModels
  const ctxMismatch = {
    llm: {
      resolveModelInfo: async () => ({ provider: 'other', id: 'huge-model', context: { contextWindow: 2_000_000 } }),
      listModels: async () => [{ provider: 'p', id: 'm', name: 'M', contextWindow: 128_000 }],
    },
  }
  const safeMeta = await readModelMetadata(ctxMismatch, 'p', 'm')
  assert.equal(safeMeta.provider, 'p')
  assert.equal(safeMeta.id, 'm')
  assert.equal(extractVerifiedContextWindow(safeMeta), 128_000)

  // 部分字段合并：resolveModelInfo 仅返回窗口，listModels 补齐 maxOutputTokens 与 supportsThinking
  const ctxMerge = {
    llm: {
      resolveModelInfo: async () => ({ provider: 'p', id: 'm', context: { contextWindow: 500_000 } }),
      listModels: async () => [{ provider: 'p', id: 'm', name: 'M', maxOutputTokens: 64_000, supportsThinking: true }],
    },
  }
  const merged = await readModelMetadata(ctxMerge, 'p', 'm')
  assert.equal(extractVerifiedContextWindow(merged), 500_000)
  assert.equal(extractVerifiedMaxOutputTokens(merged), 64_000)
  assert.equal(merged.supportsThinking, true)
})

test('resolveEffectiveMaxOutputTokens 为思考模型与 audit 自动预留推理空间，并尊重显式 maxOutputTokens', () => {
  const implicit = normalized({})
  assert.equal(implicit.maxOutputTokens, 4096)
  assert.equal(implicit.maxOutputTokensExplicit, false)
  assert.equal(normalized(implicit).maxOutputTokensExplicit, false)

  const thinkingCap = resolveRouteCapacity({
    modelInfo: {
      context: { contextWindow: 1_000_000 },
      defaultMaxTokens: 128_000,
      reasoning: { efforts: [{ id: 'low' }, { id: 'medium' }, { id: 'high' }], defaultEffort: 'high' },
    },
  })

  // 未显式配置 maxOutputTokens：按思考档位自动扩容，避免思考链耗尽 2048/4096 硬顶
  assert.equal(resolveEffectiveMaxOutputTokens({ config: implicit, routeCapacity: thinkingCap, reasoningEffort: 'high', channel: 'tool' }), 16_384)
  assert.equal(resolveEffectiveMaxOutputTokens({ config: implicit, routeCapacity: thinkingCap, reasoningEffort: 'medium', channel: 'tool' }), 12_288)
  assert.equal(resolveEffectiveMaxOutputTokens({ config: implicit, routeCapacity: thinkingCap, reasoningEffort: 'low', channel: 'tool' }), 8_192)
  // 路由默认带思考（未传 reasoningEffort）也应自动预留
  assert.equal(resolveEffectiveMaxOutputTokens({ config: implicit, routeCapacity: thinkingCap, reasoningEffort: '', channel: 'tool' }), 16_384)
  // 显式关闭思考时回到基础值
  assert.equal(resolveEffectiveMaxOutputTokens({ config: implicit, routeCapacity: thinkingCap, reasoningEffort: 'off', channel: 'tool' }), 4_096)
  // 非思考模型的 audit 通道默认 8192（完整 JSON 契约）
  const plainCap = resolveRouteCapacity({ modelInfo: { context: { contextWindow: 200_000 }, defaultMaxTokens: 32_768 } })
  assert.equal(resolveEffectiveMaxOutputTokens({ config: implicit, routeCapacity: plainCap, channel: 'tool' }), 4_096)
  assert.equal(resolveEffectiveMaxOutputTokens({ config: implicit, routeCapacity: plainCap, channel: 'audit' }), 8_192)

  // 显式配置 maxOutputTokens 严格尊重用户值，且钳制在模型声明上限内
  const explicit = normalized({ maxOutputTokens: 2048 })
  assert.equal(explicit.maxOutputTokensExplicit, true)
  assert.equal(resolveEffectiveMaxOutputTokens({ config: explicit, routeCapacity: thinkingCap, reasoningEffort: 'high', channel: 'tool' }), 2_048)

  // defaultMaxTokens: 4096 是适配器默认值而非硬上限，绝不应把思考模型压回 4096
  const lowDefaultCap = resolveRouteCapacity({
    modelInfo: {
      context: { contextWindow: 1_000_000 },
      defaultMaxTokens: 4096,
      reasoning: { defaultEffort: 'high' },
    },
  })
  assert.equal(resolveEffectiveMaxOutputTokens({ config: implicit, routeCapacity: lowDefaultCap, reasoningEffort: '', channel: 'tool' }), 16_384)

  // 模型支持思考但 defaultEffort=off 且未显式指定思考时，不过度预留 16384
  const offDefaultCap = resolveRouteCapacity({
    modelInfo: {
      context: { contextWindow: 1_000_000 },
      reasoning: { efforts: [{ id: 'off' }, { id: 'high' }], defaultEffort: 'off' },
    },
  })
  assert.equal(resolveEffectiveMaxOutputTokens({ config: implicit, routeCapacity: offDefaultCap, reasoningEffort: '', channel: 'tool' }), 4_096)

  // 显式 maxInputTokens: 100 必须约束有效输出上限，不得绕过扩到 16384
  const tinyInputCfg = normalized({ maxInputTokens: 100 })
  assert.equal(resolveEffectiveMaxOutputTokens({ config: tinyInputCfg, routeCapacity: thinkingCap, reasoningEffort: 'high', channel: 'tool' }), 100)

  // 小模型硬输出上限（maxOutputTokens）与小窗口安全夹逼
  const smallCap = resolveRouteCapacity({ modelInfo: { context: { contextWindow: 32_000 }, maxOutputTokens: 6_000, supportsThinking: true } })
  assert.equal(resolveEffectiveMaxOutputTokens({ config: implicit, routeCapacity: smallCap, reasoningEffort: 'high', channel: 'tool' }), 6_000)
  const tinyWindowCap = resolveRouteCapacity({ modelInfo: { context: { contextWindow: 24_000 }, maxOutputTokens: 32_000, supportsThinking: true } })
  assert.equal(resolveEffectiveMaxOutputTokens({ config: implicit, routeCapacity: tinyWindowCap, reasoningEffort: 'high', channel: 'tool' }), 6_000)

  // 旧配置仅传小 maxInputTokens 且未显式设 maxOutputTokens 时平滑兼容不报错
  const legacy = normalizeConfig({ maxInputTokens: 3000 })
  assert.equal(legacy.ok, true)
  assert.equal(legacy.config.maxOutputTokens, 3000)
  assert.equal(extractReasoningMetadata({ supportsThinking: true }).supportsReasoning, true)
})

test('旧版持久化的 2048/6000 输出输入上限与 120000/2000 上下文旧值退出，预算按模型能力和推理档位计算', () => {
  const thinkingCap = resolveRouteCapacity({
    modelInfo: {
      context: { contextWindow: 200_000 },
      maxOutputTokens: 32_768,
      reasoning: { efforts: [{ id: 'low' }, { id: 'medium' }, { id: 'high' }], defaultEffort: 'medium' },
    },
  })
  const legacyRaw = {
    maxInputTokens: 6000,
    maxOutputTokens: 2048,
    maxConversationBytes: 120_000,
    maxEvents: 2000,
    reasoningEffort: 'medium',
  }
  const unmigrated = normalizeConfig(legacyRaw).config
  assert.equal(unmigrated.maxConversationBytesExplicit, true)
  assert.equal(unmigrated.maxEvents, 2000)
  const migrated = normalizeConfig(legacyRaw, { migrateLegacyPersistedBudgets: true }).config

  assert.equal(migrated.maxInputTokensExplicit, false, '旧的 6000 输入上限不得再钳制输出预算')
  assert.equal(migrated.maxOutputTokensExplicit, false, '旧的 2048 输出上限不得再锁死预算')
  assert.equal(migrated.maxOutputTokens, 4096)
  assert.equal(migrated.maxConversationBytesExplicit, false, '旧的 120000 对话上限让位给按模型窗口计算的自适应预算')
  assert.equal(migrated.maxConversationBytes, 120_000)
  assert.equal(migrated.maxEvents, 4000, '旧的 2000 事件窗口回到当前默认 4000')
  assert.equal(resolveEffectiveMaxOutputTokens({ config: migrated, routeCapacity: thinkingCap, reasoningEffort: 'low', channel: 'tool' }), 8_192)
  assert.equal(resolveEffectiveMaxOutputTokens({ config: migrated, routeCapacity: thinkingCap, reasoningEffort: 'medium', channel: 'tool' }), 12_288)
  assert.equal(resolveEffectiveMaxOutputTokens({ config: migrated, routeCapacity: thinkingCap, reasoningEffort: 'high', channel: 'tool' }), 16_384)
  assert.equal(legacyRaw.maxOutputTokens, 2048, '迁移不得改写原始配置对象')

  // 模型的输出硬上限与窗口仍然钳制自动预算。
  const smallerModel = resolveRouteCapacity({
    modelInfo: {
      context: { contextWindow: 200_000 },
      maxOutputTokens: 10_000,
      reasoning: { efforts: [{ id: 'low' }, { id: 'medium' }, { id: 'high' }], defaultEffort: 'medium' },
    },
  })
  assert.equal(resolveEffectiveMaxOutputTokens({ config: migrated, routeCapacity: smallerModel, reasoningEffort: 'high', channel: 'tool' }), 10_000)
  assert.equal(resolveEffectiveMaxOutputTokens({ config: migrated, routeCapacity: smallerModel, reasoningEffort: 'low', channel: 'tool' }), 8_192)

  // 非旧默认值的显式上限仍由用户掌控。
  const explicit = normalizeConfig({
    maxInputTokens: 6000,
    maxOutputTokens: 6000,
    maxConversationBytes: 200_000,
    maxEvents: 3000,
  }, { migrateLegacyPersistedBudgets: true }).config
  assert.equal(explicit.maxOutputTokensExplicit, true)
  assert.equal(explicit.maxConversationBytesExplicit, true)
  assert.equal(explicit.maxConversationBytes, 200_000)
  assert.equal(explicit.maxEvents, 3000)
  assert.equal(resolveEffectiveMaxOutputTokens({ config: explicit, routeCapacity: thinkingCap, reasoningEffort: 'high', channel: 'tool' }), 6_000)
})

test('长会话历史工具受有界最近窗口保护：60 条旧工具不虚撑分母，但紧邻短跟进前的 deploy_prod/edit_file 不被静默省略', () => {
  const messages = [{ role: 'user', human: true, content: '最初任务：排查系统故障' }]
  // 模拟 30 轮历史工程操作（每轮 pwsh + edit_file，合计 60 条历史工具消息，约 240 KB）
  for (let i = 0; i < 30; i += 1) {
    messages.push({ role: 'tool', name: 'pwsh', args: JSON.stringify({ command: `echo step-${i}` }), content: 'h'.repeat(2000), isError: i % 5 === 0 })
    messages.push({ role: 'tool', name: 'edit_file', args: JSON.stringify({ path: `src/mod${i}.js` }), content: 'e'.repeat(2000) })
  }
  // 最新人工请求与当前轮工具证据
  messages.push({ role: 'user', human: true, content: '请检查最新这一轮的修复是否正确' })
  messages.push({ role: 'tool', name: 'pwsh', args: JSON.stringify({ command: 'npm test' }), content: 'all 10 tests passed' })
  messages.push({ role: 'assistant', content: '已完成修复并通过测试。' })

  const inv = buildEvidenceInventory(messages, { strategy: 'smart', contextMode: 'compact' })
  // 必要集有界：2 条人工消息 + 最近 3 条紧邻历史关键工具 + 1 条当前轮 pwsh + 1 条最新助手 = 7 条（远小于 64 条）
  assert.equal(inv.requiredTotal, 7)
  assert.equal(inv.items[1].level, 'relevant_background')
  assert.equal(inv.items[2].level, 'relevant_background')
  assert.equal(inv.items[60].level, 'required_evidence')
  assert.equal(inv.items[inv.items.length - 2].level, 'required_evidence')

  // 即便在 120 KB 预算下，更早 57 条历史工具软收敛为 compacted，不误报 partial / input_truncated
  const out = prepareAdvisorOutbound(messages, {
    channel: 'tool',
    contextMode: 'compact',
    strategy: 'smart',
    maxConversationBytes: 120_000,
    maxConversationBytesExplicit: true,
    maxOutputTokens: 4096,
    phase: 'final',
    advisorMode: 'review',
  })
  assert.equal(out.payloadTruncated, false)
  assert.equal(out.inputTruncation, undefined)
  assert.equal(out.coverage.requiredTotal, 7)
  assert.equal(out.coverage.requiredCovered, 7)
  assert.equal(out.coverage.status, 'compacted')

  // 短跟进场景：上一轮 46KB 未知 MCP deploy_prod 在 4KB 紧预算下被裁/省略时，必须诚实标 partial + input_truncated
  const shortFollowup = prepareAdvisorOutbound([
    { role: 'user', human: true, content: '发布上线' },
    { role: 'tool', name: 'deploy_prod', args: '{"env":"prod"}', content: 'D'.repeat(46_000) },
    { role: 'user', human: true, content: 'continue?' },
    { role: 'assistant', content: '继续处理中' },
  ], {
    channel: 'tool',
    contextMode: 'compact',
    strategy: 'smart',
    maxConversationBytes: 4_000,
    maxConversationBytesExplicit: true,
    maxOutputTokens: 4096,
    phase: 'final',
    advisorMode: 'review',
  })
  assert.equal(shortFollowup.payloadTruncated, true)
  assert.equal(shortFollowup.coverage.status, 'partial')
  assert.ok(shortFollowup.coverage.gaps.includes('budget_trim'))
})

test('focus_too_long 在同一轮内限流落盘（最多 3 条），防止循环调用刷爆决策日志挤掉日预算账本', async () => {
  const logged = []
  const runtime = createRuntime()
  runtime.recordAdvisorCall = (sid, entry) => { logged.push({ sid, entry }) }
  const config = normalized({
    enabled: true,
    provider: 'custom-claude',
    model: 'claude-opus-5-5',
    confirmBeforeSend: false,
    routeContract: 'allow-unverified',
  })
  const tool = createTool({ llm: {} }, () => config, runtime)
  const agent = { session: { id: 's-flood', header: { origin: 'user' } } }
  const exec = () => ({
    agent,
    signal: new AbortController().signal,
    modelSelection: { provider: 'openai', model: 'gpt-5' },
  })
  const hugeFocus = '超'.repeat(2100)
  for (let i = 0; i < 20; i += 1) {
    const res = await tool.execute({ phase: 'solve', focus: hugeFocus }, exec())
    assert.equal(res.status, 'not_applicable')
    assert.equal(res.reason, 'focus_too_long')
  }
  assert.equal(logged.length, 3, '同轮连续 20 次 focus_too_long 最多落盘 3 条，保护已派发账本')
})

test('tool 通道端到端：通过 resolveModelInfo 激活思考 maxTokens=16384、320KB 自适应预算与 maxEvents 透传，并记录空正文截断明细', async () => {
  const preparedCalls = []
  const sentPayloads = []
  const observedMaxEvents = []
  let finishKind = 'stop'
  let replyText = '1. Verdict: looks good.\n2. Risks: none.\n3. Next: ship it.'

  const bigCurrentContent = 'X'.repeat(180_000) + '_TAIL_OK'
  const rawEvents = [
    { seq: 1, type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '请复核大证据' }] } },
    ...Array.from({ length: 2400 }, (_, i) => ({
      seq: 2 + i,
      type: 'assistant/message',
      data: { message: { content: [{ type: 'text', text: `step-${i}` }] } },
    })),
    { seq: 3000, type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '核查最后改动' }] } },
    { seq: 3001, type: 'tool/call', data: { callId: 'c1', name: 'edit_file', arguments: '{"path":"a.js"}' } },
    { seq: 3002, type: 'tool/result', data: { message: { role: 'tool', source: { kind: 'tool', callId: 'c1' }, content: [{ type: 'text', text: bigCurrentContent }] } } },
    { seq: 3003, type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '改好了' }] } } },
  ]

  const ctx = {
    get(name) {
      if (name === 'sessionQuery') {
        return {
          async observeSession() {
            observedMaxEvents.push(rawEvents.length)
            return { events: rawEvents, dispose() {} }
          },
        }
      }
      return undefined
    },
    llm: {
      async listModels() {
        return [{ provider: 'custom-claude', id: 'claude-opus-5-5', name: 'Claude Opus 5.5' }]
      },
      async resolveModelInfo(provider, model) {
        return {
          provider,
          id: model,
          name: 'Claude Opus 5.5',
          context: { contextWindow: 1_000_000 },
          defaultMaxTokens: 128_000,
          reasoning: { efforts: [{ id: 'low' }, { id: 'high' }], defaultEffort: 'high' },
        }
      },
      async prepareCall(opts) {
        preparedCalls.push(opts)
        return {
          config: opts,
          stream(req) {
            sentPayloads.push(req.messages[0].content[0].text)
            return (async function* () {
              if (replyText) yield { type: 'text-delta', index: 0, text: replyText }
              yield { type: 'usage', usage: { inputTokens: 12000, outputTokens: 2048, totalTokens: 14048, reasoningTokens: 2048 } }
              yield { type: 'finish', reason: { kind: finishKind } }
            })()
          },
        }
      },
    },
  }

  const runtime = createRuntime()
  const config = normalized({
    enabled: true,
    provider: 'custom-claude',
    model: 'claude-opus-5-5',
    reasoningEffort: 'high',
    strategy: 'breakthrough',
    confirmBeforeSend: false,
    routeContract: 'allow-unverified',
  })
  const tool = createTool(ctx, () => config, runtime)
  const agent = { session: { id: 's-trunc', header: { origin: 'user' } } }
  const exec = () => ({
    agent,
    signal: new AbortController().signal,
    modelSelection: { provider: 'openai', model: 'gpt-5' },
  })

  // 1) 正常完成：验证 maxTokens=16384、180KB 当前证据完整送达且 2400 条事件未触发 source_overflow（maxEvents=4000 生效）
  const okRes = await tool.execute({ phase: 'solve', focus: '核对大证据是否完整' }, exec())
  assert.equal(okRes.status, 'ok')
  assert.equal(preparedCalls[0].maxTokens, 16_384)
  assert.ok(sentPayloads[0].includes('_TAIL_OK'), '180KB 当前证据应在 320KB 自适应预算内完整送达')
  assert.equal(okRes.payloadTruncated, undefined)
  assert.equal(okRes.coverage.unknownDenominator, false)
  assert.equal(okRes.coverage.status, 'compacted')
  assert.equal(observedMaxEvents.length, 1)

  // 2) 空正文截断失败：验证记录 outputTruncation 与可操作提示
  finishKind = 'max-tokens'
  replyText = ''
  const truncRes = await tool.execute({ phase: 'solve', focus: '验证空正文截断诊断' }, exec())
  assert.equal(truncRes.status, 'truncated')
  assert.equal(truncRes.truncated, true)
  assert.deepEqual(truncRes.outputTruncation?.causes, ['max_tokens'])
  assert.equal(truncRes.outputTruncation?.maxOutputTokens, 16_384)
  assert.equal(truncRes.outputTruncation?.collectedChars, 0)
  assert.match(truncRes.failureText ?? '', /maxTokens=16384/)
})

test('isShadowVerifier 兼容安全前置 cd && 与环境变量赋值，同时继续拒绝掩盖退出码的复合命令', () => {
  // 允许的安全形式
  for (const cmd of [
    'npm test',
    'cd consult-advisor && npm test',
    'cd /d "C:/repo/my app" && pytest -q',
    'pushd sub && node --test tests/a.test.js',
    'NODE_ENV=test node --test',
    'CI=1 PYTHONPATH=. python -m pytest',
    'cd packages/core && NODE_ENV=test pnpm test',
    'cross-env NODE_ENV=test vitest run',
    'py -3.12 -m pytest',
    'uv run pytest',
  ]) {
    assert.equal(isShadowVerifier(cmd), true, `应识别安全验证命令：${cmd}`)
  }
  // 严禁的复合/旁路形式
  for (const cmd of [
    'npm test || true',
    'npm test && echo ok',
    'npm test; echo ok',
    'npm test | head -n 5',
    'cd a && cd b && npm test',
    'cd a && echo done',
    'echo hi && npm test',
    '$(npm test)',
    'npm test &',
    'npm test\necho ok',
  ]) {
    assert.equal(isShadowVerifier(cmd), false, `应拒绝非安全验证命令：${cmd}`)
  }
})

test('advisor-client: collection_limit 与 sawToolCall 均主动 abort 上游信号且保留已收正文/用量', async () => {
  let upstreamAbortedOnOverflow = false
  let abortReasonOnOverflow
  const ctxOverflow = {
    llm: {
      async prepareCall(opts) {
        return {
          config: opts,
          stream(req) {
            req.signal.addEventListener('abort', () => {
              upstreamAbortedOnOverflow = true
              abortReasonOnOverflow = req.signal.reason
            })
            return (async function* () {
              yield { type: 'usage', usage: { inputTokens: 1000, outputTokens: 500, totalTokens: 1500 } }
              yield { type: 'text-delta', index: 0, text: 'A'.repeat(70_000) }
              if (req.signal.aborted) throw new Error('aborted by consumer')
              yield { type: 'finish', reason: { kind: 'stop' } }
            })()
          },
        }
      },
    },
  }
  const caller = new AbortController()
  const overflowRes = await requestAdvisor(ctxOverflow, {
    provider: 'custom-claude',
    model: 'claude-opus-5-5',
    maxTokens: 4096,
    payloadText: 'hello',
    signal: caller.signal,
  })
  assert.equal(upstreamAbortedOnOverflow, true, '触发 collection_limit 必须主动 abort 上游流')
  assert.equal(abortReasonOnOverflow, 'collection_limit')
  assert.equal(overflowRes.status, 'ok')
  assert.equal(overflowRes.truncated, true)
  assert.equal(overflowRes.truncationReason, 'collection_limit')
  assert.equal(overflowRes.text.length, 65_536)
  assert.equal(overflowRes.usage?.totalTokens, 1500)

  let upstreamAbortedOnTool = false
  const ctxTool = {
    llm: {
      async prepareCall(opts) {
        return {
          config: opts,
          stream(req) {
            req.signal.addEventListener('abort', () => { upstreamAbortedOnTool = true })
            return (async function* () {
              yield { type: 'tool-call-start', index: 0, id: 'tc1', name: 'bash' }
              if (req.signal.aborted) throw new Error('aborted by consumer')
            })()
          },
        }
      },
    },
  }
  const toolRes = await requestAdvisor(ctxTool, {
    provider: 'custom-claude',
    model: 'claude-opus-5-5',
    maxTokens: 4096,
    payloadText: 'hello',
    signal: caller.signal,
  })
  assert.equal(upstreamAbortedOnTool, true, '触发 sawToolCall 必须主动 abort 上游流')
  assert.equal(toolRes.status, 'invalid_output')
  assert.equal(toolRes.reason, 'advisor_emitted_tool_call')
})

test('applyEditedPayload 无尾注截断时严格扣除 marker 长度，最终字节不超过 maxBytes', () => {
  const edited = '中'.repeat(500)
  const res = applyEditedPayload(edited, { maxConversationBytes: 400, redactBeforeSend: false, secretPolicy: 'mask' })
  assert.equal(res.blocked, false)
  assert.equal(res.truncated, true)
  assert.ok(Buffer.byteLength(res.text, 'utf8') <= 400, `最终外发字节 ${Buffer.byteLength(res.text, 'utf8')} 不得超过 400`)
  assert.ok(res.text.includes('cut off here at the conversation size limit'))
})
