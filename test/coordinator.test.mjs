import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { normalizeRequest } from '../lib/codec.js'
import { UcuRequestStore } from '../lib/store.js'
import { UcuAnswerCoordinator } from '../lib/coordinator.js'
import TYPERT from '../typert.js'

function makeRequest(id, actions) {
  return normalizeRequest({
    id,
    source: 'ucu',
    kind: 'app_access',
    title: `title-${id}`,
    actions: actions ?? [
      { id: 'allow', label: 'Allow', style: 'primary', password: false },
      { id: 'deny', label: 'Deny', style: 'destructive', password: false },
      { id: 'password', label: 'Enter password', style: 'primary', password: true },
    ],
    origin: { pid: 1, chain: [], env: { DSH_UCU_ORIGIN: '1' } },
  })
}

class FakeSupervisor extends EventEmitter {
  constructor() {
    super()
    this.generation = 2
    this.status = { connection: 'connected', childAlive: true, generation: 2 }
    this.commands = []
    this.failChildCalls = []
    this.nextId = 0
    this.sendError = null
  }
  getStatus() { return this.status }
  sendCommand(command) {
    if (this.sendError !== null) throw this.sendError
    this.commands.push(command)
    return { id: ++this.nextId, writable: true }
  }
  failChild(generation, code) {
    this.failChildCalls.push({ generation, code })
    this.status = { ...this.status, connection: 'reconnecting', childAlive: false }
  }
}

function setup() {
  let now = 100_000
  const timers = []
  const store = new UcuRequestStore({
    now: () => now,
    terminalRetentionMs: 100000,
    setTimer: (fn, ms) => { timers.push({ fn, ms }); return timers.length },
    clearTimer: () => {},
  })
  const supervisor = new FakeSupervisor()
  const coordinator = new UcuAnswerCoordinator({
    store,
    supervisor,
    logger: null,
    now: () => now,
    busyCooldownMs: 10000,
    answerAllowed: () => true,
    maxPasswordLength: 32,
  })
  store.applySnapshot([makeRequest('req-1')])
  return {
    store, supervisor, coordinator,
    advance(ms) { now += ms },
    now() { return now },
    view() { return store.getViews().find((item) => item.requestId === 'req-1') },
  }
}

async function submit(h, action = 'allow', revision, password) {
  const view = h.view()
  return h.coordinator.submitAnswer({
    requestId: 'req-1',
    revision: revision ?? view.revision,
    action,
    ...(password === undefined ? {} : { password }),
  })
}

test('ordinary answer writes one command and handles reply ok -> closed terminal', async () => {
  const h = setup()
  const first = await submit(h)
  assert.deepEqual(first, { accepted: true, attemptId: '2:1' })
  assert.deepEqual(h.supervisor.commands, [{ answer: { id: 'req-1', action: 'allow' } }])
  assert.equal('password' in h.supervisor.commands[0].answer, false)
  assert.equal(h.view().phase, 'awaiting_reply')

  // A second submission while in flight is refused and writes no command.
  const second = await submit(h)
  assert.deepEqual(second, { accepted: false, code: 'in_flight' })
  assert.equal(h.supervisor.commands.length, 1)

  h.coordinator.handleReply({ id: 1, ok: true, action: 'allow' }, 2)
  assert.equal(h.view().phase, 'awaiting_close')
  assert.deepEqual(h.view().lastReply, { ok: true, action: 'allow' })
  // reply ok is not terminal; only closed completes it.
  const third = await submit(h)
  assert.deepEqual(third, { accepted: false, code: 'in_flight' })
  assert.equal(h.supervisor.commands.length, 1)

  h.store.applyClosed({ id: 'req-1', reason: 'answered', action: 'allow', callWaiting: false })
  const terminal = h.view()
  assert.equal(terminal.phase, 'terminal')
  assert.deepEqual(terminal.terminal, {
    reason: 'answered', action: 'allow', callWaiting: false,
  })
  // late reply after closed is ignored
  h.coordinator.handleReply({ id: 1, ok: true }, 2)
  assert.equal(h.view().phase, 'terminal')
})

