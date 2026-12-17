import test from 'node:test'
import assert from 'node:assert/strict'

import { boundSessionEvents, buildConversation, compactConversation, COMPACT_TOOL_KEEP, DEFAULT_MAX_SESSION_EVENTS, formatToolArgs, OMITTED_MARKER, splitBlocks, trimConversation } from '../src/conversation.js'
import { renderConversation } from '../src/outbound.js'
import { mainModelSection } from '../src/policy.js'
import { cutToBytes, cutToBytesKeepingEnds } from '../src/redaction.js'

function events() {
  return [
    { type: 'turn/start', seq: 1, data: { turn: 1 } },
    { type: 'user/message', seq: 2, data: { role: 'user', content: [{ type: 'text', text: '把这两个数组合并，保留原顺序' }], source: { kind: 'user' } } },
    { type: 'assistant/message', seq: 3, data: { message: { role: 'assistant', content: [{ type: 'text', text: '先分组再合并' }] } } },
    { type: 'tool/call', seq: 4, data: { turn: 1, step: 1, callId: 'c1', name: 'read', arguments: '{}' } },
    { type: 'tool/result', seq: 5, data: { turn: 1, step: 1, message: { role: 'tool', source: { kind: 'tool', callId: 'c1' }, content: [{ type: 'text', text: 'def merge(a, b): ...' }] } } },
    { type: 'assistant/message', seq: 6, data: { message: { role: 'assistant', content: [{ type: 'text', text: '已实现' }] } } },
  ]
}

test('重建完整对话：用户、助手、工具结果都在，且保留工具名', () => {
  const conversation = buildConversation(events())
  assert.equal(conversation.messages.length, 4)
  assert.deepEqual(conversation.messages.map(m => m.role), ['user', 'assistant', 'tool', 'assistant'])
  assert.equal(conversation.messages[2].name, 'read')
  assert.ok(conversation.messages[2].content.includes('def merge'))
  assert.equal(conversation.toolResultCount, 1)
  assert.deepEqual(conversation.userMessages, ['把这两个数组合并，保留原顺序'])
})

test('工具结果是完整正文，不再只提取测试摘要', () => {
  const conversation = buildConversation([
    { type: 'user/message', seq: 1, data: { content: [{ type: 'text', text: 'go' }], source: { kind: 'user' } } },
    { type: 'tool/call', seq: 2, data: { callId: 'c1', name: 'bash' } },
    { type: 'tool/result', seq: 3, data: { message: { source: { kind: 'tool', callId: 'c1' }, content: [{ type: 'text', text: '任意输出，包括日志与堆栈' }] } } },
  ])
  assert.ok(conversation.messages[1].content.includes('任意输出'))
})

test('非用户来源的消息不进入对话', () => {
  const conversation = buildConversation([
    { type: 'user/message', seq: 1, data: { content: [{ type: 'text', text: '注入内容' }], source: { kind: 'plugin:other' } } },
    { type: 'user/message', seq: 2, data: { content: [{ type: 'text', text: '真实需求' }], source: { kind: 'user' } } },
  ])
  assert.equal(conversation.messages.length, 1)
  assert.equal(conversation.messages[0].content, '真实需求')
})

test('只有推理没有正文的助手消息不占位', () => {
  const conversation = buildConversation([
    { type: 'user/message', seq: 1, data: { content: [{ type: 'text', text: 'go' }], source: { kind: 'user' } } },
    { type: 'assistant/message', seq: 2, data: { message: { content: [{ type: 'reasoning', text: '内部推理' }] } } },
  ])
  assert.equal(conversation.messages.length, 1)
})

test('图片保留为块并留下占位；已 offload 的图片不再带原块', () => {
  const { text, images } = splitBlocks([
    { type: 'text', text: '看图' },
    { type: 'image', data: 'x' },
    { type: 'image', offloaded: true, attachment: { attachmentId: 'old' } },
  ])
  assert.equal(images.length, 1)
  assert.ok(text.includes('[image]'))
  assert.ok(text.includes('[image (offloaded)]'))
})

