import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { UCU_REQUEST_ARGS } from '../lib/config.js'
import { UcuProcessSupervisor } from '../lib/supervisor.js'

const FAKE_UCU = fileURLToPath(new URL('./fixtures/fake-ucu.mjs', import.meta.url))

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
async function waitFor(predicate, timeoutMs = 3000, label = 'condition') {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const value = predicate()
    if (value) return value
    await sleep(10)
  }
  throw new Error(`timeout waiting for ${label}`)
}

function makeSupervisor({ scenario, overrides = {}, resolvePath } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'ucu-supervisor-'))
  const scenarioPath = join(dir, 'scenario.json')
  const commandLog = join(dir, 'commands.log')
  writeFileSync(scenarioPath, JSON.stringify(scenario ?? { events: [{ afterMs: 0, event: { type: 'snapshot', requests: [] } }] }))
  const statuses = []
  const lines = []
  const protocolErrors = []
  const spawned = []
  const supervisor = new UcuProcessSupervisor({
    resolvePath: resolvePath ?? (() => FAKE_UCU),
    args: UCU_REQUEST_ARGS,
    reconnectInitialMs: 25,
    reconnectMaxMs: 100,
    jitterRatio: 0,
    random: () => 0.5,
    env: { ...process.env, FAKE_UCU_SCENARIO: scenarioPath, FAKE_UCU_COMMAND_LOG: commandLog },
    logger: null,
    ...overrides,
  })
  supervisor.on('status', (status) => statuses.push(status))
  supervisor.on('line', (entry) => lines.push(entry))
  supervisor.on('protocolError', (error) => protocolErrors.push(error))
  supervisor.on('spawned', (entry) => spawned.push(entry))
  return {
    supervisor, statuses, lines, protocolErrors, spawned, dir, commandLog,
    cleanup() {
      try { rmSync(dir, { recursive: true, force: true }) } catch {}
    },
  }
}

test('spawns fake UCU, delivers lines, marks connected, writes commands and stops cleanly', async () => {
  const h = makeSupervisor()
  try {
    h.supervisor.on('line', ({ generation, line }) => {
      const event = JSON.parse(line)
      if (event.type === 'snapshot') h.supervisor.markConnected(generation)
    })
    h.supervisor.start()
    await waitFor(() => h.lines.length >= 1, 3000, 'snapshot line')
    assert.equal(JSON.parse(h.lines[0].line).type, 'snapshot')
    await waitFor(() => h.supervisor.getStatus().connection === 'connected', 3000, 'connected')
    assert.equal(h.supervisor.getStatus().childAlive, true)
    assert.equal(h.supervisor.getStatus().generation, 1)

    assert.deepEqual(h.supervisor.sendCommand({ probe: 1 }), { id: 1, writable: true })
    assert.deepEqual(h.supervisor.sendCommand({ probe: 2 }), { id: 2, writable: true })
    assert.deepEqual(h.supervisor.sendCommand({ id: 99, probe: 3 }), { id: 3, writable: true })
    await waitFor(() => {
      try { return readFileSync(h.commandLog, 'utf8').trim().split('\n').length >= 3 } catch { return false }
    }, 3000, 'command log')
    const commands = readFileSync(h.commandLog, 'utf8').trim().split('\n').map((line) => JSON.parse(line))
    assert.deepEqual(commands, [{ id: 1, probe: 1 }, { id: 2, probe: 2 }, { id: 3, probe: 3 }])

    await h.supervisor.stop()
    assert.equal(h.supervisor.getStatus().childAlive, false)
    await sleep(100)
    assert.equal(h.spawned.length, 1)
    assert.equal(h.statuses.some((status) => status.connection === 'reconnecting'), false)
  } finally {
    await h.supervisor.stop().catch(() => {})
    h.cleanup()
  }
})

