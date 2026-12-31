import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { UCU_REQUEST_ARGS } from '../lib/config.js'
import { UcuProtocolCodec } from '../lib/codec.js'
import { UcuRequestStore } from '../lib/store.js'
import { UcuProcessSupervisor } from '../lib/supervisor.js'
import { UcuStateHub } from '../lib/hub.js'
import { UcuLogger } from '../lib/logger.js'
import { UcuDiagnostics } from '../lib/diagnostics.js'
import { UcuBridge } from '../lib/bridge.js'
import { createUcuRequestsService } from '../lib/service.js'
import { UcuAnswerCoordinator } from '../lib/coordinator.js'
import TYPERT from '../typert.js'

const FAKE_UCU = fileURLToPath(new URL('./fixtures/fake-ucu.mjs', import.meta.url))
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function waitFor(predicate, timeoutMs = 4000, label = 'condition') {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (predicate()) return
    await sleep(10)
  }
  throw new Error(`timeout waiting for ${label}`)
}

function request(id, overrides = {}) {
  return {
    id,
    createdAt: '2026-12-29T00:00:00Z',
    expiresAt: '2026-12-29T00:05:00Z',
    source: 'ucu',
    kind: 'app_access',
    title: `CANARY_P1_TITLE_${id}`,
    body: `CANARY_P1_BODY_${id}`,
    actions: [{ id: 'allow', label: 'Allow', style: 'primary', password: false }],
    passwordRejected: false,
    hasScreenshot: false,
    origin: { pid: 42, chain: [{ pid: 42, path: '/Applications/Test.app/Contents/MacOS/Test' }], env: {} },
    ...overrides,
  }
}

function setup(scenario, options = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'ucu-integration-'))
  const scenarioPath = join(dir, 'scenario.json')
  writeFileSync(scenarioPath, JSON.stringify(scenario))
  const logLines = []
  const logger = new UcuLogger({
    sink: (level, line) => logLines.push(line),
    maxPerWindow: 1000,
  })
  const supervisor = new UcuProcessSupervisor({
    resolvePath: () => FAKE_UCU,
    args: UCU_REQUEST_ARGS,
    reconnectInitialMs: 30,
    reconnectMaxMs: 120,
    jitterRatio: 0,
    random: () => 0.5,
    env: {
      ...process.env,
      FAKE_UCU_SCENARIO: scenarioPath,
      ...(typeof options.commandLog === 'string' ? { FAKE_UCU_COMMAND_LOG: options.commandLog } : {}),
    },
    logger,
    ...options,
  })
  const codec = new UcuProtocolCodec()
  const store = new UcuRequestStore({
    onlyDshRequests: options.onlyDshRequests ?? false,
    terminalRetentionMs: 10000,
    terminalMaxEntries: 50,
    setTimer: () => 1,
    clearTimer: () => {},
  })
  const hub = new UcuStateHub({ store, supervisor, hostInstanceId: 'host-p1' })
  const diagnostics = new UcuDiagnostics({ supervisor, codec, store, hub })
  const coordinator = new UcuAnswerCoordinator({
    store, supervisor, logger, answerAllowed: () => true, maxPasswordLength: 4096,
  })
  const bridge = new UcuBridge({ supervisor, codec, store, hub, logger, coordinator })
  const service = createUcuRequestsService({ supervisor, hub, coordinator, logger })
  return {
    dir, scenarioPath, supervisor, codec, store, hub, diagnostics, bridge, coordinator, service, logLines,
    cleanup() {
      bridge.dispose()
      hub.dispose()
      store.dispose()
      try { rmSync(dir, { recursive: true, force: true }) } catch {}
    },
  }
}

