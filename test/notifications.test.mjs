import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { UcuPushNotifier } from '../lib/notifications.js'
import { UcuProtocolCodec } from '../lib/codec.js'
import { UcuRequestStore } from '../lib/store.js'
import { UcuBridge } from '../lib/bridge.js'

function makeHome(port = 32123) {
  const dir = mkdtempSync(join(tmpdir(), 'ucu-notify-'))
  writeFileSync(join(dir, 'lan-gate-runtime.json'), JSON.stringify({ port, pid: process.pid }))
  return dir
}

function view(id, overrides = {}) {
  return {
    requestId: id,
    phase: 'ready',
    routing: { scope: 'dsh_unscoped' },
    title: `CANARY_TITLE_${id}`,
    body: `CANARY_BODY_${id}`,
    ...overrides,
  }
}

function rawRequest(id, overrides = {}) {
  return {
    id,
    createdAt: '2026-12-29T00:00:00Z',
    expiresAt: '2099-12-29T00:05:00Z',
    source: 'ucu',
    kind: 'app_access',
    title: 'CANARY_TITLE',
    body: 'CANARY_BODY',
    actions: [{ id: 'allow', label: 'Allow', style: 'primary', password: false }],
    passwordRejected: false,
    hasScreenshot: false,
    origin: { pid: 42, chain: [], env: {} },
    ...overrides,
  }
}

test('push notifier sends one generic, content-free notification per batch and forgets terminal ids', async () => {
  const home = makeHome()
  const calls = []
  const fetchImpl = async (url, init) => {
    calls.push({ url, init })
    return { ok: true, status: 200, json: async () => ({ ok: true, sent: 1, failed: 0 }) }
  }
  const logs = []
  const notifier = new UcuPushNotifier({
    dshHome: home,
    env: {},
    logger: { info: (fields) => logs.push(fields), warn: (fields) => logs.push(fields) },
    fetchImpl,
    debounceMs: 60000,
  })
  try {
    assert.equal(notifier.dshHome, home)
    const first = view('r1', { routing: { scope: 'dsh_session', sessionId: 'session-one' } })
    notifier.observe(first)
    notifier.observe(first)
    notifier.observe(view('r2', { routing: { scope: 'dsh_session', sessionId: 'session-one' } }))
    await notifier.flush()
    assert.equal(calls.length, 1)
    assert.equal(calls[0].url, 'http://127.0.0.1:32123/pwa/push/send')
    assert.equal(calls[0].init.method, 'POST')
    assert.equal(calls[0].init.headers['Content-Type'], 'application/json')
    const payload = JSON.parse(calls[0].init.body)
    assert.equal(payload.title, 'UCU 等你处理')
    assert.equal(payload.body, '有一个请求正在等待你在 Mac 上处理')
    assert.equal(payload.tag, 'ucu-request')
    assert.equal(payload.url, '/?session=session-one#ucu-request')
    assert.equal(payload.sessionId, 'session-one')
    const serialized = calls[0].init.body
    assert.equal(serialized.includes('CANARY'), false)
    assert.equal(serialized.includes('app_access'), false)
    assert.equal(serialized.includes('Allow'), false)
    assert.equal(logs.some((line) => line.result === 'sent'), true)

    // Same request updates do not re-notify; a terminal view frees the id.
    notifier.observe(view('r1', { phase: 'submitting' }))
    await notifier.flush()
    assert.equal(calls.length, 1)
    notifier.observe(view('r1', { phase: 'terminal' }))
    notifier.observe(view('r1', { routing: { scope: 'dsh_session', sessionId: 'session-two' } }))
    await notifier.flush()
    assert.equal(calls.length, 2)
    assert.equal(JSON.parse(calls[1].init.body).url, '/?session=session-two#ucu-request')

    // A batch spanning different sessions must not route to either session.
    notifier.observe(view('r3', { routing: { scope: 'dsh_session', sessionId: 'session-a' } }))
    notifier.observe(view('r4', { routing: { scope: 'dsh_session', sessionId: 'session-b' } }))
    await notifier.flush()
    assert.equal(calls.length, 3)
    const mixed = JSON.parse(calls[2].init.body)
    assert.equal(mixed.url, '/')
    assert.equal(Object.hasOwn(mixed, 'sessionId'), false)
  } finally {
    notifier.dispose()
    rmSync(home, { recursive: true, force: true })
  }
})

