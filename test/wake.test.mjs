import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { UcuWakeCoordinator, WAKE_MESSAGE_TEXT, sessionWasInterrupted } from '../lib/wake.js'
import { UcuRequestStore } from '../lib/store.js'
import { normalizeRequest } from '../lib/codec.js'
import { UcuBridge } from '../lib/bridge.js'
import { UcuProtocolCodec } from '../lib/codec.js'
import { UcuLogger } from '../lib/logger.js'

const tick = () => new Promise((resolve) => setImmediate(resolve))

function makeAgent(id, events = [], followupImpl = null) {
  const messages = []
  return {
    id,
    session: { snapshotEvents: () => events },
    messages,
    followup(message) {
      if (followupImpl !== null) followupImpl(message)
      messages.push(message)
    },
  }
}

function makeWake(agents, logger = null) {
  return new UcuWakeCoordinator({
    getAgent: (sessionId) => agents.get(sessionId),
    logger,
  })
}

test('wake sends one fixed content-free message only for an eligible closed event', async () => {
  const agent = makeAgent('session-1', [{ type: 'turn/end', data: { reason: { kind: 'completed' } } }])
  const agents = new Map([['session-1', agent]])
  const wake = makeWake(agents)
  const input = {
    requestId: 'req-wake-1',
    sessionId: 'session-1',
    reason: 'answered',
    action: 'allow',
    callWaiting: false,
  }
  assert.deepEqual(wake.handleClosed(input), { scheduled: true, outcome: 'scheduled' })
  assert.deepEqual(wake.handleClosed(input), { scheduled: false, outcome: 'duplicate' })
  await tick()
  assert.equal(agent.messages.length, 1)
  const message = agent.messages[0]
  assert.equal(message.role, 'user')
  assert.equal(message.source.kind, 'dsh-ucu-requests')
  assert.deepEqual(message.content, [{ type: 'text', text: WAKE_MESSAGE_TEXT }])
  assert.equal(typeof message.id, 'string')
  assert.equal(message.id.length > 0, true)
  const text = JSON.stringify(message)
  for (const forbidden of ['req-wake-1', 'session-1', 'allow', 'password', 'TITLE', 'BODY']) {
    assert.equal(text.includes(forbidden), false, `wake message leaks ${forbidden}`)
  }
})

test('answered_on_mac also wakes; all other closed shapes do not', async () => {
  const agent = makeAgent('session-1')
  const agents = new Map([['session-1', agent]])
  const wake = makeWake(agents)
  const base = {
    requestId: 'r1',
    sessionId: 'session-1',
    reason: 'answered_on_mac',
    action: 'allow',
    callWaiting: false,
  }
  assert.equal(wake.handleClosed({ ...base, requestId: 'r-ok-1' }).scheduled, true)
  assert.equal(wake.handleClosed({ ...base, requestId: 'r-ok-2', reason: 'answered_on_mac' }).scheduled, true)

  for (const [name, overrides] of [
    ['callWaiting true', { callWaiting: true }],
    ['callWaiting missing', { callWaiting: undefined }],
    ['expired', { reason: 'expired' }],
    ['withdrawn', { reason: 'withdrawn' }],
    ['dismissed', { reason: 'dismissed' }],
    ['no action', { action: undefined }],
    ['empty action', { action: '' }],
    ['no session (MCP only)', { sessionId: undefined }],
  ]) {
    const result = wake.handleClosed({ ...base, requestId: `r-${name}`, ...overrides })
    assert.equal(result.scheduled, false, name)
  }
  await tick()
  assert.equal(agent.messages.length, 2)
})

test('missing session, interrupted turns and followup failure never retry or switch targets', async () => {
  const logs = []
  const logger = new UcuLogger({ sink: (_level, line) => logs.push(line), maxPerWindow: 1000 })
  const interruptedAgent = makeAgent(
    'session-interrupted',
    [{ type: 'turn/end', data: { reason: { kind: 'aborted', reason: { kind: 'user' } } } }],
  )
  let failingCalls = 0
  const failingAgent = makeAgent('session-fail', [], () => {
    failingCalls += 1
    throw new Error('queue write failed')
  })
  const otherAgent = makeAgent('session-other')
  const agents = new Map([
    ['session-interrupted', interruptedAgent],
    ['session-fail', failingAgent],
    ['session-other', otherAgent],
  ])
  const wake = makeWake(agents, logger)
  const reason = 'answered'
  function closed(requestId, sessionId) {
    return wake.handleClosed({ requestId, sessionId, reason, action: 'allow', callWaiting: false })
  }

  assert.equal(closed('r-missing', 'session-missing').scheduled, true)
  assert.equal(closed('r-interrupted', 'session-interrupted').scheduled, true)
  assert.equal(closed('r-fail', 'session-fail').scheduled, true)
  await tick()
  await tick()

  assert.equal(interruptedAgent.messages.length, 0)
  assert.equal(failingCalls, 1)
  assert.equal(otherAgent.messages.length, 0)
  assert.equal(logs.some((line) => line.includes('"result":"no_session"')), true)
  assert.equal(logs.some((line) => line.includes('"result":"interrupted"')), true)
  assert.equal(logs.some((line) => line.includes('"result":"failed"')), true)
  // Retrying the same closed event is a duplicate and never calls followup again.
  assert.deepEqual(closed('r-fail', 'session-fail'), { scheduled: false, outcome: 'duplicate' })
  await tick()
  assert.equal(failingCalls, 1)
  // Logs never contain the raw requestId or sessionId.
  for (const line of logs) {
    assert.equal(line.includes('r-fail'), false)
    assert.equal(line.includes('session-fail'), false)
  }
  assert.equal(logs.some((line) => line.includes('sessionIdPrefix')), true)
})

