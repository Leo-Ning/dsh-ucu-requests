import test from 'node:test'
import assert from 'node:assert/strict'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
async function waitFor(predicate, timeoutMs = 2000, label = 'condition') {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (predicate()) return
    await sleep(5)
  }
  throw new Error(`timeout waiting for ${label}`)
}

async function loadClientDefinition(tag) {
  let definition
  globalThis.window = {
    __ModuleLoader__: {
      load(def) {
        definition = def
      },
    },
  }
  await import(`../client.js?test=${tag}=${Date.now()}`)
  return definition
}

function makeReact() {
  return {
    createElement(type, props, ...children) {
      return { type, props: { ...(props ?? {}), children: children.length <= 1 ? children[0] : children } }
    },
    useState(initial) {
      return [typeof initial === 'function' ? initial() : initial, () => {}]
    },
    useEffect(fn) {
      fn()
    },
  }
}

function makeCtx({ service, onMount, uiWorkspace } = {}) {
  const registrations = []
  const cleanups = []
  let contribution = null
  let contributionDisposed = false
  let pendingPrecedence = null
  const ctx = {
    effect(fn) {
      const cleanup = fn()
      if (typeof cleanup === 'function') cleanups.push(cleanup)
      return cleanup
    },
    get(name) {
      if (name === 'locale') {
        return { getSnapshot: () => ({ active: 'zh' }), subscribe: () => () => {} }
      }
      if (name === 'slots') {
        return {
          inject(_owner, callback) { return callback() },
          register(meta, component) {
            registrations.push({ meta, component })
            return () => {}
          },
        }
      }
      if (name === 'remote') {
        return {
          async $mount(mounted) {
            contribution = mounted
            onMount?.(mounted)
            return async () => { contributionDisposed = true }
          },
        }
      }
      if (name === 'uiSession') {
        return {
          registerPendingInteraction(precedence) {
            pendingPrecedence = typeof precedence === 'function' ? precedence() : precedence
            return () => () => {}
          },
        }
      }
      if (name === 'uiWorkspace') return uiWorkspace
      if (name === 'remote:ucuRequests') return service
      return undefined
    },
  }
  return {
    ctx,
    registrations,
    cleanups,
    get contribution() { return contribution },
    get contributionDisposed() { return contributionDisposed },
    get pendingPrecedence() { return pendingPrecedence },
  }
}