test('closed terminal keeps action, saveError and notice reported by the matching reply', async () => {
  const h = setup()
  await submit(h)
  h.coordinator.handleReply({
    id: 1,
    ok: true,
    action: 'allow',
    saveError: 'SAVE_FAIL',
    notice: 'NOTE',
  }, 2)
  assert.equal(h.view().phase, 'unverified')
  // A duplicate reply for the same command is not applied after the attempt left awaiting_reply.
  h.coordinator.handleReply({ id: 1, ok: true, action: 'deny', saveError: 'OTHER' }, 2)
  assert.equal(h.view().lastReply.action, 'allow')

  h.store.applyClosed({ id: 'req-1', reason: 'answered', callWaiting: false })
  assert.deepEqual(h.view().terminal, {
    reason: 'answered',
    action: 'allow',
    saveError: 'SAVE_FAIL',
    notice: 'NOTE',
    callWaiting: false,
  })
})

test('password actions require the password shape and send it only in the command', async () => {
  const h = setup()
  assert.deepEqual(await submit(h, 'password'), { accepted: false, code: 'password_required' })
  assert.deepEqual(await submit(h, 'password', undefined, 12345), { accepted: false, code: 'password_required' })
  assert.deepEqual(await submit(h, 'password', undefined, ''), { accepted: false, code: 'empty_password' })
  assert.deepEqual(await submit(h, 'password', undefined, 'x'.repeat(33)), { accepted: false, code: 'password_too_long' })
  assert.equal(h.supervisor.commands.length, 0)
  assert.equal(h.view().phase, 'ready')

  const accepted = await submit(h, 'password', undefined, 'pw with spaces 密码')
  assert.deepEqual(accepted, { accepted: true, attemptId: '2:1' })
  assert.deepEqual(h.supervisor.commands, [{
    answer: { id: 'req-1', action: 'password', password: 'pw with spaces 密码' },
  }])
  const viewText = JSON.stringify(h.view())
  assert.equal(viewText.includes('pw with spaces 密码'), false)
  assert.equal(JSON.stringify(h.store.getViews()).includes('pw with spaces 密码'), false)

  assert.deepEqual(await submit(h, 'allow', undefined, 'should-not-send'), { accepted: false, code: 'in_flight' })
  assert.equal(h.supervisor.commands.length, 1)
})

test('ordinary actions reject a supplied password and never include one in the command', async () => {
  const h = setup()
  assert.deepEqual(await submit(h, 'allow', undefined, 'supplied'), { accepted: false, code: 'password_not_allowed' })
  assert.equal(h.supervisor.commands.length, 0)
  const accepted = await submit(h, 'allow')
  assert.equal(accepted.accepted, true)
  assert.equal('password' in h.supervisor.commands[0].answer, false)
})

test('insecure transport rejects answers before any lock or command', async () => {
  const h = setup()
  h.coordinator.answerAllowed = () => false
  const before = JSON.stringify(h.view())
  assert.deepEqual(await submit(h, 'allow'), { accepted: false, code: 'insecure_transport' })
  assert.deepEqual(await submit(h, 'password', undefined, 'secret'), { accepted: false, code: 'insecure_transport' })
  assert.equal(h.supervisor.commands.length, 0)
  assert.equal(JSON.stringify(h.view()), before)
  assert.equal(h.view().phase, 'ready')
})

test('a password write failure clears the lock, never stores the password and never resends', async () => {
  const h = setup()
  const canary = 'CANARY_PW_WRITE_FAIL'
  h.supervisor.sendError = Object.assign(new Error('write failed'), { code: 'write_failed' })
  const result = await submit(h, 'password', undefined, canary)
  assert.deepEqual(result, { accepted: false, code: 'not_connected' })
  assert.equal(h.supervisor.commands.length, 0)
  assert.equal(h.view().phase, 'ready')
  assert.equal(h.view().lastError.code, 'not_connected')
  assert.equal(JSON.stringify(h.store.getViews()).includes(canary), false)
  // A later manual retry is a new user action; nothing resends automatically.
  h.supervisor.sendError = null
  await submit(h, 'password', undefined, canary)
  assert.equal(h.supervisor.commands.length, 1)
})