test('sessionWasInterrupted classifies turn endings and fails closed without events', () => {
  assert.equal(sessionWasInterrupted({ session: { snapshotEvents: () => [] } }), false)
  assert.equal(sessionWasInterrupted({ session: { snapshotEvents: () => [
    { type: 'turn/start' }, { type: 'turn/end', data: { reason: { kind: 'completed' } } },
  ] } }), false)
  assert.equal(sessionWasInterrupted({ session: { snapshotEvents: () => [
    { type: 'turn/end', data: { reason: { kind: 'interrupted' } } },
  ] } }), true)
  assert.equal(sessionWasInterrupted({ session: { snapshotEvents: () => [
    { type: 'turn/end', data: { reason: { kind: 'aborted', reason: { kind: 'user' } } } },
  ] } }), true)
  assert.equal(sessionWasInterrupted({ session: { snapshotEvents: () => [
    { type: 'turn/start' },
  ] } }), false)
  assert.equal(sessionWasInterrupted({ session: {} }), true)
  assert.equal(sessionWasInterrupted({}), true)
})

test('bridge schedules wake after request.closed terminal is applied and never for hidden or ineligible requests', async () => {
  const agent = makeAgent('session-bridge')
  const logs = []
  const logger = new UcuLogger({ sink: (_level, line) => logs.push(line), maxPerWindow: 1000 })
  const wake = makeWake(new Map([['session-bridge', agent]]), logger)
  const store = new UcuRequestStore({ setTimer: () => 1, clearTimer: () => {} })
  const codec = new UcuProtocolCodec()
  const supervisor = Object.assign(new EventEmitter(), { generation: 1 })
  const frames = []
  const hub = { publishAuto() {} }
  const bridge = new UcuBridge({ supervisor, codec, store, hub, logger, wake })
  store.on('upsert', (view) => frames.push(view))
  const request = normalizeRequest({
    id: 'req-bridge',
    source: 'ucu',
    kind: 'app_access',
    title: 'CANARY_TITLE',
    body: 'CANARY_BODY',
    actions: [{ id: 'allow', label: 'Allow', password: false }],
    origin: { pid: 1, chain: [], env: { DSH_SESSION_ID: 'session-bridge' } },
  })
  store.applyOpened(request)
  bridge.handleLine(1, JSON.stringify({
    type: 'request.closed', id: 'req-bridge', reason: 'answered', action: 'allow', callWaiting: false,
  }))
  // Terminal state is broadcast before wake delivery runs.
  assert.equal(frames.at(-1).phase, 'terminal')
  await tick()
  assert.equal(agent.messages.length, 1)
  assert.equal(agent.messages[0].content[0].text, WAKE_MESSAGE_TEXT)
  assert.equal(logs.some((line) => line.includes('CANARY_TITLE') || line.includes('CANARY_BODY')), false)
  assert.equal(logs.some((line) => line.includes('"event":"wake"') && line.includes('"result":"sent"')), true)

  // callWaiting=true (for example a system prompt) never wakes.
  const second = normalizeRequest({
    id: 'req-bridge-2',
    source: 'ucu',
    kind: 'app_access',
    title: 'T2',
    actions: [{ id: 'allow', label: 'Allow', password: false }],
    origin: { pid: 1, chain: [], env: { DSH_SESSION_ID: 'session-bridge' } },
  })
  store.applyOpened(second)
  bridge.handleLine(1, JSON.stringify({
    type: 'request.closed', id: 'req-bridge-2', reason: 'answered', action: 'allow', callWaiting: true,
  }))
  // MCP-only request has no concrete session: never wakes.
  const third = normalizeRequest({
    id: 'req-bridge-3',
    source: 'ucu',
    kind: 'app_access',
    title: 'T3',
    actions: [{ id: 'allow', label: 'Allow', password: false }],
    origin: { pid: 1, chain: [], env: { DSH_UCU_ORIGIN: '1' } },
  })
  store.applyOpened(third)
  bridge.handleLine(1, JSON.stringify({
    type: 'request.closed', id: 'req-bridge-3', reason: 'answered', action: 'allow', callWaiting: false,
  }))
  await tick()
  assert.equal(agent.messages.length, 1)
})

test('wake dedup memory is bounded by maxRemembered', () => {
  const agent = makeAgent('session-1')
  const wake = new UcuWakeCoordinator({
    getAgent: () => agent,
    maxRemembered: 2,
    queueMicrotask: () => {},
  })
  const input = (requestId) => ({
    requestId, sessionId: 'session-1', reason: 'answered', action: 'allow', callWaiting: false,
  })
  assert.equal(wake.handleClosed(input('r1')).outcome, 'scheduled')
  assert.equal(wake.handleClosed(input('r2')).outcome, 'scheduled')
  assert.equal(wake.handleClosed(input('r3')).outcome, 'scheduled')
  assert.equal(wake.woken.size, 2)
  assert.equal(wake.woken.has('r1'), false)
  assert.equal(wake.woken.has('r2'), true)
  assert.equal(wake.handleClosed(input('r3')).outcome, 'duplicate')
})