test('client mounts watch/retry/submit contribution, registers both surfaces and consumes frames', async () => {
  const definition = await loadClientDefinition('basic')
  assert.equal(definition.id, 'dsh-ucu-requests')
  let watchCalls = 0
  let framesEmitted = 0
  let watchedSignal = null
  const service = {
    async *watch(signal) {
      watchCalls += 1
      watchedSignal = signal
      framesEmitted += 1
      yield {
        type: 'snapshot',
        hostInstanceId: 'host-client',
        serverTime: '2026-12-29T00:00:00.000Z',
        connection: 'connected',
        requests: [{ requestId: 'r1', revision: 1, phase: 'ready', actions: [] }],
      }
      framesEmitted += 1
      yield {
        type: 'upsert',
        hostInstanceId: 'host-client',
        serverTime: '2026-12-29T00:00:01.000Z',
        request: { requestId: 'r2', revision: 1, phase: 'ready', actions: [] },
      }
      framesEmitted += 1
      yield {
        type: 'remove',
        hostInstanceId: 'host-client',
        serverTime: '2026-12-29T00:00:02.000Z',
        requestId: 'r1',
        revision: 2,
      }
      framesEmitted += 1
      yield {
        type: 'status',
        hostInstanceId: 'host-client',
        serverTime: '2026-12-29T00:00:03.000Z',
        connection: 'connected',
      }
      await new Promise((resolve) => {
        if (signal.aborted) return resolve()
        signal.addEventListener('abort', resolve, { once: true })
      })
    },
  }
  const harness = makeCtx({ service })
  const mod = definition.factory((id) => {
    if (id === 'react') return makeReact()
    throw new Error(`unexpected require ${id}`)
  })
  assert.deepEqual(mod.inject, ['remote', 'slots', 'uiSession', 'uiWorkspace'])
  await mod.apply(harness.ctx)
  assert.equal(harness.pendingPrecedence, -10)
  assert.ok(harness.contribution)
  assert.equal(harness.contribution.package, 'dsh-ucu-requests')
  assert.deepEqual(harness.contribution.descriptors.map((item) => item.method).sort(), [
    'getPreferences',
    'requestScreenshot',
    'retryConnection',
    'setOnlyDshRequests',
    'submitAnswer',
    'watch',
  ])
  const watchDesc = harness.contribution.descriptors.find((item) => item.method === 'watch')
  assert.equal(watchDesc.mode, 'stream')
  assert.equal(watchDesc.invocation.kind, 'direct')
  assert.equal(watchDesc.result.mode, 'strict')
  const submitDesc = harness.contribution.descriptors.find((item) => item.method === 'submitAnswer')
  assert.deepEqual(submitDesc.parameters.map((item) => item.wire), ['requestId', 'revision', 'action', 'password'])
  assert.equal(submitDesc.parameters.find((item) => item.wire === 'password').acceptsUndefined, true)
  const screenshotDesc = harness.contribution.descriptors.find((item) => item.method === 'requestScreenshot')
  assert.deepEqual(screenshotDesc.parameters.map((item) => item.wire), ['requestId', 'revision'])
  assert.equal(screenshotDesc.parameters.find((item) => item.wire === 'revision').acceptsUndefined, true)
  assert.ok(harness.registrations.some((entry) => entry.meta.name === 'conversation.input.dock'))
  assert.ok(harness.registrations.some((entry) => entry.meta.name === 'shell.overlay'))
  const composerRegistration = harness.registrations.find((entry) => entry.meta.name === 'conversation.composer')
  assert.ok(composerRegistration)
  assert.equal(composerRegistration.meta.priority, 9)
  assert.equal(composerRegistration.meta.select({ pendingInteraction: { kind: 'ucu-request' } })?.kind, 'ucu-request')
  assert.equal(composerRegistration.meta.select({ pendingInteraction: { kind: 'question' } }), null)
  assert.ok(harness.registrations.some((entry) => entry.meta.name === 'plugins.row.config'
    && entry.meta.key === 'dsh-ucu-requests#ucu-requests'))
  await waitFor(() => framesEmitted >= 4 && watchCalls === 1, 2000, 'client consumed frames')
  assert.equal(watchedSignal.aborted, false)
  for (const cleanup of harness.cleanups) cleanup()
  assert.equal(watchedSignal.aborted, true)
  await waitFor(() => harness.contributionDisposed === true, 1000, 'contribution disposed')
  delete globalThis.window
})

test('client scopes requests to their owning conversation and keeps machine requests global', async () => {
  const definition = await loadClientDefinition('scope')
  const mod = definition.factory((id) => {
    if (id === 'react') return makeReact()
    throw new Error(`unexpected require ${id}`)
  })
  const { ownerSessionOf, sortRequests } = mod.__test
  const request = (requestId, expiresAt, extra) => ({
    requestId,
    revision: 1,
    phase: 'ready',
    actions: [],
    expiresAt,
    ...extra,
  })
  const views = new Map([
    ['own-1', request('own-1', '2099-01-01T00:10:00Z', { ownerSessionId: 'session-a' })],
    ['own-2', request('own-2', '2099-01-01T00:05:00Z', { ownerSessionId: 'session-a' })],
    ['legacy-a', request('legacy-a', '2099-01-01T00:07:00Z', { routing: { scope: 'dsh_session', sessionId: 'session-a' } })],
    ['other-b', request('other-b', '2099-01-01T00:01:00Z', { ownerSessionId: 'session-b' })],
    ['machine-1', request('machine-1', '2099-01-01T00:06:00Z', { ownerSessionId: null, routing: { scope: 'system' } })],
    ['machine-2', request('machine-2', '2099-01-01T00:04:00Z', { ownerSessionId: null, routing: { scope: 'dsh_unscoped' } })],
    ['terminal-own', request('terminal-own', '2099-01-01T00:00:00Z', { ownerSessionId: 'session-a', phase: 'terminal' })],
  ])
  assert.equal(ownerSessionOf([...views.values()].find((v) => v.requestId === 'legacy-a')), 'session-a')
  assert.equal(ownerSessionOf(views.get('machine-1')), null)
  assert.equal(ownerSessionOf({
    ownerSessionId: 'session-owner',
    routing: { scope: 'dsh_session', sessionId: 'session-routing' },
  }), 'session-owner')

  assert.deepEqual(sortRequests(views, 'session-a').map((v) => v.requestId),
    ['own-2', 'legacy-a', 'own-1', 'machine-2', 'machine-1'])
  assert.deepEqual(sortRequests(views, 'session-b').map((v) => v.requestId),
    ['other-b', 'machine-2', 'machine-1'])
  assert.deepEqual(sortRequests(views, undefined).map((v) => v.requestId),
    ['machine-2', 'machine-1'])
  delete globalThis.window
})