test('reply ok then updated passwordRejected returns to ready and allows manual retry', async () => {
  const h = setup()
  await submit(h, 'password', undefined, 'wrong-once')
  h.coordinator.handleReply({ id: 1, ok: true, action: 'password' }, 2)
  assert.equal(h.view().phase, 'awaiting_close')
  // A non-rejecting update while awaiting_close keeps the lock.
  h.store.applyUpdated(makeRequest('req-1'))
  assert.equal(h.view().phase, 'awaiting_close')
  assert.deepEqual(await submit(h, 'allow'), { accepted: false, code: 'in_flight' })

  h.store.applyUpdated({ ...makeRequest('req-1'), passwordRejected: true })
  assert.equal(h.view().phase, 'ready')
  assert.equal(h.view().lastError.code, 'password_rejected')
  assert.equal(h.view().passwordRejected, true)
  assert.equal(h.supervisor.commands.length, 1)

  // A new submission clears the old rejection; only a later update re-arms it.
  await submit(h, 'password', undefined, 'second-try')
  assert.equal(h.view().passwordRejected, false)
  assert.equal(h.view().phase, 'awaiting_reply')
  h.store.applyUpdated(makeRequest('req-1'))
  assert.equal(h.view().passwordRejected, false)
  h.coordinator.handleReply({ id: 2, ok: true }, 2)
  assert.equal(h.view().phase, 'awaiting_close')
  h.store.applyClosed({ id: 'req-1', reason: 'answered', action: 'password' })
  assert.equal(h.view().phase, 'terminal')
})

test('passwordRejected arriving before reply wins over reply ok and reply errors', async () => {
  const h = setup()
  await submit(h, 'password', undefined, 'first')
  h.store.applyUpdated({ ...makeRequest('req-1'), passwordRejected: true })
  assert.equal(h.view().phase, 'awaiting_reply')
  assert.equal(h.view().passwordRejected, true)
  h.coordinator.handleReply({ id: 1, ok: true }, 2)
  assert.equal(h.view().phase, 'ready')
  assert.equal(h.view().lastError.code, 'password_rejected')

  await submit(h, 'password', undefined, 'second')
  h.store.applyUpdated({ ...makeRequest('req-1'), passwordRejected: true })
  h.coordinator.handleReply({ id: 2, ok: false, error: 'busy' }, 2)
  assert.equal(h.view().phase, 'ready')
  assert.equal(h.view().lastError.code, 'password_rejected')
  assert.equal(h.view().retryAfter, undefined)
})

test('passwordRejected arriving after a reply error (invalid or busy) becomes the rejection state', async () => {
  const h = setup()
  await submit(h, 'password', undefined, 'first-try')
  h.coordinator.handleReply({ id: 1, ok: false, error: 'invalid' }, 2)
  assert.equal(h.view().phase, 'ready')
  assert.equal(h.view().lastError.code, 'invalid')
  h.store.applyUpdated({ ...makeRequest('req-1'), passwordRejected: true })
  assert.equal(h.view().phase, 'ready')
  assert.equal(h.view().lastError.code, 'password_rejected')
  assert.equal(h.view().passwordRejected, true)
  assert.equal(h.supervisor.commands.length, 1)

  await submit(h, 'password', undefined, 'second-try')
  assert.equal(h.view().passwordRejected, false)
  h.coordinator.handleReply({ id: 2, ok: false, error: 'busy' }, 2)
  assert.equal(h.view().phase, 'busy')
  assert.equal(h.view().retryAfter !== undefined, true)
  h.store.applyUpdated({ ...makeRequest('req-1'), passwordRejected: true })
  assert.equal(h.view().phase, 'ready')
  assert.equal(h.view().lastError.code, 'password_rejected')
  assert.equal(h.view().retryAfter, undefined)
  assert.equal(h.supervisor.commands.length, 2)
})

test('reply notice locks as unverified; updated returns to ready with request_still_open', async () => {
  const h = setup()
  await submit(h)
  h.coordinator.handleReply({ id: 1, ok: true, notice: 'cannot confirm' }, 2)
  assert.equal(h.view().phase, 'unverified')
  assert.equal(h.view().lastReply.notice, 'cannot confirm')
  assert.deepEqual(await submit(h), { accepted: false, code: 'in_flight' })

  h.store.applyUpdated(makeRequest('req-1'))
  assert.equal(h.view().phase, 'ready')
  assert.equal(h.view().lastError.code, 'request_still_open')
  assert.equal('lastReply' in h.view(), false)
  assert.equal(h.supervisor.commands.length, 1)
  // No automatic retry happened.
  assert.equal(h.view().phase, 'ready')
})

