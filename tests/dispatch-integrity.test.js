import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeConfig } from '../src/config.js'
import { createRuntime } from '../src/runtime.js'
import { createTool } from '../src/tool.js'
import { createFinalReviewHook } from '../src/final-review.js'
import { createProactivePreStep } from '../src/proactive.js'
import { renderResult } from '../src/result.js'

const main = { provider: 'local', model: 'main' }
const channels = ['tool', 'proactive', 'final']
const fallback = { fallbackRoute: 'remote/second' }
const image = () => ({ type: 'image', mediaType: 'image/png', data: 'A'.repeat(40) })

async function run(channel, opts = {}) {
  const cards = [], sent = [], notices = [], injected = [], appended = [], records = []
  const runtime = createRuntime({ insights: { record(entry) { records.push(entry) } } })
  const session = {
    id: 's',
    header: { delegationDepth: 0, isSeeded: false },
    append(type, data) {
      if (type === 'user/message') {
        appended.push(data)
        notices.push(data)
      }
    },
  }
  const agent = {
    session,
    model: { current: () => main },
    inject: m => {
      injected.push(m)
      notices.push(m)
    },
  }
  const config = { ...normalizeConfig({ enabled: true, provider: 'remote', model: 'first',
    strategy: channel === 'proactive' ? 'proactive' : 'minimax', reviewEverySteps: 2,
    confirmBeforeSend: true, finalReview: true, reviewProfile: 'security',
  }).config, ...opts.config }
  const content = [{ type: 'text', text: opts.userText ?? 'Review this change.' }]
  if (opts.image) content.push(opts.image)
  for (const event of [
    { type: 'turn/start', data: { turn: 1 } },
    { type: 'user/message', data: { source: { kind: 'user' }, content } },
    { type: 'tool/call', data: { name: 'edit', callId: 'c1', arguments: '{}' } },
    { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'Done.' }] } } },
    { type: 'step/end', data: {} }, { type: 'step/end', data: {} },
  ]) runtime.recordSessionEvent(session, event, 100)
  const ctx = {
    get: () => undefined,
    userQuestions: { async ask({ questions }) {
      cards.push(questions[0])
      opts.onAsk?.(config, cards.length)
      const answers = [{ id: questions[0].id, selected: [opts.decline === cards.length ? '不发送' : '发送这一次'] }]
      if (opts.edit && cards.length === 1) answers.push({ id: questions[1].id, custom: opts.edit })
      return { answers }
    } },
    llm: { async prepareCall(route) {
      return { config: { ...route, ...opts.resolved }, async *stream(request) {
        sent.push(request)
        if (opts.thrown && sent.length === 1) throw opts.thrown
        for (let i = 0; i < opts.attempts; i++) request.agyOnEvent({ kind: 'init' })
        if (opts.failure && sent.length === 1) {
          yield { type: 'finish', reason: { kind: 'error', failure: opts.failure } }
          return
        }
        const text = opts.reply ?? '[concern] Check for duplicates.'
        yield { type: 'text-delta', index: 0, text }
        if (opts.overflow) yield { type: 'text-delta', index: 0, text: ' '.repeat(65537) }
        if (opts.blocks) yield { type: 'block-end', index: 1, block: { type: 'text', text: ' '.repeat(65536) } }
        yield { type: 'finish', reason: { kind: opts.finish ?? 'stop' } }
      } }
    } },
  }
  const deps = { ctx, readConfig: () => ({ ...config }), routeOf: () => ({ ...config }), runtime, activeForStep: () => true }
  const payload = { agent, turn: 1, step: 2, signal: new AbortController().signal, modelSelection: main }
  let result
  if (channel === 'tool') {
    result = await createTool(ctx, deps.readConfig, runtime).execute({ phase: opts.phase ?? 'solve' }, payload)
  } else if (channel === 'proactive') {
    const decision = await createProactivePreStep(deps)(payload, async () => ({ kind: 'enter', messages: [] }))
    notices.push(...decision.messages)
  } else await createFinalReviewHook(deps)(payload)
  return { cards, sent, notices, injected, appended, records, result, runtime, session }
}