test('宿主记录的 image/offload 在重建对话时生效，旧图片不再随顾问请求外发', () => {
  const ref = id => ({ type: 'image', attachment: { attachmentId: id, bytes: 10, mediaType: 'image/png', width: 2, height: 3 } })
  const conversation = buildConversation([
    { type: 'user/message', seq: 1, data: { source: { kind: 'user' }, content: [{ type: 'text', text: '看图' }, ref('a'), ref('b'), ref('c')] } },
    { type: 'image/offload', seq: 2, data: { targets: [{ seq: 1, imageIndexes: [0, 2] }] } },
  ])
  assert.equal(conversation.messages.length, 1)
  assert.equal(conversation.messages[0].offloadedImages, 2)
  assert.deepEqual(conversation.messages[0].images.map(image => image.attachment.attachmentId), ['b'])
  assert.match(conversation.messages[0].content, /\[image \(offloaded\)\][\s\S]*\[image\][\s\S]*\[image \(offloaded\)\]/)
})

test('默认事件窗口覆盖 5641 条事件的真实长会话，不产生 source_overflow', () => {
  assert.equal(DEFAULT_MAX_SESSION_EVENTS, 20_000)
  const events = Array.from({ length: 5641 }, (_, i) => ({ seq: i + 1, type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'x' }] } } }))
  const bounded = boundSessionEvents(events, DEFAULT_MAX_SESSION_EVENTS)
  assert.equal(bounded.overflow, false)
  assert.equal(bounded.droppedEvents, 0)
  assert.equal(bounded.events.length, 5641)
  assert.equal(boundSessionEvents(events, 4000).overflow, true, '显式较小窗口仍按上限裁剪')
})

test('trimConversation 汇总保留消息里的图片块', () => {
  const img1 = { type: 'image', attachment: { attachmentId: 'a1' } }
  const img2 = { type: 'image', attachment: { attachmentId: 'a2' } }
  const messages = [
    { role: 'user', content: 'FIRST', images: [img1] },
    { role: 'assistant', content: 'x'.repeat(4000) },
    { role: 'user', content: 'LAST', images: [img2] },
  ]
  const trim = trimConversation(messages, 1000)
  assert.equal(trim.truncated, true)
  assert.equal(trim.images.length, 2)
})

test('单条超长消息被截断，不会吃掉整个窗口', () => {
  const conversation = buildConversation([
    { type: 'user/message', seq: 1, data: { content: [{ type: 'text', text: 'x'.repeat(100000) }], source: { kind: 'user' } } },
  ])
  assert.ok(Buffer.byteLength(conversation.messages[0].content, 'utf8') < 30000)
  assert.ok(conversation.messages[0].content.includes('truncated'))
})

test('预算足够时原样返回', () => {
  const messages = [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }]
  const trim = trimConversation(messages, 10000)
  assert.equal(trim.truncated, false)
  assert.equal(trim.omitted, 0)
  assert.equal(trim.messages.length, 2)
})

test('超窗时保留首条用户消息与最近消息，中间插入省略标记', () => {
  const messages = [{ role: 'user', content: 'ORIGINAL TASK' }]
  for (let i = 0; i < 200; i += 1) messages.push({ role: 'assistant', content: `m${i} `.repeat(50) })
  const trim = trimConversation(messages, 5000)
  assert.equal(trim.truncated, true)
  assert.ok(trim.omitted > 0)
  assert.equal(trim.messages[0].content, 'ORIGINAL TASK')
  assert.ok(trim.messages.some(m => m.content === OMITTED_MARKER))
  assert.ok(trim.messages.at(-1).content.startsWith('m199'))
})

test('空对话不报错', () => {
  assert.deepEqual(buildConversation([]).messages, [])
  assert.deepEqual(trimConversation([], 1000).messages, [])
  assert.deepEqual(buildConversation(undefined).messages, [])
})

test('compactConversation 压缩早期大段只读工具输出，保留改动/失败与最近两项工具结果', () => {
  const big = 'line\n'.repeat(800)
  const compacted = compactConversation([
    { role: 'user', content: '修 bug' },
    { role: 'tool', name: 'read', content: big, isError: false },
    { role: 'tool', name: 'edit', content: big, isError: false },
    { role: 'tool', name: 'grep', content: big, isError: true },
    { role: 'tool', name: 'read', content: `mid-${big}`, isError: false },
    { role: 'tool', name: 'read', content: `latest1-${big}`, isError: false },
    { role: 'tool', name: 'read', content: `latest2-${big}`, isError: false },
  ])
  assert.ok(compacted[1].content.includes('compacted'), '早期只读大段输出应压缩')
  assert.equal(compacted[2].content, big, 'edit 改动输出应完整保留')
  assert.equal(compacted[3].content, big, '失败工具输出应完整保留')
  assert.ok(compacted[4].content.includes('compacted'), '非最近两项只读输出应压缩')
  assert.equal(compacted[5].content, `latest1-${big}`, '最近第 2 条工具结果应完整保留')
  assert.equal(compacted[6].content, `latest2-${big}`, '最近第 1 条工具结果应完整保留')
})