test('reply errors invalid, busy cooldown, unavailable and unknown codes', async () => {
  const h = setup()
  await submit(h)
  h.coordinator.handleReply({ id: 1, ok: false, error: 'invalid' }, 2)
  assert.equal(h.view().phase, 'ready')
  assert.equal(h.view().lastError.code, 'invalid')
  // invalid permits a manual retry (new command id).
  const retry = await submit(h)
  assert.equal(retry.accepted, true)
  assert.deepEqual(h.supervisor.commands.at(-1), { answer: { id: 'req-1', action: 'allow' } })

  h.coordinator.handleReply({ id: 2, ok: false, error: 'busy' }, 2)
  assert.equal(h.view().phase, 'busy')
  assert.equal(h.view().lastError.code, 'busy')
  assert.equal(Date.parse(h.view().retryAfter), h.now() + 10000)
  const beforeCooldown = await submit(h)
  assert.deepEqual(beforeCooldown, { accepted: false, code: 'busy' })
  h.advance(10001)
  const afterCooldown = await submit(h)
  assert.equal(afterCooldown.accepted, true)

  h.coordinator.handleReply({ id: 3, ok: false, error: 'unavailable' }, 2)
  assert.equal(h.view().phase, 'ready')
  assert.equal(h.view().lastError.code, 'unavailable')
  assert.deepEqual(h.supervisor.failChildCalls, [{ generation: 2, code: 'reply_unavailable' }])
  assert.equal(h.supervisor.commands.length, 3)

  h.supervisor.status = { ...h.supervisor.status, connection: 'connected', childAlive: true }
  await h.coordinator.submitAnswer({ requestId: 'req-1', revision: h.view().revision, action: 'allow' })
  h.coordinator.handleReply({ id: 4, ok: false, error: 'future_error' }, 2)
  assert.equal(h.view().lastError.code, 'unknown')
  assert.equal(h.view().phase, 'ready')
})

test('reply expired/dialog_gone become local terminal and late closed is authoritative', async () => {
  const h = setup()
  await submit(h)
  h.coordinator.handleReply({ id: 1, ok: false, error: 'expired' }, 2)
  assert.equal(h.view().phase, 'terminal')
  assert.equal(h.view().terminal.reason, 'reply_expired')
  h.store.applyClosed({ id: 'req-1', reason: 'answered', action: 'allow', callWaiting: false })
  assert.equal(h.view().terminal.reason, 'answered')
  assert.equal(h.view().terminal.action, 'allow')

  h.store.applySnapshot([makeRequest('req-1')])
  const retry = await submit(h)
  const commandId = Number(retry.attemptId.split(':')[1])
  h.coordinator.handleReply({ id: commandId, ok: false, error: 'dialog_gone' }, 2)
  assert.equal(h.view().terminal.reason, 'reply_dialog_gone')
})

test('stale revision, action unavailable, terminal, not_found, not_connected and write failures', async () => {
  const h = setup()
  const upserts = []
  h.store.on('upsert', (view) => upserts.push(view))
  const first = h.view()

  assert.deepEqual(await h.coordinator.submitAnswer({
    requestId: 'req-1', revision: first.revision + 99, action: 'allow',
  }), { accepted: false, code: 'stale_revision' })
  assert.equal(upserts.at(-1).requestId, 'req-1')
  assert.equal(h.supervisor.commands.length, 0)

  assert.deepEqual(await submit(h, 'nope'), { accepted: false, code: 'action_unavailable' })
  assert.deepEqual(await h.coordinator.submitAnswer({
    requestId: 'missing', revision: 1, action: 'allow',
  }), { accepted: false, code: 'not_found' })

  h.supervisor.sendError = Object.assign(new Error('write failed'), { code: 'write_failed' })
  const failed = await submit(h)
  assert.deepEqual(failed, { accepted: false, code: 'not_connected' })
  assert.equal(h.view().phase, 'ready')
  assert.equal(h.view().lastError.code, 'not_connected')
  assert.equal(h.supervisor.commands.length, 0)

  h.supervisor.sendError = null
  h.supervisor.status = { ...h.supervisor.status, connection: 'reconnecting', childAlive: false }
  assert.deepEqual(await submit(h), { accepted: false, code: 'not_connected' })

  h.supervisor.status = { ...h.supervisor.status, connection: 'connected', childAlive: true }
  await submit(h)
  h.store.applyClosed({ id: 'req-1', reason: 'expired' })
  assert.deepEqual(await submit(h), { accepted: false, code: 'terminal' })
})

