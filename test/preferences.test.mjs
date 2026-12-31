import test from 'node:test'
import assert from 'node:assert/strict'
import { UcuPreferences } from '../lib/preferences.js'

function makeStore(value = false) {
  return {
    onlyDshRequests: value,
    runtimeChanges: [],
    setOnlyDshRequests(next) {
      this.runtimeChanges.push(next)
      this.onlyDshRequests = next === true
    },
  }
}

test('preferences read current filter and persist through the DSH config editor when available', async () => {
  const store = makeStore(false)
  const calls = []
  const configEditor = {
    entries: () => [
      { options: { id: 'other', name: 'x' } },
      { options: { id: 'ucu-requests', name: 'dsh-ucu-requests', config: { reconnectMaxMs: 5000 } } },
    ],
    async editRow(entry, change) {
      calls.push({ entry, next: change({ reconnectMaxMs: 5000 }, {}) })
    },
  }
  const prefs = new UcuPreferences({ store, configEditor })
  assert.deepEqual(prefs.getPreferences(), { onlyDshRequests: false })
  assert.deepEqual(await prefs.setOnlyDshRequests(true), {
    accepted: true, onlyDshRequests: true, persisted: true,
  })
  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0].next, { reconnectMaxMs: 5000, onlyDshRequests: true })
  // Persisted through configEditor, so the runtime setter was not used here.
  assert.equal(store.runtimeChanges.length, 0)
  // Changing to the same value is a no-op.
  store.onlyDshRequests = true
  assert.deepEqual(await prefs.setOnlyDshRequests(true), {
    accepted: true, onlyDshRequests: true, persisted: true,
  })
  assert.equal(calls.length, 1)
})

test('preferences fall back to runtime filtering when persistence is unavailable or fails', async () => {
  const store = makeStore(false)
  const prefs = new UcuPreferences({ store, configEditor: null })
  assert.deepEqual(await prefs.setOnlyDshRequests(true), {
    accepted: true, onlyDshRequests: true, persisted: false,
  })
  assert.deepEqual(store.runtimeChanges, [true])
  assert.equal(store.onlyDshRequests, true)

  const failingStore = makeStore(false)
  const failing = new UcuPreferences({
    store: failingStore,
    configEditor: {
      entries: () => [{ options: { id: 'ucu-requests', name: 'dsh-ucu-requests' } }],
      async editRow() { throw new Error('overridden') },
    },
  })
  assert.deepEqual(await failing.setOnlyDshRequests(true), {
    accepted: true, onlyDshRequests: true, persisted: false,
  })
  assert.deepEqual(failingStore.runtimeChanges, [true])
  assert.deepEqual(await failing.setOnlyDshRequests('yes'), { accepted: false, code: 'invalid' })
})

test('same value after runtime fallback is not reported as persisted', async () => {
  const store = makeStore(false)
  const prefs = new UcuPreferences({ store, configEditor: null })
  assert.deepEqual(await prefs.setOnlyDshRequests(true), {
    accepted: true, onlyDshRequests: true, persisted: false,
  })
  const again = await prefs.setOnlyDshRequests(true)
  assert.equal(again.accepted, true)
  assert.equal(again.persisted, false)
  assert.equal(again.onlyDshRequests, true)
})

test('preference writes are serialized and persist each requested value in order', async () => {
  const store = makeStore(false)
  const calls = []
  let release
  const gate = new Promise((resolve) => { release = resolve })
  const configEditor = {
    entries: () => [{ options: { id: 'ucu-requests', name: 'dsh-ucu-requests' } }],
    async editRow(_entry, change) {
      const next = change({}, {})
      calls.push(next.onlyDshRequests)
      await gate
    },
  }
  const prefs = new UcuPreferences({ store, configEditor })
  const first = prefs.setOnlyDshRequests(true)
  const second = prefs.setOnlyDshRequests(false)
  await Promise.resolve()
  assert.equal(calls.length, 1)
  release()
  const [one, two] = await Promise.all([first, second])
  assert.deepEqual(one, { accepted: true, onlyDshRequests: true, persisted: true })
  assert.deepEqual(two, { accepted: true, onlyDshRequests: false, persisted: true })
  assert.deepEqual(calls, [true, false])
  // A DSH reload may not have replaced the old store yet; the second queued
  // write must still happen instead of short-circuiting on that stale value.
  assert.equal(store.onlyDshRequests, false)
  assert.deepEqual(store.runtimeChanges, [])
})

test('same-value queueing checks the last persisted value, not the stale store', async () => {
  const store = makeStore(false)
  const calls = []
  const configEditor = {
    entries: () => [{ options: { id: 'ucu-requests', name: 'dsh-ucu-requests' } }],
    async editRow(_entry, change) {
      calls.push(change({}, {}).onlyDshRequests)
      // Do not touch store: the reload would happen after editRow resolves.
    },
  }
  const prefs = new UcuPreferences({ store, configEditor })
  // First persist true while the old store is still false.
  assert.deepEqual(await prefs.setOnlyDshRequests(true), {
    accepted: true, onlyDshRequests: true, persisted: true,
  })
  assert.equal(store.onlyDshRequests, false)
  // The same value is a true no-op.
  assert.deepEqual(await prefs.setOnlyDshRequests(true), {
    accepted: true, onlyDshRequests: true, persisted: true,
  })
  assert.deepEqual(calls, [true])
  // The opposite value must be written, not short-circuited as "same".
  assert.deepEqual(await prefs.setOnlyDshRequests(false), {
    accepted: true, onlyDshRequests: false, persisted: true,
  })
  assert.deepEqual(calls, [true, false])
})

test('runtime fallback against a disposed store fails instead of claiming acceptance', async () => {
  const store = makeStore(false)
  store.disposed = true
  const prefs = new UcuPreferences({ store, configEditor: null })
  assert.deepEqual(await prefs.setOnlyDshRequests(true), { accepted: false, code: 'unavailable' })
  assert.deepEqual(store.runtimeChanges, [])
})