test('tool/call 调用参数配对到 tool/result，空 {} 不附噪音，超长参数截断', () => {
  const longQuery = 'q'.repeat(3000)
  const conversation = buildConversation([
    { type: 'user/message', seq: 1, data: { content: [{ type: 'text', text: '排查部署脚本' }], source: { kind: 'user' } } },
    { type: 'tool/call', seq: 2, data: { callId: 'c1', name: 'run_command', arguments: '{"cmd":"pytest -k smoke --maxfail=1"}' } },
    { type: 'tool/result', seq: 3, data: { message: { source: { kind: 'tool', callId: 'c1' }, content: [{ type: 'text', text: '' }] } } },
    { type: 'tool/call', seq: 4, data: { callId: 'c2', name: 'read', arguments: '{}' } },
    { type: 'tool/result', seq: 5, data: { message: { source: { kind: 'tool', callId: 'c2' }, content: [{ type: 'text', text: 'ok' }] } } },
    { type: 'tool/call', seq: 6, data: { callId: 'c3', name: 'search', arguments: { query: longQuery } } },
    { type: 'tool/result', seq: 7, data: { message: { source: { kind: 'tool', callId: 'c3' }, content: [{ type: 'text', text: 'hits' }] } } },
  ])
  assert.equal(conversation.messages.length, 4)
  assert.equal(conversation.messages[1].args, '{"cmd":"pytest -k smoke --maxfail=1"}', '即使工具正文为空，保留非空参数以便顾问发现问题')
  assert.equal(conversation.messages[2].args, undefined, '空 {} 不附多余参数')
  assert.ok(conversation.messages[3].args.includes('[truncated]'), '超长参数按字节预算截断')
  assert.ok(Buffer.byteLength(conversation.messages[3].args, 'utf8') <= 2100)
  assert.equal(formatToolArgs('  { }  '), '')
})

test('compactConversation 压缩早期只读大段输出时保留调用参数摘要', () => {
  const big = 'line\n'.repeat(800)
  const longArgs = JSON.stringify({ path: 'src/auth.js', pattern: 'a'.repeat(600) })
  const compacted = compactConversation([
    { role: 'user', content: '查认证逻辑' },
    { role: 'tool', name: 'read_file', args: '{"path":"src/auth.js","startLine":1}', content: big, isError: false },
    { role: 'tool', name: 'grep', args: longArgs, content: big, isError: false },
    { role: 'tool', name: 'read_file', args: '{"path":"src/latest1.js"}', content: 'r1', isError: false },
    { role: 'tool', name: 'read_file', args: '{"path":"src/latest2.js"}', content: 'r2', isError: false },
  ])
  assert.equal(compacted[1].args, '{"path":"src/auth.js","startLine":1}', '短参数完整保留')
  assert.ok(compacted[1].content.includes('compacted'))
  assert.ok(compacted[2].args.includes('[truncated]'), '早期只读超长参数压缩为摘要')
  assert.ok(compacted[2].args.includes('src/auth.js'))
})

test('UTF-8 字节截断 O(1) 对齐多字节中文与 4 字节 emoji 边界，绝不产生乱码替换符', () => {
  const sample = '中a😀文b🚀测试'
  for (let limit = 0; limit <= Buffer.byteLength(sample, 'utf8') + 2; limit += 1) {
    const res = cutToBytes(sample, limit)
    assert.ok(res.bytes <= limit, `limit=${limit} 不超上限`)
    assert.ok(!res.text.includes('\uFFFD'), `limit=${limit} 不含替换字符`)
    assert.equal(Buffer.byteLength(res.text, 'utf8'), res.bytes)
  }
  const keep = cutToBytesKeepingEnds('头中文😀'.repeat(50) + '尾测试🚀'.repeat(50), 120)
  assert.equal(keep.truncated, true)
  assert.ok(!keep.text.includes('\uFFFD'))
  assert.ok(keep.bytes <= 120)
})

// --- 运行时事件（定时唤醒等）与裁剪锚点 ---