test('fake UCU snapshot/opened/updated/closed reach the read-only owner stream without env/password leakage', async () => {
  const scenario = {
    events: [
      { afterMs: 0, event: { type: 'snapshot', requests: [] } },
      {
        afterMs: 80,
        event: {
          type: 'request.opened',
          request: request('req-p1-canary', {
            origin: { pid: 42, chain: [], env: { DSH_SESSION_ID: 'session-p1', OTHER_ENV: 'MUST_NOT_APPEAR' } },
          }),
        },
      },
      {
        afterMs: 150,
        event: {
          type: 'request.updated',
          request: request('req-p1-canary', {
            title: 'CANARY_P1_UPDATED_TITLE',
            origin: { pid: 42, chain: [], env: { DSH_UCU_ORIGIN: '1' } },
          }),
        },
      },
      {
        afterMs: 220,
        event: { type: 'request.closed', id: 'req-p1-canary', reason: 'answered', action: 'allow', callWaiting: false },
      },
      { afterMs: 260, event: { type: 'request.auto', title: 'auto', origin: { pid: 1, chain: [], env: {} }, rule: 'Test', at: '2026-12-29T00:00:00Z' } },
      { afterMs: 280, event: { type: 'reply', id: 1, ok: true } },
      { afterMs: 300, event: { type: 'unknown.event', value: 1 } },
    ],
  }
  const h = setup(scenario)
  const controller = new AbortController()
  const frames = []
  const iterator = h.service.watch(controller.signal)
  const pump = (async () => {
    try {
      for await (const frame of iterator) frames.push(frame)
    } catch {}
  })()
  try {
    h.bridge.start()
    await waitFor(() => frames.some((frame) => frame.type === 'upsert' && frame.request.phase === 'terminal'), 5000, 'terminal upsert')
    await waitFor(() => h.diagnostics.snapshot().autoEventCount === 1 && h.diagnostics.snapshot().replyEventCount === 1, 5000, 'ignored P1 events')
    await waitFor(() => h.diagnostics.snapshot().unknownEventCount === 1, 5000, 'unknown event count')

    assert.equal(frames[0].type, 'snapshot')
    assert.equal(frames[0].hostInstanceId, 'host-p1')
    assert.ok(frames.some((frame) =>
      (frame.type === 'snapshot' && frame.connection === 'connected')
      || (frame.type === 'status' && frame.connection === 'connected')))
    const autoFrame = frames.find((frame) => frame.type === 'auto')
    assert.ok(autoFrame)
    assert.equal(autoFrame.rule, 'Test')
    assert.equal('env' in autoFrame, false)
    const upserts = frames.filter((frame) => frame.type === 'upsert').map((frame) => frame.request)
    assert.equal(upserts.length, 3)
    assert.equal(upserts[0].routing.scope, 'dsh_session')
    assert.equal(upserts[1].routing.scope, 'dsh_unscoped')
    assert.equal(upserts[1].title, 'CANARY_P1_UPDATED_TITLE')
    assert.equal(upserts[2].phase, 'terminal')
    assert.deepEqual(upserts[2].terminal, { reason: 'answered', action: 'allow', callWaiting: false })
    for (const upsert of upserts) {
      assert.equal('env' in upsert.origin, false)
      assert.equal(JSON.stringify(upsert).includes('OTHER_ENV'), false)
      assert.equal(JSON.stringify(upsert).includes('MUST_NOT_APPEAR'), false)
      assert.equal(JSON.stringify(upsert).includes('DSH_SESSION_ID'), false)
      assert.equal(JSON.stringify(upsert).includes('DSH_UCU_ORIGIN'), false)
      assert.equal(JSON.stringify(upsert).includes('"env"'), false)
    }

    const diagnosticsText = JSON.stringify(h.diagnostics.snapshot())
    for (const forbidden of ['CANARY_P1_TITLE', 'CANARY_P1_BODY', 'CANARY_P1_UPDATED_TITLE', 'MUST_NOT_APPEAR', 'req-p1-canary', 'session-p1']) {
      assert.equal(h.logLines.join('\n').includes(forbidden), false, `logs contain ${forbidden}`)
      assert.equal(diagnosticsText.includes(forbidden), false, `diagnostics contain ${forbidden}`)
    }
    assert.equal(h.logLines.some((line) => line.includes('requestIdPrefix')), true)

    assert.deepEqual(TYPERT.invocations.map((item) => `${item.namespace}/${item.method}`).sort(), [
      'ucuRequests/getPreferences',
      'ucuRequests/requestScreenshot',
      'ucuRequests/retryConnection',
      'ucuRequests/setOnlyDshRequests',
      'ucuRequests/submitAnswer',
      'ucuRequests/watch',
    ])
    const submit = TYPERT.invocations.find((item) => item.method === 'submitAnswer')
    assert.deepEqual(submit.parameters.map((parameter) => parameter.wire), ['requestId', 'revision', 'action', 'password'])
    assert.equal(submit.parameters.find((parameter) => parameter.wire === 'password').acceptsUndefined, true)
    const shot = TYPERT.invocations.find((item) => item.method === 'requestScreenshot')
    assert.deepEqual(shot.parameters.map((parameter) => parameter.wire), ['requestId', 'revision'])
    assert.equal(shot.parameters.find((parameter) => parameter.wire === 'revision').acceptsUndefined, true)
    const setPref = TYPERT.invocations.find((item) => item.method === 'setOnlyDshRequests')
    assert.deepEqual(setPref.parameters.map((parameter) => parameter.wire), ['enabled'])
  } finally {
    controller.abort()
    await Promise.race([pump, sleep(100)])
    h.cleanup()
    await h.supervisor.stop()
  }
})