test('client opens the notified session for UCU-marked notifications across cold start and warm clicks', async () => {
  const definition = await loadClientDefinition('notify-open')
  const listeners = new Map()
  globalThis.window.addEventListener = (name, fn) => {
    if (!listeners.has(name)) listeners.set(name, new Set())
    listeners.get(name).add(fn)
  }
  globalThis.window.removeEventListener = (name, fn) => {
    listeners.get(name)?.delete(fn)
  }
  globalThis.window.location = {
    origin: 'https://test.local',
    href: 'https://test.local/?session=session-cold#ucu-request',
  }
  const opened = []
  const service = {
    async *watch(signal) {
      yield {
        type: 'snapshot',
        hostInstanceId: 'host-notify',
        serverTime: '2026-12-29T00:00:00.000Z',
        connection: 'connected',
        requests: [],
      }
      await new Promise((resolve) => {
        if (signal.aborted) return resolve()
        signal.addEventListener('abort', resolve, { once: true })
      })
    },
  }
  const harness = makeCtx({
    service,
    uiWorkspace: { openSession: (sessionId) => opened.push(sessionId) },
  })
  const mod = definition.factory((id) => {
    if (id === 'react') return makeReact()
    throw new Error(`unexpected require ${id}`)
  })
  try {
    await mod.apply(harness.ctx)
    await waitFor(() => opened.includes('session-cold'), 1000, 'cold-start notification session')
    const dispatch = (detail) => {
      for (const listener of listeners.get('dsh-pwa:notification-click') ?? []) listener({ detail })
    }
    dispatch({ url: '/?session=session-warm#ucu-request' })
    await waitFor(() => opened.includes('session-warm'), 1000, 'warm notification session')
    dispatch({ url: '/?session=session-unmarked' })
    dispatch({ url: '/#ucu-request' })
    dispatch({ url: 'https://other.example/?session=session-cross#ucu-request' })
    await sleep(20)
    assert.deepEqual(opened, ['session-cold', 'session-warm'])
  } finally {
    for (const cleanup of harness.cleanups) cleanup()
    assert.equal(listeners.get('dsh-pwa:notification-click')?.size ?? 0, 0)
    delete globalThis.window
  }
})

test('client reopens the watch after the stream ends', async () => {
  const definition = await loadClientDefinition('reconnect')
  let watchCalls = 0
  let lastSignal = null
  const service = {
    async *watch(signal) {
      watchCalls += 1
      lastSignal = signal
      if (watchCalls === 1) {
        yield {
          type: 'snapshot',
          hostInstanceId: 'host-old',
          serverTime: '2026-12-29T00:00:00.000Z',
          connection: 'connected',
          requests: [],
        }
        return
      }
      yield {
        type: 'snapshot',
        hostInstanceId: 'host-new',
        serverTime: '2026-12-29T00:00:01.000Z',
        connection: 'connected',
        requests: [],
      }
      await new Promise((resolve) => {
        if (signal.aborted) return resolve()
        signal.addEventListener('abort', resolve, { once: true })
      })
    },
  }
  const harness = makeCtx({ service })
  const mod = definition.factory((id) => {
    if (id === 'react') return makeReact()
    throw new Error(`unexpected require ${id}`)
  })
  await mod.apply(harness.ctx)
  await waitFor(() => watchCalls >= 2, 3000, 'client reopen watch')
  assert.equal(lastSignal.aborted, false)
  for (const cleanup of harness.cleanups) cleanup()
  assert.equal(lastSignal.aborted, true)
  await waitFor(() => harness.contributionDisposed === true, 1000, 'contribution disposed')
  delete globalThis.window
})