test('运行时事件进转录并带标记，但不算人工指令', () => {
  const conversation = buildConversation([
    { type: 'user/message', data: { content: [{ type: 'text', text: '真实需求' }], source: { kind: 'user' } } },
    { type: 'user/message', data: { content: [{ type: 'text', text: '定时任务已触发，请检查后台任务' }], source: { kind: 'schedule' } } },
    { type: 'user/message', data: { content: [{ type: 'text', text: 'Webhook 推送' }], source: { kind: 'webhook' } } },
    { type: 'user/message', data: { content: [{ type: 'text', text: '子代理已完成' }], source: { kind: 'subagent-settled' } } },
  ])
  assert.equal(conversation.userMessages.length, 1, '调度唤醒不是主人')
  assert.deepEqual(conversation.userMessages, ['真实需求'])
  assert.equal(conversation.messages.length, 4)
  assert.equal(conversation.messages[1].role, 'notice')
  assert.ok(conversation.messages[1].content.startsWith('[runtime notice · schedule]'))
  assert.equal(conversation.messages[2].name, 'webhook')
  assert.equal(conversation.messages[3].name, 'subagent-settled')
})

test('运行时通知在顾问转录里单独成段，不与用户原话混淆', () => {
  const conversation = buildConversation([
    { type: 'user/message', data: { content: [{ type: 'text', text: '真实需求' }], source: { kind: 'user' } } },
    { type: 'user/message', data: { content: [{ type: 'text', text: '定时任务已触发' }], source: { kind: 'schedule' } } },
  ])
  const rendered = renderConversation({ messages: conversation.messages, omitted: 0 }, 'final')
  assert.ok(rendered.includes('### User\n真实需求'))
  assert.ok(rendered.includes('### Runtime notice (schedule)'))
})

test('裁剪保留最近一条人工指令（双锚点），长尾挤不掉最新诉求', () => {
  const messages = [{ role: 'user', content: 'ORIGINAL TASK' }]
  for (let i = 0; i < 200; i += 1) messages.push({ role: 'assistant', content: `m${i} `.repeat(40) })
  messages.push({ role: 'user', content: 'LATEST INSTRUCTION' })
  for (let i = 0; i < 50; i += 1) messages.push({ role: 'assistant', content: `n${i} `.repeat(40) })

  const trim = trimConversation(messages, 5000)
  assert.equal(trim.truncated, true)
  assert.ok(trim.omitted > 0)
  assert.equal(trim.messages[0].content, 'ORIGINAL TASK', '首条原始诉求仍保留')
  assert.ok(
    trim.messages.some(m => m.content === 'LATEST INSTRUCTION'),
    '最近一条人工指令必须保留',
  )
  // 原始顺序保持：最新指令出现在尾部消息之前。
  const latestIndex = trim.messages.findIndex(m => m.content === 'LATEST INSTRUCTION')
  assert.ok(latestIndex > 0)
  assert.ok(trim.messages.slice(latestIndex + 1).every(m => m.content.startsWith('n') || m.content === OMITTED_MARKER))
})

test('裁剪后的字节数不超预算（按最终表示计，含省略标记）', () => {
  const messages = [{ role: 'user', content: 'ORIGINAL TASK' }]
  for (let i = 0; i < 300; i += 1) messages.push({ role: 'assistant', content: `m${i} `.repeat(60) })
  messages.push({ role: 'user', content: '最新：按 P1 结案' })
  for (let i = 0; i < 300; i += 1) messages.push({ role: 'assistant', content: `n${i} `.repeat(60) })

  const maxBytes = 12000
  const trim = trimConversation(messages, maxBytes)
  const cost = trim.messages.reduce((sum, message) => {
    const content = Buffer.byteLength(String(message.content ?? ''), 'utf8')
    const args = typeof message.args === 'string' && message.args.length > 0
      ? Buffer.byteLength(message.args, 'utf8') + 16
      : 0
    return sum + content + args + 64
  }, 0)
  assert.ok(cost <= maxBytes, `裁剪后 ${cost} 字节应不超过 ${maxBytes}`)
  assert.ok(trim.messages.some(m => m.content === '最新：按 P1 结案'))
})

