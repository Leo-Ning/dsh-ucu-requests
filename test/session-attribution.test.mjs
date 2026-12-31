import test from 'node:test'
import assert from 'node:assert/strict'
import { UcuMcpSessionTracker } from '../lib/session-attribution.js'

function session(id) {
  return { id }
}

function toolCall(callId, name, time = 1000) {
  return {
    type: 'tool/call',
    time,
    data: { callId, name, arguments: '{}' },
  }
}

function toolResult(callId, time = 1000) {
  return {
    type: 'tool/result',
    time,
    data: { message: { source: { callId } } },
  }
}

test('tracker attributes a UCU MCP call to its session and stays idle without one', () => {
  const tracker = new UcuMcpSessionTracker({ now: () => 1000 })
  const first = session('session-a')
  const second = session('session-b')
  try {
    assert.equal(tracker.resolveSession(), null)

    // Non-UCU tools must never attribute a UCU request.
    tracker.handleSessionEvent(first, toolCall('call-bash', 'bash'))
    tracker.handleSessionEvent(first, toolCall('call-other', 'mcp__other__open_app'))
    assert.equal(tracker.resolveSession(), null)

    tracker.handleSessionEvent(first, toolCall('call-1', 'mcp__ucu__open_app'))
    assert.equal(tracker.resolveSession(), 'session-a')

    // A second session waiting on UCU makes the owner ambiguous.
    tracker.handleSessionEvent(second, toolCall('call-2', 'mcp__ucu__get_app_state'))
    assert.equal(tracker.resolveSession(), null)

    // Finishing the second session's call restores the first-only result.
    tracker.handleSessionEvent(second, toolResult('call-2'))
    assert.equal(tracker.resolveSession(), 'session-a')

    // Multiple calls in the same session are still unambiguous.
    tracker.handleSessionEvent(first, toolCall('call-3', 'mcp__ucu__click'))
    assert.equal(tracker.resolveSession(), 'session-a')
    tracker.handleSessionEvent(first, toolResult('call-1'))
    assert.equal(tracker.resolveSession(), 'session-a')
    tracker.handleSessionEvent(first, toolResult('call-3'))
    assert.equal(tracker.resolveSession(), null)
  } finally {
    tracker.dispose()
  }
})

test('tracker removes calls on turn end, expiry and disposal and bounds retained calls', () => {
  let now = 1000
  const tracker = new UcuMcpSessionTracker({
    now: () => now,
    maxAgeMs: 100,
    maxCalls: 2,
  })
  try {
    tracker.handleSessionEvent(session('session-a'), toolCall('turn-call', 'mcp__ucu__open_app', now))
    assert.equal(tracker.resolveSession(), 'session-a')
    tracker.handleSessionEvent(session('session-a'), { type: 'turn/end', time: now, data: {} })
    assert.equal(tracker.resolveSession(), null)

    tracker.handleSessionEvent(session('session-a'), toolCall('fresh', 'mcp__ucu__open_app', now))
    assert.equal(tracker.resolveSession(), 'session-a')
    now += 101
    assert.equal(tracker.resolveSession(), null)

    // The oldest retained call is evicted once maxCalls is exceeded.
    now = 5000
    tracker.handleSessionEvent(session('session-a'), toolCall('old', 'mcp__ucu__open_app', now))
    tracker.handleSessionEvent(session('session-a'), toolCall('newer', 'mcp__ucu__open_app', now + 1))
    assert.equal(tracker.resolveSession(), 'session-a')
    tracker.handleSessionEvent(session('session-b'), toolCall('newest', 'mcp__ucu__open_app', now + 2))
    assert.equal(tracker.resolveSession(), null)
    tracker.handleSessionEvent(session('session-a'), toolResult('newer', now + 3))
    assert.equal(tracker.resolveSession(), 'session-b')
  } finally {
    tracker.dispose()
  }
  assert.equal(tracker.resolveSession(), null)
})

test('tracker accepts fallback result identities and ignores malformed events', () => {
  const tracker = new UcuMcpSessionTracker({ now: () => 1000 })
  try {
    tracker.handleSessionEvent(null, toolCall('c1', 'mcp__ucu__open_app'))
    tracker.handleSessionEvent({ id: 'session-a' }, null)
    tracker.handleSessionEvent({ id: 'session-a' }, { type: 'tool/call', data: null })
    tracker.handleSessionEvent({ id: 'session-a' }, { type: 'tool/call', data: { callId: '', name: 'mcp__ucu__x' } })
    tracker.handleSessionEvent({ id: 'session-a' }, toolCall('c1', 'mcp__ucu__open_app'))
    assert.equal(tracker.resolveSession(), 'session-a')

    // Some result writers expose toolCallId or callId instead of message.source.
    tracker.handleSessionEvent({ id: 'session-a' }, {
      type: 'tool/result',
      data: { message: { toolCallId: 'c1' } },
    })
    assert.equal(tracker.resolveSession(), null)

    tracker.handleSessionEvent({ id: 'session-a' }, toolCall(null, 'mcp__ucu__open_app'))
    assert.equal(tracker.resolveSession(), null)
  } finally {
    tracker.dispose()
  }
})