test('exits trigger bounded backoff reconnect and stop cancels pending reconnect', async () => {
  const h = makeSupervisor({
    scenario: {
      events: [{ afterMs: 0, event: { type: 'snapshot', requests: [] } }],
      exitAfterMs: 50,
    },
  })
  try {
    h.supervisor.on('line', ({ generation, line }) => {
      if (JSON.parse(line).type === 'snapshot') h.supervisor.markConnected(generation)
    })
    h.supervisor.start()
    await waitFor(() => h.spawned.length >= 3, 4000, 'three spawn attempts')
    await waitFor(
      () => h.statuses.filter((status) => status.connection === 'reconnecting').length >= 2,
      4000,
      'reconnecting statuses',
    )
    assert.ok(h.supervisor.getDiagnostic().reconnectCount >= 2)
    assert.ok(h.spawned.length <= 10)
    await h.supervisor.stop()
    const spawnedAtStop = h.spawned.length
    await sleep(150)
    assert.equal(h.spawned.length, spawnedAtStop)
  } finally {
    await h.supervisor.stop().catch(() => {})
    h.cleanup()
  }
})

test('missing binary backs off, stays retryable and resumes after the binary appears', async () => {
  let path = `/tmp/definitely-missing-ucu-${process.pid}-${Date.now()}`
  const h = makeSupervisor({ resolvePath: () => path })
  try {
    h.supervisor.start()
    await waitFor(
      () => h.supervisor.getStatus().connection === 'reconnecting'
        && h.supervisor.getStatus().lastErrorCode === 'ucu_not_found',
      3000,
      'reconnecting after missing binary',
    )
    assert.equal(h.supervisor.getStatus().lastErrorCode, 'ucu_not_found')
    assert.equal(h.spawned.length, 0)
    await waitFor(() => h.supervisor.getDiagnostic().reconnectCount >= 2, 3000, 'bounded retries')
    assert.ok(h.supervisor.getDiagnostic().reconnectCount <= 8)
    path = FAKE_UCU
    await waitFor(() => h.lines.length >= 1, 3000, 'snapshot after binary appears')
    h.supervisor.markConnected(h.supervisor.generation)
    await waitFor(() => h.supervisor.getStatus().connection === 'connected', 3000, 'connected after retry')
    assert.equal(h.supervisor.retryNow(), false)
  } finally {
    await h.supervisor.stop().catch(() => {})
    h.cleanup()
  }
})

test('oversized stdout line is rejected, child is restarted and no unbounded buffer is kept', async () => {
  const h = makeSupervisor({
    scenario: { events: [{ afterMs: 0, raw: 'x'.repeat(200) }] },
    overrides: { maxLineBytes: 64, reconnectInitialMs: 5000, reconnectMaxMs: 5000 },
  })
  try {
    h.supervisor.start()
    await waitFor(() => h.protocolErrors.some((error) => error.code === 'line_too_long'), 3000, 'line_too_long')
    await waitFor(() => h.supervisor.getStatus().connection === 'reconnecting', 3000, 'reconnecting')
    assert.equal(h.supervisor.getDiagnostic().lineTooLongCount, 1)
    assert.equal(h.lines.length, 0)
    assert.equal(h.supervisor.lineBuffer.length, 0)
    assert.equal(h.supervisor.getStatus().lastErrorCode, 'line_too_long')
  } finally {
    await h.supervisor.stop().catch(() => {})
    h.cleanup()
  }
})

test('stderr is continuously drained without blocking a following snapshot', async () => {
  const h = makeSupervisor({
    scenario: {
      stderrBytes: 300000,
      events: [{ afterMs: 0, event: { type: 'snapshot', requests: [] } }],
    },
  })
  try {
    h.supervisor.start()
    await waitFor(() => h.lines.length >= 1, 3000, 'snapshot after stderr burst')
    assert.equal(JSON.parse(h.lines[0].line).type, 'snapshot')
    assert.ok(h.supervisor.getDiagnostic().stderrBytes >= 300000)
  } finally {
    await h.supervisor.stop().catch(() => {})
    h.cleanup()
  }
})

