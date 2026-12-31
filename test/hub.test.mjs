import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { UcuStateHub } from '../lib/hub.js'

class FakeStore extends EventEmitter {
  constructor() {
    super()
    this.views = []
  }
  getViews() { return this.views }
  getPendingCount() { return this.views.length }
  getHiddenCount() { return 0 }
  getTerminalCount() { return 0 }
}

class FakeSupervisor extends EventEmitter {
  constructor() {
    super()
    this.status = { connection: 'starting', generation: 1, childAlive: true, reconnectCount: 0 }
  }
  getStatus() { return this.status }
}

function makeHub(options = {}) {
  const store = new FakeStore()
  const supervisor = new FakeSupervisor()
  const hub = new UcuStateHub({
    store,
    supervisor,
    hostInstanceId: 'host-1',
    maxQueuedFrames: options.maxQueuedFrames ?? 128,
    now: () => '2026-12-29T00:00:00.000Z',
  })
  return { store, supervisor, hub }
}

function view(id, revision) {
  return { requestId: id, revision, title: `title-${id}`, actions: [], origin: { chain: [] }, routing: { scope: 'unattributed' }, phase: 'ready' }
}

test('initial snapshot, upsert, status, snapshot and abort cleanup', async () => {
  const { store, supervisor, hub } = makeHub()
  store.views = [view('a', 1)]
  const controller = new AbortController()
  const iterator = hub.subscribe(controller.signal)[Symbol.asyncIterator]()

  const first = await iterator.next()
  assert.equal(first.value.type, 'snapshot')
  assert.equal(first.value.hostInstanceId, 'host-1')
  assert.equal(first.value.serverTime, '2026-12-29T00:00:00.000Z')
  assert.equal(first.value.connection, 'starting')
  assert.deepEqual(first.value.requests, [view('a', 1)])
  assert.equal(hub.getWatcherCount(), 1)

  store.emit('upsert', view('b', 1))
  const upsert = await iterator.next()
  assert.equal(upsert.value.type, 'upsert')
  assert.equal(upsert.value.request.requestId, 'b')

  supervisor.status = { ...supervisor.status, connection: 'connected', lastErrorCode: undefined }
  supervisor.emit('status', supervisor.status)
  const status = await iterator.next()
  assert.equal(status.value.type, 'status')
  assert.equal(status.value.connection, 'connected')
  assert.equal('lastErrorCode' in status.value, false)

  supervisor.status = { ...supervisor.status, connection: 'reconnecting', lastErrorCode: 'process_exited' }
  supervisor.emit('status', supervisor.status)
  const errorStatus = await iterator.next()
  assert.equal(errorStatus.value.lastErrorCode, 'process_exited')

  store.emit('snapshot')
  const snapshot = await iterator.next()
  assert.equal(snapshot.value.type, 'snapshot')

  controller.abort()
  const ended = await iterator.next()
  assert.equal(ended.done, true)
  assert.equal(hub.getWatcherCount(), 0)
  hub.dispose()
})

test('per-request coalescing keeps only the latest frame for an id', async () => {
  const { store, hub } = makeHub({ maxQueuedFrames: 100 })
  const controller = new AbortController()
  const iterator = hub.subscribe(controller.signal)[Symbol.asyncIterator]()
  await iterator.next() // initial snapshot

  store.emit('upsert', view('a', 1))
  store.emit('upsert', view('a', 2))
  store.emit('remove', { requestId: 'a', revision: 3 })
  store.emit('status', { type: 'status' }) // not used by hub directly; keep types only via supervisor/store
  const frame = await iterator.next()
  assert.equal(frame.value.type, 'remove')
  assert.equal(frame.value.requestId, 'a')
  assert.equal(frame.value.revision, 3)
  controller.abort()
  hub.dispose()
})

test('slow subscriber queue is bounded and collapses to a fresh snapshot', async () => {
  const { store, supervisor, hub } = makeHub({ maxQueuedFrames: 4 })
  const controller = new AbortController()
  const iterator = hub.subscribe(controller.signal)[Symbol.asyncIterator]()
  await iterator.next() // initial empty snapshot

  for (let i = 0; i < 20; i += 1) {
    store.views = [view(`id-${i}`, 1)]
    store.emit('upsert', view(`id-${i}`, 1))
  }
  supervisor.status = { ...supervisor.status, connection: 'connected' }
  supervisor.emit('status', supervisor.status)
  const next = await iterator.next()
  assert.equal(next.value.type, 'snapshot')
  assert.equal(next.value.requests.length, 1)
  assert.equal(next.value.requests[0].requestId, 'id-19')
  controller.abort()
  hub.dispose()
})

test('dispose closes active subscribers', async () => {
  const { hub } = makeHub()
  const controller = new AbortController()
  const iterator = hub.subscribe(controller.signal)[Symbol.asyncIterator]()
  await iterator.next()
  hub.dispose()
  const ended = await iterator.next()
  assert.equal(ended.done, true)
  assert.equal(hub.getWatcherCount(), 0)
})

test('auto frame carries only notification fields and is not a pending request', async () => {
  const { store, hub } = makeHub()
  const controller = new AbortController()
  const iterator = hub.subscribe(controller.signal)[Symbol.asyncIterator]()
  await iterator.next()
  hub.publishAuto({
    title: 'Auto-filled password',
    rule: 'Example',
    at: '2026-12-29T00:00:00Z',
    origin: { chain: [{ pid: 7, path: '/Applications/Example.app' }], env: { DSH_SESSION_ID: 'not-for-frame' } },
  })
  const frame = await iterator.next()
  assert.equal(frame.value.type, 'auto')
  assert.equal(frame.value.title, 'Auto-filled password')
  assert.equal(frame.value.rule, 'Example')
  assert.equal(frame.value.at, '2026-12-29T00:00:00Z')
  assert.deepEqual(frame.value.originChain, [{ pid: 7, path: '/Applications/Example.app' }])
  assert.equal('env' in frame.value, false)
  assert.equal(JSON.stringify(frame.value).includes('not-for-frame'), false)
  assert.equal(store.getPendingCount(), 0)
  controller.abort()
  hub.dispose()
})