test('fake UCU exit reconnects with a new snapshot and status transition', async () => {
  const scenario = {
    events: [
      { afterMs: 0, event: { type: 'snapshot', requests: [] } },
      { afterMs: 30, event: { type: 'request.opened', request: request('old-terminal', { origin: { pid: 1, chain: [], env: { DSH_UCU_ORIGIN: '1' } } }) } },
      { afterMs: 60, event: { type: 'request.closed', id: 'old-terminal', reason: 'answered', action: 'allow' } },
    ],
    exitAfterMs: 120,
  }
  const h = setup(scenario)
  const controller = new AbortController()
  const frames = []
  const pump = (async () => {
    try {
      for await (const frame of h.service.watch(controller.signal)) frames.push(frame)
    } catch {}
  })()
  try {
    h.bridge.start()
    await waitFor(
      () => frames.filter((frame) => frame.type === 'snapshot' && frame.connection === 'connected').length >= 2
        && frames.some((frame) => frame.type === 'status' && frame.connection === 'reconnecting')
        && h.supervisor.generation >= 2,
      5000,
      'reconnect snapshot',
    )
    const statuses = frames.filter((frame) => frame.type === 'status').map((frame) => frame.connection)
    assert.ok(statuses.includes('reconnecting'))
    assert.ok(frames.some((frame) => frame.type === 'snapshot' && frame.connection === 'connected'))
    assert.ok(h.supervisor.getDiagnostic().reconnectCount >= 1)
    assert.ok(h.supervisor.generation >= 2)
    const snapshots = frames.filter((frame) => frame.type === 'snapshot')
    assert.equal(snapshots.every((frame) => frame.hostInstanceId === 'host-p1'), true)
    assert.ok(snapshots.every((frame) => typeof frame.serverTime === 'string'))
    const connectedSnapshots = snapshots.filter((frame) => frame.connection === 'connected')
    assert.ok(connectedSnapshots.length >= 2)
    assert.equal(connectedSnapshots.every((frame) => frame.requests.length === 0), true)
  } finally {
    controller.abort()
    await Promise.race([pump, sleep(100)])
    h.cleanup()
    await h.supervisor.stop()
  }
})