test('reply generation mismatch is ignored and closed during in-flight clears the attempt', async () => {
  const h = setup()
  await submit(h)
  h.coordinator.handleReply({ id: 1, ok: true }, 999)
  assert.equal(h.view().phase, 'awaiting_reply')
  h.store.applyClosed({ id: 'req-1', reason: 'answered_on_mac', action: 'allow' })
  assert.equal(h.view().phase, 'terminal')
  assert.equal(h.view().terminal.reason, 'answered_on_mac')
  h.coordinator.handleReply({ id: 1, ok: true }, 2)
  assert.equal(h.view().phase, 'terminal')
})

test('updated while awaiting_reply keeps the lock; passwordRejected is isolated to the attempt', async () => {
  const h = setup()
  await submit(h)
  h.store.applyUpdated(makeRequest('req-1'))
  assert.equal(h.view().phase, 'awaiting_reply')
  assert.deepEqual(await submit(h), { accepted: false, code: 'in_flight' })

  h.store.applyUpdated({ ...makeRequest('req-1'), passwordRejected: true })
  assert.equal(h.view().phase, 'awaiting_reply')
  assert.equal(h.view().passwordRejected, true)
  h.coordinator.handleReply({ id: 1, ok: true }, 2)
  assert.equal(h.view().phase, 'ready')
  assert.equal(h.view().lastError.code, 'password_rejected')
  assert.equal(h.view().passwordRejected, true)

  // A new accepted submission clears the old rejection display.
  await submit(h)
  assert.equal(h.view().passwordRejected, false)
  assert.equal(h.view().phase, 'awaiting_reply')
})

test('starting a new submission and a failed write clear the previous passwordRejected display', async () => {
  const h = setup()
  h.store.applyUpdated({ ...makeRequest('req-1'), passwordRejected: true })
  assert.equal(h.view().passwordRejected, true)
  const begin = h.store.beginSubmit({
    requestId: 'req-1', revision: h.view().revision, actionId: 'allow',
  })
  assert.equal(begin.ok, true)
  assert.equal(begin.view.phase, 'submitting')
  assert.equal(begin.view.passwordRejected, false)
  h.store.failSubmit('req-1', { code: 'not_connected' })
  assert.equal(h.view().phase, 'ready')
  assert.equal(h.view().passwordRejected, false)
  assert.equal(h.view().lastError.code, 'not_connected')
})

test('connection loss clears answer locks but keeps terminal records', async () => {
  const h = setup()
  h.store.applySnapshot([makeRequest('req-1'), makeRequest('req-2')])
  const view1 = h.store.getViews().find((item) => item.requestId === 'req-1')
  await h.coordinator.submitAnswer({ requestId: 'req-1', revision: view1.revision, action: 'allow' })
  h.store.applyClosed({ id: 'req-2', reason: 'expired' })
  h.store.clearAnswerLocks()
  assert.equal(h.store.getViews().find((item) => item.requestId === 'req-1').phase, 'ready')
  assert.equal('lastError' in h.store.getViews().find((item) => item.requestId === 'req-1'), false)
  assert.equal(h.store.getViews().find((item) => item.requestId === 'req-2').phase, 'terminal')
  h.coordinator.handleReply({ id: 1, ok: true }, 2)
  assert.equal(h.store.getViews().find((item) => item.requestId === 'req-1').phase, 'ready')
})

test('connection loss clears a ready passwordRejected marker and last error', async () => {
  const h = setup()
  const upserts = []
  h.store.applyUpdated({ ...makeRequest('req-1'), passwordRejected: true })
  assert.equal(h.view().passwordRejected, true)
  assert.equal(h.view().phase, 'ready')
  h.store.on('upsert', (view) => upserts.push(view))
  h.store.clearAnswerLocks()
  assert.equal(h.view().passwordRejected, false)
  assert.equal('lastError' in h.view(), false)
  assert.equal(upserts.length, 1)
})

test('password parameter codec rejects non-string values without echoing them', () => {
  const invocation = TYPERT.invocations.find((item) => item.method === 'submitAnswer')
  const passwordParam = invocation.parameters.find((item) => item.wire === 'password')
  const parser = passwordParam.codec.create()
  assert.equal(parser.parse('ok-value'), 'ok-value')
  for (const value of [123, { secret: 'VALUE_DO_NOT_ECHO' }, null, ['x']]) {
    assert.throws(() => parser.parse(value), (error) => {
      const message = String(error?.message ?? error)
      assert.equal(message.includes('VALUE_DO_NOT_ECHO'), false)
      assert.equal(message.includes('123'), false)
      return true
    })
  }
})