test('运行时通知不当作人工锚点', () => {
  const messages = [
    { role: 'user', content: 'ORIGINAL TASK', human: true },
    { role: 'notice', name: 'schedule', content: '[runtime notice · schedule]\n定时任务已触发' },
  ]
  for (let i = 0; i < 200; i += 1) messages.push({ role: 'assistant', content: `m${i} `.repeat(40) })
  const trim = trimConversation(messages, 5000)
  assert.equal(trim.messages[0].content, 'ORIGINAL TASK')
  assert.ok(
    !trim.messages.some(m => m.role === 'notice'),
    '调度唤醒不是人工指令，不能被当成「最近一条人工指令」锚点保留',
  )
})

test('真实会话快照回归：后台作业通知进转录，系统噪声不进', () => {
  // 取自本机真实会话日志的原文（source.kind='tool-jobs', form='notice'）。
  const conversation = buildConversation([
    { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '跑一下构建' }] } },
    {
      type: 'user/message',
      data: {
        source: { kind: 'tool-jobs', form: 'notice', summary: 'pwsh build' },
        content: [{ type: 'text', text: 'background job pwsh-9a217a1c82ff4963 (pwsh: build) finished [status: completed, exit code: 0]. Read its output with job_output.' }],
      },
    },
    // 系统噪声：不该进转录。
    { type: 'user/message', data: { source: { kind: 'time-context', form: 'snapshot' }, content: [{ type: 'text', text: 'Time sampled while preparing turn 1, step 1: ...' }] } },
    { type: 'user/message', data: { source: { kind: 'runtime-context', form: 'snapshot' }, content: [{ type: 'text', text: 'Current working directory: ...' }] } },
    { type: 'user/message', data: { source: { kind: 'dsh-ops:step-tail' }, content: [{ type: 'text', text: '[Plugin context from "batching-guidance"...]' }] } },
    { type: 'user/message', data: { source: { kind: 'repeat-tool-reminder', form: 'notice' }, content: [{ type: 'text', text: 'You are repeating the exact same tool call...' }] } },
  ])
  assert.equal(conversation.userMessages.length, 1, '只有真人工输入算主人')
  assert.equal(conversation.messages.length, 2)
  assert.equal(conversation.messages[1].role, 'notice')
  assert.equal(conversation.messages[1].name, 'tool-jobs')
  assert.ok(conversation.messages[1].content.includes('background job pwsh-9a217a1c82ff4963'))
  assert.ok(conversation.messages[1].content.startsWith('[runtime notice · tool-jobs]'))
})

test('真实快照回归：工具结果的 source.kind 恒为 tool，全部进转录', () => {
  const conversation = buildConversation([
    { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '查任务' }] } },
    { type: 'tool/call', data: { callId: 'c1', name: 'task_board_manage', arguments: '{"taskId":"t1"}' } },
    { type: 'tool/result', data: { message: { source: { kind: 'tool', callId: 'c1' }, content: [{ type: 'text', text: '{"taskId":"t1","status":"todo"}' }] } } },
    { type: 'tool/call', data: { callId: 'c2', name: 'schedule_create', arguments: '{"title":"复查"}' } },
    { type: 'tool/result', data: { message: { source: { kind: 'tool', callId: 'c2' }, content: [{ type: 'text', text: '{"id":"s-1","rrule":"FREQ=DAILY"}' }] } } },
  ])
  assert.equal(conversation.messages.length, 3)
  assert.equal(conversation.messages[1].name, 'task_board_manage')
  assert.ok(conversation.messages[1].content.includes('"status":"todo"'))
  assert.equal(conversation.messages[2].name, 'schedule_create')
  assert.ok(conversation.messages[2].content.includes('"id":"s-1"'))
})

test('真实长度回归：超阈的状态类工具结果不被截成预览', () => {
  // 长度取自本机真实会话日志按 callId 配对后的实测值。
  const jobOutput = 'j'.repeat(12101)      // job_output 实测最大 12101B
  const taskGet = 't'.repeat(18550)         // task_board_get 实测最大 18550B
  const compacted = compactConversation([
    { role: 'user', content: '跟进后台任务' },
    { role: 'tool', name: 'job_output', content: jobOutput, isError: false },
    { role: 'tool', name: 'task_board_get', content: taskGet, isError: false },
    { role: 'tool', name: 'schedule_create', content: 's'.repeat(3063), isError: false },
    { role: 'tool', name: 'terminal_read', content: 'r'.repeat(2000), isError: false },
    { role: 'tool', name: 'read', content: 'x'.repeat(3000), isError: false },
    { role: 'tool', name: 'read', content: 'y'.repeat(3000), isError: false },
    { role: 'tool', name: 'read', content: 'z'.repeat(3000), isError: false },
  ])
  assert.equal(compacted[1].content, jobOutput, '后台作业输出应完整保留')
  assert.equal(compacted[2].content, taskGet, '任务板卡片应完整保留')
  assert.equal(compacted[3].content.length, 3063, '定时器调度确认应完整保留')
  assert.equal(compacted[4].content.length, 2000, '终端读取应完整保留')
  assert.ok(compacted[5].content.includes('compacted'), '普通只读输出仍压缩')
})

