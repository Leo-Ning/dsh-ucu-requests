import test from 'node:test'
import assert from 'node:assert/strict'
import { UcuProtocolCodec, normalizeRequest } from '../lib/codec.js'

function request(overrides = {}) {
  return {
    id: 'req-1',
    createdAt: '2026-12-29T00:00:00Z',
    expiresAt: '2026-12-29T00:05:00Z',
    source: 'ucu',
    kind: 'system_password',
    title: 'Example title',
    body: 'Example body',
    actions: [{ id: 'allow', label: 'Allow', style: 'primary', password: false }],
    passwordRejected: false,
    hasScreenshot: false,
    origin: {
      pid: 123,
      chain: [{ pid: 123, path: '/Applications/Example.app/Contents/MacOS/Example' }],
      env: { DSH_SESSION_ID: 'session-a', DSH_UCU_ORIGIN: '1', SECRET_ENV: 'must-not-be-kept' },
    },
    ...overrides,
  }
}

test('normalizeRequest keeps documented fields, drops unknown fields and non-requested env', () => {
  const normalized = normalizeRequest(request({ unknownField: 'drop me', body: undefined }))
  assert.equal(normalized.id, 'req-1')
  assert.equal(normalized.title, 'Example title')
  assert.equal('body' in normalized, false)
  assert.equal('unknownField' in normalized, false)
  assert.deepEqual(normalized.actions, [{ id: 'allow', label: 'Allow', style: 'primary', password: false }])
  assert.deepEqual(normalized.origin.env, { DSH_SESSION_ID: 'session-a', DSH_UCU_ORIGIN: '1' })
  assert.deepEqual(normalized.origin.chain, [{ pid: 123, path: '/Applications/Example.app/Contents/MacOS/Example' }])
  assert.equal(normalizeRequest({ title: 'no id' }), null)
})

test('normalizeRequest tolerates missing optional fields', () => {
  const normalized = normalizeRequest({ id: 'minimal' })
  assert.deepEqual(normalized.actions, [])
  assert.equal(normalized.source, '')
  assert.equal(normalized.kind, '')
  assert.equal(normalized.title, '')
  assert.equal(normalized.passwordRejected, false)
  assert.equal(normalized.hasScreenshot, false)
  assert.deepEqual(normalized.origin, { chain: [], env: {} })
})

test('decodeLine handles known events and ignores unknown fields/events', () => {
  const codec = new UcuProtocolCodec()
  assert.deepEqual(codec.decodeLine(''), null)
  assert.equal(codec.getStats().emptyLines, 1)

  const snapshot = codec.decodeLine(JSON.stringify({ type: 'snapshot', requests: [request()], extra: 1 }))
  assert.equal(snapshot.type, 'snapshot')
  assert.equal(snapshot.requests.length, 1)
  assert.equal(snapshot.requests[0].id, 'req-1')

  const opened = codec.decodeLine(JSON.stringify({ type: 'request.opened', request: request({ id: 'req-2' }) }))
  assert.equal(opened.type, 'request.opened')
  assert.equal(opened.request.id, 'req-2')

  const updated = codec.decodeLine(JSON.stringify({ type: 'request.updated', request: request({ id: 'req-2', title: 'Updated' }) }))
  assert.equal(updated.request.title, 'Updated')

  const closed = codec.decodeLine(JSON.stringify({
    type: 'request.closed', id: 'req-2', reason: 'answered', action: 'allow', saveError: 'nope', callWaiting: false,
  }))
  assert.deepEqual(closed, {
    type: 'request.closed', id: 'req-2', reason: 'answered', action: 'allow', saveError: 'nope', callWaiting: false,
  })

  const auto = codec.decodeLine(JSON.stringify({
    type: 'request.auto', title: 'auto', origin: request().origin, rule: 'Example', at: '2026-12-29T00:00:00Z',
  }))
  assert.equal(auto.type, 'request.auto')
  assert.equal(auto.title, 'auto')
  assert.equal(codec.getStats().autoEvents, 1)

  const replyOk = codec.decodeLine(JSON.stringify({
    type: 'reply', id: 4, ok: true, action: 'password', saveError: 'save failed', notice: 'unknown', png: 'FAKE_PNG_MARKER',
  }))
  assert.deepEqual(replyOk, {
    type: 'reply',
    reply: { id: 4, ok: true, action: 'password', saveError: 'save failed', notice: 'unknown', png: 'FAKE_PNG_MARKER' },
  })
  assert.equal(replyOk.reply.png, 'FAKE_PNG_MARKER')

  const replyError = codec.decodeLine(JSON.stringify({ type: 'reply', id: 5, error: 'busy' }))
  assert.deepEqual(replyError, { type: 'reply', reply: { id: 5, ok: false, error: 'busy' } })

  assert.equal(codec.decodeLine(JSON.stringify({ type: 'unknown.event', x: 1 })), null)
  assert.equal(codec.decodeLine('{not json'), null)
  assert.equal(codec.decodeLine(JSON.stringify({ type: 'request.opened', request: { title: 'missing id' } })), null)
  assert.equal(codec.getStats().unknownEvents, 1)
  assert.equal(codec.getStats().malformedLines, 1)
  assert.equal(codec.getStats().invalidEvents, 1)
  assert.ok(codec.getStats().parsed >= 6)
})

test('partially malformed snapshot is ignored rather than clearing state', () => {
  const codec = new UcuProtocolCodec()
  const event = codec.decodeLine(JSON.stringify({
    type: 'snapshot', requests: [request(), { title: 'invalid' }],
  }))
  assert.equal(event, null)
  assert.equal(codec.getStats().invalidRequests, 1)
  assert.equal(codec.getStats().invalidEvents, 1)
})

test('closed defaults unknown/missing reason without crashing', () => {
  const codec = new UcuProtocolCodec()
  assert.deepEqual(codec.decodeLine(JSON.stringify({ type: 'request.closed', id: 'r' })), {
    type: 'request.closed', id: 'r', reason: 'unknown',
  })
  assert.equal(codec.decodeLine(JSON.stringify({ type: 'request.closed', reason: 'expired' })), null)
})