function covered({ runtime, session }, channel) {
  if (channel === 'proactive') return runtime.proactiveActivityDeltaOf(session) === 0
  const work = runtime.reviewWorkState(session)
  return channel === 'tool' ? work.advisorSawAllWork : work.sinceReview === 0
}

const strict = { provider: 'antigravity', routeTransport: 'cli', routeContract: 'single-dispatch' }
test('B2 部分建议仍占用成功额度；同时显示输入、输出与缺图原因', async () => {
  const { runtime, result } = await run('tool', {
    reply: 'NO_CONCERNS', finish: 'max-tokens', edit: 'a'.repeat(2048), image: image(),
    config: { maxConversationBytes: 1024, outboundImagesEnabled: false },
  })
  assert.equal(runtime.successCountOf('s#1'), 1)
  assert.deepEqual(result.partialReasons, ['max_tokens', 'input_truncated', 'images_missing'])
  assert.equal(result.verdict, 'insufficient_evidence')
  assert.match(renderResult(null, result)[0].text, /Partial review/)
  assert.doesNotMatch(result.advice, /NO_CONCERNS/)
})

test('历史输入截断：仅有汇总标记时提示原因未知，不猜测具体限制', () => {
  for (const flags of [{ payloadTruncated: true }, { partial: true, partialReasons: ['input_truncated'] }]) {
    const text = renderResult({}, { status: 'ok', advice: 'Check.', ...flags })[0].text
    assert.match(text, /truncation cause unknown/i)
    assert.doesNotMatch(text, /24KB|2KB|budget|edited payload/)
  }
})

test('B1 流抛出带图片错误码的 401 时不去图重发', async () => {
  const { sent } = await run('tool', { image: image(), thrown: { statusCode: 401, code: 'UNSUPPORTED_IMAGE' } })
  assert.equal(sent.length, 1)
})

test('图片超过宿主路由预算时移除最旧图片后重试，并如实报告缺图', async () => {
  const error = Object.assign(new Error('request images exceed the route image budget; 1 more oldest occurrence(s) must be offloaded.'), {
    code: 'IMAGE_OFFLOAD_REQUIRED',
    failure: { code: 'IMAGE_OFFLOAD_REQUIRED', message: 'request images exceed the route image budget', offloadImages: 1 },
  })
  const attached = image()
  attached.attachment = { attachmentId: `sha256:${'a'.repeat(64)}`, bytes: 100, mediaType: 'image/png', width: 10, height: 10 }
  const results = await run('tool', { thrown: error, image: attached })
  assert.equal(results.sent.length, 2)
  const imageBlocks = request => request.messages[0].content.filter(block => block.type === 'image')
  assert.equal(imageBlocks(results.sent[0]).length, 1, '首次请求仍带图')
  assert.equal(imageBlocks(results.sent[1]).length, 0, '重试已移除指定数量的最旧图片')
  assert.match(results.sent[1].messages[0].content[0].text, /oldest image\(s\) were omitted/)
  assert.equal(results.result.status, 'ok')
  assert.ok(results.result.partialReasons?.includes('images_missing'))
})
for (const end of ['stop', 'max-tokens', 'overflow']) {
  for (const attempts of [0, 1, 2]) {
    for (const reply of ['NO_CONCERNS', '[nit] minor', '[blocker] missing test']) {
      test(`B2 ${end} × ${attempts} × ${reply}`, async () => {
        const opts = { config: strict, attempts, reply, finish: end, overflow: end === 'overflow' }
        const tool = await run('tool', opts)
        if (attempts !== 1) {
          assert.equal(tool.result.reason, attempts === 0 ? 'route_unobserved' : 'route_redispatched')
          assert.equal(tool.result.advice, undefined)
        } else {
          assert.equal(tool.result.status, 'ok')
          assert.equal(tool.result.partial === true, end !== 'stop')
        }
        const complete = attempts === 1 && end === 'stop'
        assert.equal(covered(tool, 'tool'), complete)
        for (const channel of ['proactive', 'final']) {
          const review = await run(channel, opts)
          assert.equal(covered(review, channel), complete)
          const expected = reply === 'NO_CONCERNS' ? 'no_concerns' : reply.startsWith('[nit]') ? 'gated' : 'advice'
          assert.equal(review.records[0].outcome, complete ? expected : attempts === 1 ? 'partial' : 'failed')
          if (attempts === 1 && !complete) {
            const text = review.notices[0].content[0].text
            assert.match(review.notices[0].source.summary, /partial/i)
            assert.match(text, /partial/i)
            if (reply === 'NO_CONCERNS') {
              assert.doesNotMatch(text, /NO_CONCERNS/)
              if (channel === 'final') {
                assert.equal(review.injected.length, 0)
                assert.equal(review.appended.length, 1)
                assert.equal(review.appended[0].source.outcome, 'partial')
              }
            } else assert.ok(text.includes(reply))
          }
        }
      })
    }
  }
}

