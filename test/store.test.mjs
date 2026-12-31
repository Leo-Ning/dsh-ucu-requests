import test from 'node:test'
import assert from 'node:assert/strict'
import { UcuRequestStore } from '../lib/store.js'
import { normalizeRequest } from '../lib/codec.js'

function makeRequest(id, overrides = {}) {
  return normalizeRequest({
    id,
    source: 'ucu',
    kind: 'app_access',
    title: `title-${id}`,
    body: `body-${id}`,
    actions: [{ id: 'allow', label: 'Allow', style: 'primary', password: false }],
    expiresAt: '2026-12-29T00:05:00Z',
    origin: { pid: 10, chain: [{ pid: 10, path: '/Applications/Test.app/Contents/MacOS/Test' }], env: {} },
    ...overrides,
  })
}

function makeStore(options = {}) {
  let now = options.startNow ?? 1000
  const timers = new Map()
  let nextTimer = 0
  const store = new UcuRequestStore({
    onlyDshRequests: options.onlyDshRequests ?? false,
    terminalRetentionMs: options.terminalRetentionMs ?? 1000,
    terminalMaxEntries: options.terminalMaxEntries ?? 50,
    now: () => now,
    setTimer: (fn, ms) => {
      const id = ++nextTimer
      timers.set(id, { fn, ms })
      return id
    },
    clearTimer: (id) => timers.delete(id),
    resolveOwnerSession: options.resolveOwnerSession ?? null,
  })
  return {
    store,
    advance(ms) {
      now += ms
    },
    runTimers() {
      for (const [id, entry] of [...timers]) {
        timers.delete(id)
        entry.fn()
      }
    },
    timers,
  }
}

test('routing uses system, session env, origin marker, then unattributed; views never expose env', () => {
  const { store } = makeStore()
  const events = []
  store.on('upsert', (view) => events.push(view))

  store.applyOpened(makeRequest('sys', { source: 'system', origin: undefined }))
  store.applyOpened(makeRequest('session', { origin: { pid: 1, chain: [], env: { DSH_SESSION_ID: 'session-xyz', OTHER: 'ignored' } } }))
  store.applyOpened(makeRequest('unscoped', { origin: { pid: 1, chain: [], env: { DSH_UCU_ORIGIN: '1' } } }))
  store.applyOpened(makeRequest('host', { origin: { pid: 1, chain: [], env: { OTHER: 'ignored' } } }))

  const views = new Map(store.getViews().map((view) => [view.requestId, view]))
  assert.deepEqual(views.get('sys').routing, { scope: 'system' })
  assert.deepEqual(views.get('session').routing, { scope: 'dsh_session', sessionId: 'session-xyz' })
  assert.deepEqual(views.get('unscoped').routing, { scope: 'dsh_unscoped' })
  assert.deepEqual(views.get('host').routing, { scope: 'unattributed' })
  for (const view of views.values()) {
    assert.equal('env' in view.origin, false)
    assert.equal(JSON.stringify(view).includes('OTHER'), false)
  }
  assert.equal(events.length, 4)
  assert.equal(store.getPendingCount(), 4)
  store.dispose()
})

test('request views carry the owning conversation for session and resolved DSH MCP requests', () => {
  let resolved = 'session-mcp'
  let resolveCalls = 0
  let throws = false
  const { store } = makeStore({
    resolveOwnerSession: () => {
      resolveCalls += 1
      if (throws) throw new Error('tracker unavailable')
      return resolved
    },
  })
  try {
    const sys = store.applyOpened(makeRequest('sys', { source: 'system', origin: undefined }))
    const host = store.applyOpened(makeRequest('host'))
    const direct = store.applyOpened(makeRequest('direct', {
      origin: { pid: 1, chain: [], env: { DSH_SESSION_ID: 'session-direct' } },
    }))
    const mcp = store.applyOpened(makeRequest('mcp', {
      origin: { pid: 1, chain: [], env: { DSH_UCU_ORIGIN: '1' } },
    }))
    assert.equal(sys.ownerSessionId, null)
    assert.equal(host.ownerSessionId, null)
    assert.equal(direct.ownerSessionId, 'session-direct')
    assert.equal(mcp.ownerSessionId, 'session-mcp')
    assert.equal(resolveCalls, 1)
    assert.equal(Object.hasOwn(mcp, 'ownerSessionId'), true)

    // The owner stays fixed when the request is updated and the active call
    // tracker no longer points at the original session (or points elsewhere).
    resolved = 'session-other'
    const updated = store.applyUpdated(makeRequest('mcp', {
      title: 'updated',
      origin: { pid: 1, chain: [], env: { DSH_UCU_ORIGIN: '1' } },
    }))
    assert.equal(updated.ownerSessionId, 'session-mcp')
    assert.equal(resolveCalls, 1)

    // An explicit session always wins and follows explicit routing changes.
    const moved = store.applyUpdated(makeRequest('direct', {
      origin: { pid: 1, chain: [], env: { DSH_SESSION_ID: 'session-direct-2' } },
    }))
    assert.equal(moved.ownerSessionId, 'session-direct-2')
    assert.equal(resolveCalls, 1)

    // A resolution failure must not throw or invent a conversation.
    throws = true
    const unknown = store.applyOpened(makeRequest('unknown', {
      origin: { pid: 1, chain: [], env: { DSH_UCU_ORIGIN: '1' } },
    }))
    assert.equal(unknown.ownerSessionId, null)
    assert.equal(resolveCalls, 2)
  } finally {
    store.dispose()
  }
})

