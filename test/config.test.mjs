import test from 'node:test'
import assert from 'node:assert/strict'
import { Config, CONFIG_DEFAULTS, UCU_REQUEST_ARGS, normalizeConfig, resolveUcuPath, validateConfig } from '../lib/config.js'

test('config defaults and standard schema', () => {
  const result = Config['~standard'].validate({})
  assert.equal(result.issues, undefined)
  assert.deepEqual(result.value, CONFIG_DEFAULTS)
  assert.deepEqual(UCU_REQUEST_ARGS, ['requests', '--env', 'DSH_SESSION_ID', '--env', 'DSH_UCU_ORIGIN'])
})

test('config accepts valid overrides', () => {
  const value = normalizeConfig({
    ucuPath: '/tmp/fake-ucu',
    onlyDshRequests: true,
    reconnectInitialMs: 50,
    reconnectMaxMs: 500,
    maxEventLineBytes: 2048,
    terminalRetentionMs: 1000,
    terminalMaxEntries: 2,
    maxPasswordLength: 64,
    screenshotTimeoutMs: 5000,
    maxScreenshotBytes: 1048576,
  })
  assert.equal(value.ucuPath, '/tmp/fake-ucu')
  assert.equal(value.onlyDshRequests, true)
  assert.equal(value.reconnectInitialMs, 50)
  assert.equal(value.maxEventLineBytes, 2048)
  assert.equal(value.maxPasswordLength, 64)
  assert.equal(value.screenshotTimeoutMs, 5000)
  assert.equal(value.maxScreenshotBytes, 1048576)
})

test('config rejects unknown fields, relative paths, bad numbers and bad booleans', () => {
  const relative = validateConfig({ ucuPath: 'ucu' })
  assert.equal(relative.issues.length, 1)
  assert.deepEqual(relative.issues[0].path, ['ucuPath'])

  const unknown = validateConfig({ title: 'ignored?' })
  assert.match(unknown.issues[0].message, /未知配置项/)

  const badBool = validateConfig({ onlyDshRequests: 'yes' })
  assert.deepEqual(badBool.issues[0].path, ['onlyDshRequests'])

  const badRange = validateConfig({ reconnectInitialMs: 5, reconnectMaxMs: 10 })
  assert.ok(badRange.issues.some((issue) => issue.path[0] === 'reconnectInitialMs'))

  const reversed = validateConfig({ reconnectInitialMs: 500, reconnectMaxMs: 100 })
  assert.ok(reversed.issues.some((issue) => issue.path[0] === 'reconnectMaxMs'))

  const badPasswordLength = validateConfig({ maxPasswordLength: 0 })
  assert.ok(badPasswordLength.issues.some((issue) => issue.path[0] === 'maxPasswordLength'))
  const badScreenshot = validateConfig({ screenshotTimeoutMs: 1, maxScreenshotBytes: 10 })
  assert.ok(badScreenshot.issues.some((issue) => issue.path[0] === 'screenshotTimeoutMs'))
  assert.ok(badScreenshot.issues.some((issue) => issue.path[0] === 'maxScreenshotBytes'))

  const notObject = validateConfig([])
  assert.equal(notObject.issues.length, 1)
  assert.throws(() => normalizeConfig({ onlyDshRequests: 1 }), /invalid config/)
})

test('UCU path resolution uses explicit path first, then documented discovery order', () => {
  assert.equal(resolveUcuPath({ ucuPath: '/custom/ucu' }, {}, { exists: () => false }), '/custom/ucu')
  const looked = []
  const order = resolveUcuPath({ ucuPath: '' }, { HOME: '/home/tester' }, {
    exists: (path) => {
      looked.push(path)
      return path === '/home/tester/.local/bin/ucu' || path === '/Applications/UCU.app/Contents/MacOS/ucu'
    },
  })
  assert.equal(order, '/home/tester/.local/bin/ucu')
  assert.deepEqual(looked, ['/home/tester/.local/bin/ucu'])

  const fallback = resolveUcuPath({ ucuPath: '' }, { HOME: '/home/tester' }, {
    exists: (path) => path === '/Applications/UCU.app/Contents/MacOS/ucu',
  })
  assert.equal(fallback, '/Applications/UCU.app/Contents/MacOS/ucu')

  assert.equal(resolveUcuPath({ ucuPath: '' }, { HOME: '/home/tester' }, { exists: () => false }), null)
})