test('onlyDshRequests hides unattributed requests from the stream and keeps system visible', async () => {
  const scenario = {
    events: [
      { afterMs: 0, event: { type: 'snapshot', requests: [] } },
      {
        afterMs: 40,
        event: {
          type: 'snapshot',
          requests: [
            request('hidden-host', { title: 'CANARY_HIDDEN_TITLE' }),
            request('visible-system', { source: 'system', origin: undefined }),
            request('visible-dsh', { origin: { pid: 1, chain: [], env: { DSH_UCU_ORIGIN: '1' } } }),
          ],
        },
      },
      {
        afterMs: 60,
        event: { type: 'request.auto', title: 'CANARY_HIDDEN_AUTO', origin: { pid: 1, chain: [], env: {} }, rule: 'HostRule', at: '2026-12-29T00:00:00Z' },
      },
      {
        afterMs: 80,
        event: { type: 'request.auto', title: 'VISIBLE_DSH_AUTO', origin: { pid: 1, chain: [], env: { DSH_UCU_ORIGIN: '1' } }, rule: 'DshRule', at: '2026-12-29T00:00:01Z' },
      },
    ],
  }
  const h = setup(scenario, { onlyDshRequests: true })
  const controller = new AbortController()
  const frames = []
  const pump = (async () => {
    try {
      for await (const frame of h.service.watch(controller.signal)) frames.push(frame)
    } catch {}
  })()
  try {
    h.bridge.start()
    await waitFor(() => frames.some((frame) => frame.type === 'snapshot' && frame.requests.length === 2), 5000, 'filtered snapshot')
    const snapshot = frames.find((frame) => frame.type === 'snapshot' && frame.requests.length === 2)
    assert.deepEqual(snapshot.requests.map((item) => item.requestId).sort(), ['visible-dsh', 'visible-system'])
    assert.equal(JSON.stringify(frames).includes('CANARY_HIDDEN_TITLE'), false)
    await waitFor(() => frames.some((frame) => frame.type === 'auto'), 5000, 'visible auto frame')
    const autoFrames = frames.filter((frame) => frame.type === 'auto')
    assert.equal(autoFrames.length, 1)
    assert.equal(autoFrames[0].title, 'VISIBLE_DSH_AUTO')
    assert.equal(JSON.stringify(frames).includes('CANARY_HIDDEN_AUTO'), false)
    assert.equal(h.store.getHiddenCount(), 1)
    assert.equal(h.diagnostics.snapshot().hiddenCount, 1)
  } finally {
    controller.abort()
    await Promise.race([pump, sleep(100)])
    h.cleanup()
    await h.supervisor.stop()
  }
})

test('service.retryConnection triggers immediate reconnect while backing off', async () => {
  const scenario = {
    events: [{ afterMs: 0, event: { type: 'snapshot', requests: [] } }],
    exitAfterMs: 40,
  }
  const h = setup(scenario, { reconnectInitialMs: 5000, reconnectMaxMs: 5000 })
  try {
    h.bridge.start()
    await waitFor(() => h.diagnostics.snapshot().connection === 'reconnecting', 4000, 'reconnecting')
    const generation = h.supervisor.generation
    const result = await h.service.retryConnection()
    assert.deepEqual(result, { accepted: true })
    await waitFor(() => h.supervisor.generation === generation + 1, 2000, 'immediate reconnect')
  } finally {
    h.cleanup()
    await h.supervisor.stop()
  }
})

test('onlyDshRequests hidden request events are not logged or streamed', async () => {
  const hidden = {
    origin: { pid: 1, chain: [], env: {} },
  }
  const scenario = {
    events: [
      { afterMs: 0, event: { type: 'snapshot', requests: [] } },
      { afterMs: 30, event: { type: 'request.opened', request: request('hidden-only', hidden) } },
      { afterMs: 60, event: { type: 'request.updated', request: request('hidden-only', { ...hidden, title: 'hidden updated' }) } },
      { afterMs: 90, event: { type: 'request.closed', id: 'hidden-only', reason: 'expired' } },
    ],
  }
  const h = setup(scenario, { onlyDshRequests: true })
  const controller = new AbortController()
  const frames = []
  const pump = (async () => {
    try {
      for await (const frame of h.service.watch(controller.signal)) frames.push(frame)
    } catch {}
  })()
  try {
    h.bridge.start()
    await waitFor(() => h.codec.getStats().parsed >= 4, 4000, 'hidden events parsed')
    await waitFor(() => h.store.getHiddenCount() === 0, 4000, 'hidden closed processed')
    await sleep(50)
    assert.equal(frames.some((frame) => frame.type === 'upsert'), false)
    assert.equal(frames.some((frame) => frame.type === 'remove'), false)
    for (const event of ['request.opened', 'request.updated', 'request.closed']) {
      assert.equal(h.logLines.some((line) => line.includes(`"event":"${event}"`)), false, `hidden ${event} was logged`)
    }
    assert.equal(h.logLines.some((line) => line.includes('hidden-only')), false)
  } finally {
    controller.abort()
    await Promise.race([pump, sleep(100)])
    h.cleanup()
    await h.supervisor.stop()
  }
})