for (const channel of channels) {
  test(`B1 ${channel}: 宿主准备结果与确认接收方不符时停止`, async () => {
    const result = await run(channel, { resolved: { model: 'main', provider: 'local' } })
    assert.equal(result.sent.length, 0)
  })
  for (const [reason, options] of [
    ['input_truncated', { edit: 'a'.repeat(2048), config: { maxConversationBytes: 1024 } }],
    ['input_truncated', { userText: '字'.repeat(2048), config: { maxConversationBytes: 1024 } }],
    ['images_missing', { image: image(), config: { privacyTier: 'summary' } }],
    ['images_missing', { image: image(), config: { outboundImagesEnabled: false } }],
    ['images_missing', { image: { type: 'image', offloaded: true } }],
    ['images_missing', { image: image(), failure: { status: 400, message: 'Unsupported image input' } }],
    ['insufficient_evidence', { reply: '证据不足，缺少测试输出。' }],
    ['local_clip', { reply: '[nit] ' + '字'.repeat(12000) }],
    ['collection_limit', { blocks: true }],
    ['max_tokens', { config: { ...strict, routeContract: 'allow-unverified' }, attempts: 0, finish: 'max-tokens' }],
  ]) {
    const detail = options.failure ? ' 重发' : options.image?.offloaded ? ' 卸载' : options.userText ? ' 原文' : options.config?.privacyTier ? ' 摘要档' : ''
    test(`B2 ${channel}: ${reason}${detail} 不记完整覆盖`, async () => {
      const review = await run(channel, { reply: 'NO_CONCERNS', ...options })
      assert.equal(covered(review, channel), false)
      assert.equal(review.records[0].outcome, 'partial')
      assert.deepEqual(review.records[0].partialReasons, [reason])
      const detail = review.records[0].inputTruncation
      if (reason === 'input_truncated') {
        assert.deepEqual(detail?.causes, [options.edit ? 'edited_clip' : 'budget_trim'])
        assert.equal(detail.maxConversationBytes, 1024)
        if (channel === 'tool') assert.deepEqual(detail, review.result.inputTruncation)
      } else assert.equal(detail, undefined)
      if (channel === 'tool') assert.deepEqual(review.result.partialReasons, [reason])
      else {
        assert.match(review.notices[0].content[0].text, /partial/i)
        if (channel === 'final') {
          if (!options.reply) {
            assert.equal(review.injected.length, 0)
            assert.equal(review.appended.length, 1)
          } else {
            assert.equal(review.injected.length, 1)
            assert.equal(review.appended.length, 0)
          }
        }
      }
    })
  }
}