test('onlyDshRequests hides unattributed requests without retaining their content', () => {
  const { store } = makeStore({ onlyDshRequests: true })
  const removals = []
  store.on('remove', (change) => removals.push(change))
  const hidden = makeRequest('hidden', { title: 'secret title', body: 'secret body', origin: { pid: 1, chain: [], env: {} } })
  assert.equal(store.applyOpened(hidden), null)
  assert.equal(store.getViews().length, 0)
  assert.equal(store.getHiddenCount(), 1)
  assert.equal(store.records.has('hidden'), false)

  // system is always visible regardless of the filter
  assert.ok(store.applyOpened(makeRequest('sys', { source: 'system', origin: undefined })))

  // origin added later makes the hidden request visible
  const visible = makeRequest('hidden', {
    origin: { pid: 1, chain: [], env: { DSH_SESSION_ID: 'session-new' } },
  })
  const view = store.applyUpdated(visible)
  assert.equal(view.revision, 1)
  assert.equal(store.getHiddenCount(), 0)
  assert.equal(view.routing.scope, 'dsh_session')

  // origin removed later hides it again and emits remove
  const hiddenAgain = makeRequest('hidden', { origin: { pid: 1, chain: [], env: {} } })
  assert.equal(store.applyUpdated(hiddenAgain), null)
  assert.equal(store.getViews().some((item) => item.requestId === 'hidden'), false)
  assert.deepEqual(removals, [{ requestId: 'hidden', revision: 2 }])
  assert.equal(store.getHiddenCount(), 1)
  store.dispose()
})

test('opened/updated/closed/opened transitions and duplicate events', () => {
  const { store } = makeStore()
  const upserts = []
  store.on('upsert', (view) => upserts.push(view))

  const opened = store.applyOpened(makeRequest('a'))
  assert.equal(opened.revision, 1)
  assert.equal(opened.phase, 'ready')
  assert.equal(opened.actions[0].label, 'Allow')

  const updated = store.applyUpdated(makeRequest('a', { title: 'updated', kind: 'payment' }))
  assert.equal(updated.revision, 2)
  assert.equal(updated.title, 'updated')
  assert.equal(updated.kind, 'payment')

  const closed = store.applyClosed({
    id: 'a', reason: 'answered', action: 'allow', saveError: 'not saved', callWaiting: false,
  })
  assert.equal(closed.phase, 'terminal')
  assert.equal(closed.revision, 3)
  assert.deepEqual(closed.terminal, {
    reason: 'answered', action: 'allow', saveError: 'not saved', callWaiting: false,
  })

  assert.equal(store.applyClosed({ id: 'a', reason: 'expired' }), null)
  assert.equal(store.applyUpdated(makeRequest('a', { title: 'must not revive' })), null)
  assert.equal(store.applyClosed({ id: 'unknown', reason: 'expired' }), null)

  const reopened = store.applyOpened(makeRequest('a', { title: 'new request same id' }))
  assert.equal(reopened.revision, 4)
  assert.equal(reopened.phase, 'ready')
  assert.equal('terminal' in reopened, false)
  assert.equal(upserts.length, 4)
  store.dispose()
})

test('snapshot replaces active requests and clears terminal records from the previous connection', () => {
  const { store } = makeStore()
  let snapshots = 0
  store.on('snapshot', () => { snapshots += 1 })
  store.applyOpened(makeRequest('a'))
  store.applyOpened(makeRequest('b'))
  store.applyClosed({ id: 'b', reason: 'expired' })

  store.applySnapshot([makeRequest('a', { title: 'a2' }), makeRequest('c')])
  assert.equal(snapshots, 1)
  const views = new Map(store.getViews().map((view) => [view.requestId, view]))
  assert.deepEqual([...views.keys()].sort(), ['a', 'c'])
  assert.equal(views.get('a').title, 'a2')
  assert.equal(views.get('a').revision, 2)
  assert.equal(views.get('c').revision, 1)
  assert.equal(views.has('b'), false)
  assert.equal(store.getTerminalCount(), 0)
  store.dispose()
})