test('password answer reaches UCU stdin exactly once and never appears in views, logs or diagnostics', async () => {
  const canary = 'CANARY_P3_PASSWORD_7f2a'
  const dir = mkdtempSync(join(tmpdir(), 'ucu-integration-pw-'))
  const commandLog = join(dir, 'commands.log')
  const scenario = {
    events: [
      { afterMs: 0, event: { type: 'snapshot', requests: [] } },
      {
        afterMs: 20,
        event: {
          type: 'request.opened',
          request: request('req-pw-canary', {
            kind: 'system_password',
            actions: [
              { id: 'password', label: 'Enter password', style: 'primary', password: true },
              { id: 'allow', label: 'Allow', style: 'primary', password: false },
            ],
            origin: { pid: 42, chain: [], env: { DSH_UCU_ORIGIN: '1' } },
          }),
        },
      },
    ],
    onAnswer: { replyAfterMs: 10, closeAfterMs: 80, reason: 'answered' },
  }
  const h = setup(scenario, { commandLog })
  const controller = new AbortController()
  const frames = []
  const pump = (async () => {
    try {
      for await (const frame of h.service.watch(controller.signal)) frames.push(frame)
    } catch {}
  })()
  try {
    h.bridge.start()
    await waitFor(() => h.store.getViews().some((view) => view.requestId === 'req-pw-canary'), 5000, 'password request')
    const view = h.store.getViews().find((item) => item.requestId === 'req-pw-canary')

    // Error path first: a stale revision with a password must not write or echo it.
    const stale = await h.service.submitAnswer('req-pw-canary', view.revision + 5, 'password', canary)
    assert.deepEqual(stale, { accepted: false, code: 'stale_revision' })
    await waitFor(() => h.codec.getStats().parsed >= 2, 3000, 'stale path settled')

    const accepted = await h.service.submitAnswer('req-pw-canary', view.revision, 'password', canary)
    assert.equal(accepted.accepted, true)
    assert.equal(typeof accepted.attemptId, 'string')
    await waitFor(() => h.store.getViews().find((item) => item.requestId === 'req-pw-canary')?.phase === 'terminal', 5000, 'password terminal')

    const lines = readFileSync(commandLog, 'utf8').trim().split('\n').filter(Boolean)
    assert.equal(lines.length, 1)
    const command = JSON.parse(lines[0])
    assert.equal(typeof command.id, 'number')
    assert.deepEqual(command.answer, { id: 'req-pw-canary', action: 'password', password: canary })

    const viewsText = JSON.stringify(frames)
    const diagnosticsText = JSON.stringify(h.diagnostics.snapshot())
    const logText = h.logLines.join('\n')
    for (const [name, text] of [['views', viewsText], ['diagnostics', diagnosticsText], ['logs', logText]]) {
      assert.equal(text.includes(canary), false, `${name} leaked the canary`)
      assert.equal(text.includes('"password":"'), false, `${name} exposed a password value`)
    }
    assert.equal(logText.includes('req-pw-canary'), false)
  } finally {
    controller.abort()
    await Promise.race([pump, sleep(100)])
    h.cleanup()
    await h.supervisor.stop()
    try { rmSync(dir, { recursive: true, force: true }) } catch {}
  }
})