test('白名单导出可供离线核对', () => {
  assert.equal(COMPACT_TOOL_KEEP.has('task_board_manage'), true)
  assert.equal(COMPACT_TOOL_KEEP.has('schedule_create'), true)
  assert.equal(COMPACT_TOOL_KEEP.has('job_output'), true)
  assert.equal(COMPACT_TOOL_KEEP.has('agent_teams_claim_task'), true)
  assert.equal(COMPACT_TOOL_KEEP.has('read'), false)
  assert.equal(COMPACT_TOOL_KEEP.has('consult_advisor'), false, '顾问自身建议仍走压缩')
})

test('compactConversation 完整保留任务板/定时器等控制状态类工具结果', () => {
  const big = 'line\n'.repeat(800)
  const compacted = compactConversation([
    { role: 'user', content: '跟进后台任务' },
    { role: 'tool', name: 'read', content: big, isError: false },
    { role: 'tool', name: 'task_board_manage', content: big, isError: false },
    { role: 'tool', name: 'schedule_create', content: big, isError: false },
    { role: 'tool', name: 'agent_teams_status', content: big, isError: false },
    { role: 'tool', name: 'read', content: `a-${big}`, isError: false },
    { role: 'tool', name: 'read', content: `b-${big}`, isError: false },
  ])
  assert.ok(compacted[1].content.includes('compacted'), '普通只读输出仍压缩')
  assert.equal(compacted[2].content, big, '任务板状态应完整保留')
  assert.equal(compacted[3].content, big, '定时器调度确认应完整保留')
  assert.equal(compacted[4].content, big, '协作团队状态应完整保留')
})

test('安全回归 #23：plugin:consult-advisor 的失败状态行不进入重建转录，正常建议保留', () => {
  const conversation = buildConversation([
    { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '修一下鉴权' }] } },
    {
      type: 'user/message',
      data: {
        source: { kind: 'plugin:consult-advisor', channel: 'finalReview', outcome: 'failed', form: 'notice' },
        content: [{ type: 'text', text: '<advisor-review>\nRuntime status\n<failure kind="timeout">timed out</failure>\n</advisor-review>' }],
      },
    },
    {
      type: 'user/message',
      data: {
        source: { kind: 'plugin:consult-advisor', channel: 'proactive', outcome: 'failed', form: 'notice' },
        content: [{ type: 'text', text: '[Advisor patrol failed (openai/o3)]\n(runtime status)\n\ntimed out' }],
      },
    },
    {
      type: 'user/message',
      data: {
        source: { kind: 'plugin:consult-advisor', channel: 'audit', form: 'notice' },
        content: [{ type: 'text', text: '<advisor-review>\nAudit failed\n<failure kind="blocked">secret blocked</failure>\n</advisor-review>' }],
      },
    },
    {
      type: 'user/message',
      data: {
        source: { kind: 'plugin:consult-advisor', channel: 'finalReview', outcome: 'advice', form: 'notice' },
        content: [{ type: 'text', text: '<advisor-review>\n<advice>\nCheck null token.\n</advice>\n</advisor-review>' }],
      },
    },
  ])
  assert.equal(conversation.messages.length, 2, '三条失败状态行必须全部排除，只留用户消息和正常建议')
  assert.equal(conversation.messages[0].role, 'user')
  assert.equal(conversation.messages[1].name, 'advisor_review')
  assert.ok(conversation.messages[1].content.includes('Check null token.'))
})

test('安全回归 #25：mainModelSection 按 privacyTier 区分摘要与有界完整转录口径', () => {
  const summarySection = mainModelSection('breakthrough', 0, 'summary')
  const fullSection = mainModelSection('breakthrough', 0, 'full')
  assert.match(summarySection, /text-only summary/i)
  assert.doesNotMatch(summarySection, /full conversation/i)
  assert.match(fullSection, /bounded conversation context/i)
  assert.doesNotMatch(fullSection, /sees the full conversation/i)
})
