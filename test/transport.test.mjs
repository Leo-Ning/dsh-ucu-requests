import test from 'node:test'
import assert from 'node:assert/strict'
import { evaluateAnswerTransport, isLoopbackHost } from '../lib/transport.js'

test('loopback host detection accepts only local addresses', () => {
  for (const host of [
    '127.0.0.1',
    '127.1.2.3',
    '::1',
    '0:0:0:0:0:0:0:1',
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    '[::1]',
    'localhost',
    '::1%lo0',
  ]) {
    assert.equal(isLoopbackHost(host), true, host)
  }
  for (const host of [
    '0.0.0.0',
    '::',
    '::ffff:10.0.0.1',
    '192.168.1.10',
    '127.0.0.1.example.com',
    'localhost.example.com',
    '::ffff:192.168.1.1',
    '',
    'not-an-ip',
  ]) {
    assert.equal(isLoopbackHost(host), false, host)
  }
})

test('transport policy allows local loopback and direct HTTPS only and fails closed otherwise', () => {
  assert.deepEqual(
    evaluateAnswerTransport({
      webServer: { protocol: 'http:', host: '127.0.0.1' },
      connection: { allowsRemoteAuthorities: false },
    }),
    { allowed: true, readOnly: false, reason: 'loopback_http_only' },
  )
  assert.deepEqual(
    evaluateAnswerTransport({
      webServer: { protocol: 'https:', host: '0.0.0.0' },
      connection: { allowsRemoteAuthorities: true },
    }),
    { allowed: true, readOnly: false, reason: 'direct_https_listener' },
  )

  // Non-loopback plain HTTP is read-only.
  assert.equal(evaluateAnswerTransport({
    webServer: { protocol: 'http:', host: '192.168.1.10' },
    connection: { allowsRemoteAuthorities: true },
  }).allowed, false)
  // Loopback listener that accepts remote authorities is a possible reverse proxy: read-only.
  assert.deepEqual(
    evaluateAnswerTransport({
      webServer: { protocol: 'http:', host: '127.0.0.1' },
      connection: { allowsRemoteAuthorities: true },
    }),
    { allowed: false, readOnly: true, reason: 'remote_authorities_enabled' },
  )
  // Unknown / missing services or protocols fail closed.
  for (const services of [
    {},
    { webServer: { protocol: 'http:', host: '127.0.0.1' } },
    { webServer: { protocol: 'http:', host: '127.0.0.1' }, connection: {} },
    { webServer: { protocol: 'ws:', host: '127.0.0.1' }, connection: { allowsRemoteAuthorities: false } },
    { webServer: {}, connection: { allowsRemoteAuthorities: false } },
    { webServer: { protocol: 'http:', host: '0.0.0.0' }, connection: { allowsRemoteAuthorities: false } },
  ]) {
    const result = evaluateAnswerTransport(services)
    assert.equal(result.allowed, false)
    assert.equal(result.readOnly, true)
  }
})
