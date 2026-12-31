import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { normalizeRequest } from '../lib/codec.js'
import { UcuRequestStore } from '../lib/store.js'
import { UcuLogger } from '../lib/logger.js'
import { UcuScreenshotService, validatePngBase64 } from '../lib/screenshots.js'
import { makePngBase64, mutatePngHeader } from './fixtures/png.mjs'

class FakeSupervisor extends EventEmitter {
  constructor() {
    super()
    this.generation = 3
    this.status = { connection: 'connected', childAlive: true, generation: 3 }
    this.sends = []
    this.nextId = 0
  }
  getStatus() { return this.status }
  sendCommand(command) {
    this.sends.push(command)
    return { id: ++this.nextId, writable: true }
  }
}

function makeRequest(id, overrides = {}) {
  return normalizeRequest({
    id,
    source: 'ucu',
    kind: 'app_access',
    title: `title-${id}`,
    actions: [{ id: 'allow', label: 'Allow', password: false }],
    hasScreenshot: true,
    origin: { pid: 1, chain: [], env: { DSH_UCU_ORIGIN: '1' } },
    ...overrides,
  })
}

function setup({ requests = [makeRequest('req-1')], maxBytes = 2 * 1024 * 1024, timeoutMs = 15000, timers = [] } = {}) {
  const logs = []
  const logger = new UcuLogger({ sink: (_level, line) => logs.push(line), maxPerWindow: 1000 })
  const store = new UcuRequestStore({ setTimer: () => 1, clearTimer: () => {} })
  store.applySnapshot(requests)
  const supervisor = new FakeSupervisor()
  const service = new UcuScreenshotService({
    supervisor,
    store,
    logger,
    timeoutMs,
    maxBytes,
    setTimer: (fn, ms) => { timers.push({ fn, ms }); return timers.length },
    clearTimer: () => {},
  })
  return { store, supervisor, service, logs, timers }
}

test('validatePngBase64 accepts a valid PNG and rejects malformed, wrong, truncated and oversized data', () => {
  const png = makePngBase64(4, 4)
  assert.deepEqual(validatePngBase64(png, 1024 * 1024), { ok: true })
  for (const value of ['', 'not base64!!!', png.slice(0, -4), 'AAAA', null, 123]) {
    assert.equal(validatePngBase64(value, 1024 * 1024).ok, false, String(value))
  }
  const badSignature = Buffer.from(Buffer.from(png, 'base64'))
  badSignature[0] = 0
  assert.equal(validatePngBase64(badSignature.toString('base64'), 1024 * 1024).ok, false)
  const tooLarge = validatePngBase64(png, 10)
  assert.equal(tooLarge.ok, false)
  assert.equal(tooLarge.reason, 'too_large')

  // A tiny compressed PNG must not be able to declare huge IHDR dimensions.
  assert.equal(validatePngBase64(mutatePngHeader(png, { width: 20000, height: 4 }), 1024 * 1024).ok, false)
  assert.equal(validatePngBase64(mutatePngHeader(png, { width: 4, height: 20000 }), 1024 * 1024).ok, false)
  assert.equal(validatePngBase64(mutatePngHeader(png, { width: 10000, height: 10000 }), 1024 * 1024).ok, false)
  assert.equal(validatePngBase64(mutatePngHeader(png, { width: 0, height: 4 }), 1024 * 1024).ok, false)
  assert.equal(validatePngBase64(mutatePngHeader(png, { bitDepth: 3 }), 1024 * 1024).ok, false)
  assert.equal(validatePngBase64(mutatePngHeader(png, { colorType: 5 }), 1024 * 1024).ok, false)
})

test('screenshot success is returned only to callers, merged in flight, and never stored or logged', async () => {
  const png = makePngBase64(8, 8)
  const { service, supervisor, store, logs } = setup()
  const first = service.requestScreenshot('req-1', 1)
  const second = service.requestScreenshot('req-1', 1)
  assert.equal(supervisor.sends.length, 1)
  assert.deepEqual(supervisor.sends[0], { screenshot: 'req-1' })
  assert.equal(service.handleReply({ id: 1, ok: true, png }, 3), true)
  assert.deepEqual(await first, { ok: true, pngBase64: png })
  assert.deepEqual(await second, { ok: true, pngBase64: png })
  assert.equal(service.getStats().pending, 0)
  assert.equal(service.getStats().delivered, 1)
  assert.equal(JSON.stringify(store.getViews()).includes(png), false)
  assert.equal(logs.join('\n').includes(png), false)
  assert.equal(logs.some((line) => line.includes('"event":"screenshot"') && line.includes('"result":"ok"')), true)

  const third = service.requestScreenshot('req-1', 1)
  assert.equal(supervisor.sends.length, 2)
  // A reply from another child generation is ignored.
  assert.equal(service.handleReply({ id: 2, ok: true, png }, 999), false)
  assert.equal(service.getStats().pending, 1)
  assert.equal(service.handleReply({ id: 2, ok: true, png }, 3), true)
  assert.deepEqual(await third, { ok: true, pngBase64: png })
})

