import test from 'node:test'
import assert from 'node:assert/strict'

import { DEFAULTS, normalizeConfig } from '../src/config.js'
import { createFinalReviewHook } from '../src/final-review.js'
import { createRuntime } from '../src/runtime.js'

const RAW = {
  enabled: true,
  provider: 'custom-gpt',
  model: 'gpt-6.2-sol',
  pilotPreset: '',
  routeContract: 'allow-unverified',
  confirmBeforeSend: false,
}

function quietCtx(calls) {
  return {
    calls,
    get: () => undefined,
    llm: {
      async prepareCall(config) {
        calls.push({ config })
        return {
          config: {},
          stream() {
            return (async function* () {
              yield { type: 'text-delta', index: 0, text: 'Check the sign handling.' }
              yield { type: 'finish', reason: { kind: 'stop' } }
            })()
          },
        }
      },
    },
    logger: { info() {}, warn() {}, error() {} },
  }
}

function finishedWork() {
  const runtime = createRuntime()
  const session = { id: 's-checkpoint-default', header: { delegationDepth: 0, isSeeded: false } }
  runtime.recordSessionEvent(session, {
    type: 'user/message',
    data: { source: { kind: 'user' }, content: [{ type: 'text', text: 'Fix the parser' }] },
  }, 100)
  runtime.recordSessionEvent(session, { type: 'tool/call', data: { name: 'write', callId: 'c-write' } }, 100)
  runtime.recordSessionEvent(session, {
    type: 'assistant/message',
    data: { message: { content: [{ type: 'text', text: 'Done.' }] } },
  }, 100)
  const injected = []
  const agent = {
    session,
    injected,
    model: { current: () => ({ provider: 'antigravity', model: 'gemini-4-neon' }) },
    inject(message) { injected.push(message) },
    steer() {},
  }
  return { runtime, agent }
}

test('Checkpoint Review starts without automatic Turn-End Review; explicit opt-in still works', async () => {
  assert.equal(DEFAULTS.finalReview, false)
  const defaultConfig = normalizeConfig(RAW).config
  assert.equal(defaultConfig.strategy, 'minimax')
  assert.equal(defaultConfig.finalReview, false)
  assert.equal(defaultConfig.finalReviewProactiveFallback, true)

  const calls = []
  const quiet = finishedWork()
  const quietHook = createFinalReviewHook({
    ctx: quietCtx(calls),
    readConfig: () => defaultConfig,
    routeOf: () => ({ enabled: true, provider: 'custom-gpt', model: 'gpt-6.2-sol' }),
    runtime: quiet.runtime,
  })
  await quietHook({ agent: quiet.agent, turn: 1, signal: new AbortController().signal })
  assert.equal(calls.length, 0, 'default checkpoint review must not append an automatic end-of-turn consultation')
  assert.equal(quiet.agent.injected.length, 0)

  const optedIn = normalizeConfig({ ...RAW, finalReview: true }).config
  assert.equal(optedIn.finalReview, true)
  const optInCalls = []
  const active = finishedWork()
  const optInHook = createFinalReviewHook({
    ctx: quietCtx(optInCalls),
    readConfig: () => optedIn,
    routeOf: () => ({ enabled: true, provider: 'custom-gpt', model: 'gpt-6.2-sol' }),
    runtime: active.runtime,
  })
  await optInHook({ agent: active.agent, turn: 1, signal: new AbortController().signal })
  assert.equal(optInCalls.length, 1, 'explicit finalReview=true should still run one advisor request')
  assert.equal(active.agent.injected.length, 1, 'advice from the opted-in review should reach the main model')
})
