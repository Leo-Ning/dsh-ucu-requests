import test from 'node:test'
import assert from 'node:assert/strict'
import { UcuLogger } from '../lib/logger.js'

test('logger only serializes allow-listed fields and hashes request ids', () => {
  const lines = []
  const logger = new UcuLogger({ sink: (level, line) => lines.push({ level, line }), now: () => 1000 })
  logger.info({
    event: 'test',
    title: 'do-not-log-title',
    body: 'do-not-log-body',
    origin: { chain: [] },
    env: { DSH_SESSION_ID: 'do-not-log-env' },
    password: 'do-not-log-password',
    saveError: 'do-not-log-saveError',
    notice: 'do-not-log-notice',
    png: 'DO_NOT_LOG_PNG',
    requestId: 'raw-request-id-should-be-hashed',
    source: 'ucu',
    kind: 'system_password',
    unknownField: 'drop',
  })
  assert.equal(lines.length, 1)
  const parsed = JSON.parse(lines[0].line)
  assert.equal(parsed.event, 'test')
  assert.equal(parsed.source, 'ucu')
  assert.equal(parsed.kind, 'system_password')
  assert.equal(typeof parsed.requestIdPrefix, 'string')
  assert.equal(parsed.requestIdPrefix.length, 8)
  assert.equal(lines[0].line.includes('raw-request-id'), false)
  for (const forbidden of ['do-not-log', 'DO_NOT_LOG', 'unknownField']) {
    assert.equal(lines[0].line.includes(forbidden), false)
  }
})

test('logger rate limits, limits line size, and never throws on sink failure', () => {
  const lines = []
  let now = 0
  const logger = new UcuLogger({
    sink: (level, line) => lines.push(line),
    now: () => now,
    windowMs: 1000,
    maxPerWindow: 2,
  })
  logger.info({ event: 'one' })
  logger.info({ event: 'two' })
  logger.info({ event: 'three' })
  assert.equal(lines.length, 2)
  now = 1001
  logger.info({ event: 'four' })
  assert.equal(lines.length, 3)

  const throwing = new UcuLogger({ sink: () => { throw new Error('disk full') } })
  assert.doesNotThrow(() => throwing.error({ event: 'still-alive' }))

  const dropped = []
  const tiny = new UcuLogger({
    sink: (level, line) => dropped.push(line),
    maxLineBytes: 40,
  })
  tiny.info({ event: 'very-long-event-name-that-cannot-fit' })
  assert.match(dropped[0], /log_dropped/)
})

test('logger cleans control characters and truncates long strings', () => {
  const lines = []
  const logger = new UcuLogger({ sink: (level, line) => lines.push(line) })
  logger.warn({ event: 'x'.repeat(500), code: 'bad\u0000code\n' })
  const parsed = JSON.parse(lines[0])
  assert.ok(parsed.event.length <= 160)
  assert.equal(parsed.code.includes('\u0000'), false)
  assert.equal(parsed.code.includes('\n'), false)
})