test('push notifier respects language env, missing gateway and failed sends', async () => {
  const home = makeHome()
  const calls = []
  const logs = []
  const english = new UcuPushNotifier({
    dshHome: home,
    env: { DSH_PUSH_LANG: 'en' },
    logger: { info: (fields) => logs.push(fields), warn: (fields) => logs.push(fields) },
    fetchImpl: async (url, init) => {
      calls.push({ url, init })
      return { ok: true, status: 200, json: async () => ({ ok: true, sent: 1, failed: 0 }) }
    },
    debounceMs: 60000,
  })
  try {
    english.observe(view('en-1'))
    await english.flush()
    const payload = JSON.parse(calls[0].init.body)
    assert.equal(payload.title, 'UCU needs your attention')
    assert.equal(payload.body, 'A request is waiting for you on the Mac')

    const failing = new UcuPushNotifier({
      dshHome: home,
      env: {},
      logger: { info: (fields) => logs.push(fields), warn: (fields) => logs.push(fields) },
      fetchImpl: async () => { throw new Error('offline') },
      debounceMs: 60000,
    })
    failing.observe(view('fail-1'))
    await failing.flush()
    assert.equal(logs.some((line) => line.result === 'failed'), true)
    failing.dispose()

    const emptyHome = mkdtempSync(join(tmpdir(), 'ucu-notify-empty-'))
    let fetched = false
    const missing = new UcuPushNotifier({
      dshHome: emptyHome,
      env: {},
      fetchImpl: async () => { fetched = true; return { ok: true, json: async () => ({ sent: 1 }) } },
      debounceMs: 60000,
    })
    missing.observe(view('missing-1'))
    await missing.flush()
    assert.equal(fetched, false)
    missing.dispose()
    rmSync(emptyHome, { recursive: true, force: true })
  } finally {
    english.dispose()
    rmSync(home, { recursive: true, force: true })
  }
})

test('push notifier resolves a DSH-unscoped request to the active UCU MCP session at flush time', async () => {
  const home = makeHome()
  const calls = []
  let resolvedSession = null
  const notifier = new UcuPushNotifier({
    dshHome: home,
    env: {},
    resolveSession: () => resolvedSession,
    fetchImpl: async (url, init) => {
      calls.push({ url, init })
      return { ok: true, status: 200, json: async () => ({ ok: true, sent: 1, failed: 0 }) }
    },
    debounceMs: 60000,
  })
  try {
    // The tool/call event may be delivered after request.opened; resolution
    // happens when the debounce window flushes, not when the request arrives.
    notifier.observe(view('mcp-1', { routing: { scope: 'dsh_unscoped' } }))
    resolvedSession = 'session-mcp'
    await notifier.flush()
    assert.equal(calls.length, 1)
    const routed = JSON.parse(calls[0].init.body)
    assert.equal(routed.url, '/?session=session-mcp#ucu-request')
    assert.equal(routed.sessionId, 'session-mcp')
    assert.equal(calls[0].init.body.includes('CANARY'), false)

    // Explicit DSH session routing still takes precedence over the resolver.
    notifier.observe(view('explicit-1', { routing: { scope: 'dsh_session', sessionId: 'session-explicit' } }))
    await notifier.flush()
    assert.equal(calls.length, 2)
    assert.equal(JSON.parse(calls[1].init.body).sessionId, 'session-explicit')

    // Unscoped requests in one batch share the unique resolved session.
    notifier.observe(view('mcp-2', { routing: { scope: 'dsh_unscoped' } }))
    notifier.observe(view('mcp-3', { routing: { scope: 'dsh_unscoped' } }))
    await notifier.flush()
    assert.equal(calls.length, 3)
    assert.equal(JSON.parse(calls[2].init.body).sessionId, 'session-mcp')

    // An unresolved or ambiguous unscoped request falls back to the homepage.
    resolvedSession = null
    notifier.observe(view('mcp-4', { routing: { scope: 'dsh_unscoped' } }))
    await notifier.flush()
    assert.equal(calls.length, 4)
    const unattributed = JSON.parse(calls[3].init.body)
    assert.equal(unattributed.url, '/')
    assert.equal(Object.hasOwn(unattributed, 'sessionId'), false)

    // A batch mixing an explicit session with a different resolved session
    // must not route to either.
    resolvedSession = 'session-mcp'
    notifier.observe(view('mcp-5', { routing: { scope: 'dsh_unscoped' } }))
    notifier.observe(view('explicit-2', { routing: { scope: 'dsh_session', sessionId: 'session-other' } }))
    await notifier.flush()
    assert.equal(calls.length, 5)
    const mixed = JSON.parse(calls[4].init.body)
    assert.equal(mixed.url, '/')
    assert.equal(Object.hasOwn(mixed, 'sessionId'), false)
  } finally {
    notifier.dispose()
    rmSync(home, { recursive: true, force: true })
  }
})