test('screenshot validation and UCU error codes map to documented failures', async () => {
  const { service, supervisor, store } = setup({
    requests: [
      makeRequest('req-1'),
      makeRequest('no-shot', { hasScreenshot: false }),
      makeRequest('gone', { hasScreenshot: true }),
    ],
  })
  assert.deepEqual(await service.requestScreenshot('missing'), { ok: false, code: 'not_found' })
  assert.deepEqual(await service.requestScreenshot('no-shot'), { ok: false, code: 'no_screenshot' })
  store.applyClosed({ id: 'gone', reason: 'expired' })
  assert.deepEqual(await service.requestScreenshot('gone'), { ok: false, code: 'expired' })

  const cases = [
    [{ ok: true }, 'no_screenshot'],
    [{ ok: true, png: 'AAAA' }, 'no_screenshot'],
    [{ ok: false, error: 'no_screenshot' }, 'no_screenshot'],
    [{ ok: false, error: 'expired' }, 'expired'],
    [{ ok: false, error: 'unavailable' }, 'unavailable'],
    [{ ok: false, error: 'dialog_gone' }, 'dialog_gone'],
    [{ ok: false, error: 'future_error' }, 'no_screenshot'],
  ]
  for (const [reply, expected] of cases) {
    const promise = service.requestScreenshot('req-1')
    const id = supervisor.nextId
    assert.equal(service.handleReply({ id, ...reply }, 3), true)
    const result = await promise
    assert.equal(result.ok, false)
    assert.equal(result.code, expected)
  }
  assert.equal(store.getViews().some((view) => 'png' in view || 'pngBase64' in view), false)
})

test('oversized screenshot replies are rejected without exposing the payload', async () => {
  const png = makePngBase64(8, 8)
  const { service, supervisor, logs } = setup({ maxBytes: 16 })
  const promise = service.requestScreenshot('req-1')
  const id = supervisor.nextId
  assert.equal(service.handleReply({ id, ok: true, png }, 3), true)
  assert.deepEqual(await promise, { ok: false, code: 'no_screenshot' })
  assert.equal(logs.join('\n').includes(png), false)
  assert.equal(service.getStats().failed, 1)
  assert.equal(logs.some((line) => line.includes('"result":"too_large"')), true)
})

test('screenshot timeout and disconnect clear pending state and ignore late replies', async () => {
  const png = makePngBase64(4, 4)
  const timers = []
  const { service, logs } = setup({ timers, timeoutMs: 15000 })
  const timed = service.requestScreenshot('req-1')
  assert.equal(timers.length, 1)
  assert.equal(timers[0].ms, 15000)
  timers[0].fn()
  assert.deepEqual(await timed, { ok: false, code: 'no_screenshot' })
  assert.equal(service.getStats().pending, 0)
  assert.equal(service.handleReply({ id: 1, ok: true, png }, 3), false)

  const disconnected = service.requestScreenshot('req-1')
  service.handleStatus({ connection: 'reconnecting', generation: 3, childAlive: false })
  assert.deepEqual(await disconnected, { ok: false, code: 'not_connected' })
  assert.equal(service.handleReply({ id: 2, ok: true, png }, 3), false)

  const replaced = service.requestScreenshot('req-1')
  service.handleStatus({ connection: 'connected', generation: 4, childAlive: true })
  assert.deepEqual(await replaced, { ok: false, code: 'not_connected' })
  assert.equal(service.getStats().pending, 0)
  assert.equal(logs.join('\n').includes(png), false)
})

test('screenshot not_connected and dispose settle pending callers exactly once', async () => {
  const timers = []
  const { service, supervisor } = setup({ timers })
  supervisor.status = { connection: 'reconnecting', childAlive: false, generation: 3 }
  assert.deepEqual(await service.requestScreenshot('req-1'), { ok: false, code: 'not_connected' })
  supervisor.status = { connection: 'connected', childAlive: true, generation: 3 }
  const pending = service.requestScreenshot('req-1')
  service.dispose()
  assert.deepEqual(await pending, { ok: false, code: 'not_connected' })
  assert.equal(service.getStats().pending, 0)
  assert.deepEqual(await service.requestScreenshot('req-1'), { ok: false, code: 'internal' })
})