for (const channel of channels) {
  test(`B1 ${channel}: 改稿净化后须确认最终正文`, async () => {
    const edit = 'test token: ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ012345'
    const config = { secretPolicy: 'mask' }
    const { cards, sent, records } = await run(channel, { edit, config })
    assert.equal(cards.length, 2)
    const text = sent[0].messages[0].content[0].text
    assert.ok(!text.includes('ghp_'))
    assert.ok(cards[1].detail.includes(text))
    assert.equal(records[0].payloadBytes, Buffer.byteLength(text))
    assert.equal((await run(channel, { edit, config, decline: 2 })).sent.length, 0)
  })
  test(`B1 ${channel}: 备用接收方单独确认，且排除主模型`, async () => {
    for (const status of [429, 503]) {
      const opts = { failure: { status }, config: fallback }
      const { cards, sent } = await run(channel, opts)
      assert.deepEqual(sent.map(x => x.model), ['first', 'second'])
      assert.equal(cards.length, 2)
      assert.match(cards[1].question, /remote\/second/)
      assert.ok(cards[1].detail.includes(sent[1].messages[0].content[0].text))
      assert.equal((await run(channel, { ...opts, decline: 2 })).sent.length, 1)
      const same = await run(channel, { ...opts, config: { fallbackRoute: 'LOCAL/main', confirmBeforeSend: false } })
      assert.equal(same.sent.length, 1)
    }
  })
  test(`B1 ${channel}: 400/401 禁止通用换路`, async () => {
    for (const status of [400, 401]) {
      const { sent } = await run(channel, { config: fallback, failure: { status } })
      assert.equal(sent.length, 1)
    }
  })
  test(`B1 ${channel}: 去图重发预览新正文和实际附件数`, async () => {
    const opts = { image: image(), failure: { status: 400, message: 'Unsupported image input' } }
    const { cards, sent, records } = await run(channel, opts)
    assert.equal(sent[0].messages[0].content.length, 2)
    assert.equal(cards.length, 2)
    assert.match(cards[1].question, /去图/)
    assert.equal(sent[1].messages[0].content.length, 1)
    assert.equal(records[0].payloadBytes, Buffer.byteLength(sent[1].messages[0].content[0].text))
    assert.ok(cards[1].detail.includes(sent[1].messages[0].content[0].text))
    assert.equal((await run(channel, { ...opts, decline: 2 })).sent.length, 1)
  })
  test(`B1 ${channel}: 无状态码的 ATTACHMENT_CORRUPT 也去图重发一次`, async () => {
    const opts = { image: image(), failure: { code: 'ATTACHMENT_CORRUPT', message: 'attachment could not be decoded' } }
    const { cards, sent, records } = await run(channel, opts)
    assert.equal(sent.length, 2, '图片附件被上游拒绝后应以纯文本重发一次')
    assert.equal(sent[0].messages[0].content.length, 2)
    assert.equal(sent[1].messages[0].content.length, 1, '重试不得携带被拒绝的图片')
    assert.equal(cards.length, 2)
    assert.match(cards[1].question, /去图/)
    assert.equal(records[0].outcome, 'partial', '省略图片后的建议必须标为不完整')
    assert.ok(records[0].partialReasons?.includes('images_missing'))
    assert.equal((await run(channel, { ...opts, decline: 2 })).sent.length, 1, '用户拒绝去图重发时不得再发')
  })
  test(`B1 ${channel}: 确认中变更路由或仅替换图片尾部均作废`, async () => {
    const pic = image()
    const changed = await run(channel, { image: pic, onAsk: () => { pic.data = 'A'.repeat(39) + 'B' } })
    assert.equal(changed.sent.length, 0)
    const switched = await run(channel, { onAsk: c => { c.model = 'other' } })
    assert.equal(switched.sent.length, 0)
  })
  test(`B1 ${channel}: 逐字预览真正发出的 system 和正文`, async () => {
    for (const phase of channel === 'tool' ? ['plan', 'solve'] : ['review']) {
      const { cards, sent } = await run(channel, { phase })
      assert.equal(sent.length, 1)
      assert.equal(cards.length, 1)
      assert.ok(cards[0].detail.includes(sent[0].system))
      assert.ok(cards[0].detail.includes(sent[0].messages[0].content[0].text))
    }
  })
}