test('push notifier treats the Host owner as authoritative and only retries unresolved DSH requests', async () => {
  const home = makeHome()
  const calls = []
  let fallback = 'session-fallback'
  const notifier = new UcuPushNotifier({
    dshHome: home,
    env: {},
    resolveSession: () => fallback,
    fetchImpl: async (url, init) => {
      calls.push({ url, init })
      return { ok: true, status: 200, json: async () => ({ ok: true, sent: 1, failed: 0 }) }
    },
    debounceMs: 60000,
  })
  try {
    // A persisted owner wins over any resolver result.
    notifier.observe(view('owned-1', {
      ownerSessionId: 'session-owned',
      routing: { scope: 'dsh_unscoped' },
    }))
    await notifier.flush()
    assert.equal(calls.length, 1)
    assert.equal(JSON.parse(calls[0].init.body).sessionId, 'session-owned')
    assert.equal(JSON.parse(calls[0].init.body).url, '/?session=session-owned#ucu-request')

    // A system request with a null owner is a machine request: never resolve it.
    notifier.observe(view('machine-1', {
      ownerSessionId: null,
      routing: { scope: 'system' },
    }))
    await notifier.flush()
    const machine = JSON.parse(calls[1].init.body)
    assert.equal(machine.url, '/')
    assert.equal(Object.hasOwn(machine, 'sessionId'), false)

    // An unresolved DSH request may be retried at send time when the tracker
    // learns the active session just after request.opened.
    fallback = null
    notifier.observe(view('unresolved-1', {
      ownerSessionId: null,
      routing: { scope: 'dsh_unscoped' },
    }))
    await notifier.flush()
    assert.equal(JSON.parse(calls[2].init.body).url, '/')

    fallback = 'session-late'
    notifier.observe(view('unresolved-2', {
      ownerSessionId: null,
      routing: { scope: 'dsh_unscoped' },
    }))
    await notifier.flush()
    assert.equal(JSON.parse(calls[3].init.body).sessionId, 'session-late')
  } finally {
    notifier.dispose()
    rmSync(home, { recursive: true, force: true })
  }
})

test('bridge reports new visible requests to the notifier and forgets closed ids', () => {
  const seen = []
  const notifier = {
    observe: (entry) => seen.push(['observe', entry.requestId, entry.phase]),
    observeMany: (entries) => seen.push(['observeMany', entries.map((entry) => entry.requestId).join(',')]),
    forget: (requestId) => seen.push(['forget', requestId]),
  }
  const store = new UcuRequestStore({
    onlyDshRequests: true,
    setTimer: () => 1,
    clearTimer: () => {},
  })
  const codec = new UcuProtocolCodec()
  const supervisor = Object.assign(new EventEmitter(), { generation: 1, markConnected() {} })
  const bridge = new UcuBridge({
    supervisor,
    codec,
    store,
    hub: { publishAuto() {} },
    logger: null,
    notifier,
  })

  bridge.handleLine(1, JSON.stringify({ type: 'request.opened', request: rawRequest('hidden-1') }))
  assert.deepEqual(seen, [])

  bridge.handleLine(1, JSON.stringify({
    type: 'request.opened',
    request: rawRequest('visible-1', { origin: { pid: 42, chain: [], env: { DSH_UCU_ORIGIN: '1' } } }),
  }))
  assert.deepEqual(seen, [['observe', 'visible-1', 'ready']])

  bridge.handleLine(1, JSON.stringify({
    type: 'request.updated',
    request: rawRequest('visible-1', {
      title: 'changed',
      origin: { pid: 42, chain: [], env: { DSH_UCU_ORIGIN: '1' } },
    }),
  }))
  assert.deepEqual(seen.at(-1), ['observe', 'visible-1', 'ready'])

  bridge.handleLine(1, JSON.stringify({
    type: 'request.closed',
    id: 'visible-1',
    reason: 'answered',
    action: 'allow',
    callWaiting: true,
  }))
  assert.deepEqual(seen.at(-1), ['forget', 'visible-1'])

  bridge.handleLine(1, JSON.stringify({
    type: 'snapshot',
    requests: [rawRequest('snap-1', { origin: { pid: 42, chain: [], env: { DSH_UCU_ORIGIN: '1' } } })],
  }))
  assert.deepEqual(seen.at(-1), ['observeMany', 'snap-1'])
})