test('stop escalates when child ignores stdin close', async () => {
  const h = makeSupervisor({
    scenario: {
      holdOnStdinEnd: true,
      events: [{ afterMs: 0, event: { type: 'snapshot', requests: [] } }],
    },
    overrides: { stopGraceMs: 30, stopTermMs: 30 },
  })
  try {
    h.supervisor.start()
    await waitFor(() => h.lines.length >= 1, 3000, 'snapshot')
    const started = Date.now()
    await h.supervisor.stop()
    assert.ok(Date.now() - started < 1500)
    assert.equal(h.supervisor.getStatus().childAlive, false)
  } finally {
    await h.supervisor.stop().catch(() => {})
    h.cleanup()
  }
})

test('stdout framing handles partial UTF-8 chunks, multiple lines and CRLF', () => {
  const supervisor = new UcuProcessSupervisor({
    resolvePath: () => null,
    args: UCU_REQUEST_ARGS,
  })
  supervisor.childAlive = true
  supervisor.generation = 1
  const lines = []
  supervisor.on('line', (entry) => lines.push(entry.line))
  const payload = Buffer.from('{"type":"snapshot","requests":[]}\r\n中文\n{"type":"reply","id":1,"ok":true}\n', 'utf8')
  // Split in the middle of the first JSON line and inside the multibyte Chinese text.
  const firstCut = 12
  const secondCut = payload.indexOf(Buffer.from('中文', 'utf8')) + 1
  supervisor.onStdoutData(1, payload.subarray(0, firstCut))
  supervisor.onStdoutData(1, payload.subarray(firstCut, secondCut))
  supervisor.onStdoutData(1, payload.subarray(secondCut))
  assert.deepEqual(lines, [
    '{"type":"snapshot","requests":[]}',
    '中文',
    '{"type":"reply","id":1,"ok":true}',
  ])
  assert.equal(supervisor.lineBuffer.length, 0)
})

test('stdout EOF triggers reconnect even when the child process is still alive', async () => {
  const h = makeSupervisor({
    scenario: {
      events: [{ afterMs: 0, event: { type: 'snapshot', requests: [] } }],
      closeStdoutAfterMs: 40,
    },
    overrides: { reconnectInitialMs: 5000, reconnectMaxMs: 5000 },
  })
  try {
    h.supervisor.on('line', ({ generation, line }) => {
      if (JSON.parse(line).type === 'snapshot') h.supervisor.markConnected(generation)
    })
    h.supervisor.start()
    await waitFor(() => h.supervisor.getStatus().connection === 'connected', 3000, 'connected')
    await waitFor(
      () => h.supervisor.getStatus().connection === 'reconnecting'
        && h.supervisor.getStatus().lastErrorCode === 'stdout_eof',
      3000,
      'stdout EOF reconnect',
    )
    await waitFor(() => h.supervisor.getStatus().childAlive === false, 3000, 'child exited after EOF')
  } finally {
    await h.supervisor.stop().catch(() => {})
    h.cleanup()
  }
})

test('kill escalates to SIGKILL when the child ignores SIGTERM', async () => {
  const h = makeSupervisor({
    scenario: {
      events: [{ afterMs: 0, event: { type: 'snapshot', requests: [] } }],
      ignoreSigterm: true,
      holdOnStdinEnd: true,
    },
    overrides: { stopTermMs: 30, stopGraceMs: 30, reconnectInitialMs: 5000, reconnectMaxMs: 5000 },
  })
  try {
    h.supervisor.start()
    await waitFor(() => h.lines.length >= 1, 3000, 'snapshot')
    const generation = h.supervisor.generation
    h.supervisor.failChild(generation, 'test_failure')
    await waitFor(() => h.supervisor.getStatus().childAlive === false, 3000, 'SIGKILL escalation')
    await waitFor(
      () => h.supervisor.getStatus().connection === 'reconnecting'
        && h.supervisor.getStatus().lastErrorCode === 'test_failure',
      3000,
      'reconnecting after kill',
    )
  } finally {
    await h.supervisor.stop().catch(() => {})
    h.cleanup()
  }
})