test('snapshot containing the same id as a terminal record resets it to active', () => {
  const { store } = makeStore()
  store.applyOpened(makeRequest('a'))
  store.applyClosed({ id: 'a', reason: 'expired' })
  store.applySnapshot([makeRequest('a', { title: 'active again' })])

  const after = new Map(store.getViews().map((view) => [view.requestId, view]))
  assert.deepEqual([...after.keys()], ['a'])
  assert.equal(after.get('a').phase, 'ready')
  assert.equal(after.get('a').revision, 3)
  store.dispose()
})

test('hidden snapshot entries are not retained and hidden ids are replaced with the snapshot', () => {
  const { store } = makeStore({ onlyDshRequests: true })
  store.applyOpened(makeRequest('old-hidden', { origin: { pid: 1, chain: [], env: {} } }))
  store.applySnapshot([
    makeRequest('new-hidden', { title: 'secret snapshot title', origin: { pid: 1, chain: [], env: {} } }),
    makeRequest('visible', { origin: { pid: 1, chain: [], env: { DSH_UCU_ORIGIN: '1' } } }),
  ])
  assert.deepEqual(store.getHiddenIds?.() ?? [...store.hiddenIds], ['new-hidden'])
  assert.equal(store.records.has('new-hidden'), false)
  assert.equal(JSON.stringify(store.getViews()).includes('secret snapshot title'), false)
  assert.equal(store.getHiddenCount(), 1)
  store.dispose()
})

test('terminal retention and max entries remove old records with remove events', () => {
  const { store, advance, runTimers } = makeStore({ terminalRetentionMs: 1000, terminalMaxEntries: 2 })
  const removals = []
  store.on('remove', (change) => removals.push(change))

  store.applyOpened(makeRequest('a'))
  store.applyOpened(makeRequest('b'))
  store.applyOpened(makeRequest('c'))
  store.applyClosed({ id: 'a', reason: 'expired' })
  store.applyClosed({ id: 'b', reason: 'expired' })
  store.applyClosed({ id: 'c', reason: 'expired' })
  assert.equal(store.getTerminalCount(), 2)
  assert.equal(store.records.has('a'), false)
  assert.deepEqual(removals[0], { requestId: 'a', revision: 3 })

  advance(999)
  assert.deepEqual(store.prune(), [])
  advance(1)
  const pruned = store.prune()
  assert.equal(pruned.length, 2)
  assert.equal(store.getTerminalCount(), 0)
  assert.equal(store.records.size, 0)
  runTimers()
  store.dispose()
})

test('terminal timer prunes on its own via injected scheduler', () => {
  const { store, advance, runTimers } = makeStore({ terminalRetentionMs: 500 })
  store.applyOpened(makeRequest('a'))
  store.applyClosed({ id: 'a', reason: 'dismissed' })
  advance(500)
  runTimers()
  assert.equal(store.records.size, 0)
  store.dispose()
})

test('setOnlyDshRequests filters unattributed records at runtime without retaining them', () => {
  const { store } = makeStore()
  const removals = []
  let snapshots = 0
  store.on('remove', (change) => removals.push(change))
  store.on('snapshot', () => { snapshots += 1 })
  store.applyOpened(makeRequest('sys', { source: 'system', origin: undefined }))
  store.applyOpened(makeRequest('dsh', { origin: { pid: 1, chain: [], env: { DSH_SESSION_ID: 'session-1' } } }))
  store.applyOpened(makeRequest('host', {
    title: 'HOST_PRIVATE_TITLE',
    origin: { pid: 1, chain: [], env: {} },
  }))
  assert.equal(store.getViews().length, 3)

  store.setOnlyDshRequests(true)
  assert.equal(snapshots, 1)
  assert.deepEqual(store.getViews().map((view) => view.requestId).sort(), ['dsh', 'sys'])
  assert.equal(store.getHiddenCount(), 1)
  assert.equal(removals.length, 1)
  assert.equal(removals[0].requestId, 'host')
  assert.equal(JSON.stringify(store.getViews()).includes('HOST_PRIVATE_TITLE'), false)

  store.setOnlyDshRequests(true)
  assert.equal(removals.length, 1)
  store.setOnlyDshRequests(false)
  assert.equal(snapshots, 2)
  assert.equal(store.getHiddenCount(), 0)
  // Content of a hidden request was not retained; it returns only with a new event.
  assert.deepEqual(store.getViews().map((view) => view.requestId).sort(), ['dsh', 'sys'])
  store.applyOpened(makeRequest('host', { origin: { pid: 1, chain: [], env: {} } }))
  assert.deepEqual(store.getViews().map((view) => view.requestId).sort(), ['dsh', 'host', 'sys'])
  store.dispose()
})
