import { randomUUID } from 'node:crypto'

/** Fixed, content-free wake-up prompt. Never contains UCU text or passwords. */
export const WAKE_MESSAGE_TEXT = '你之前等待的 UCU 请求已由用户处理；原调用已返回，如需继续，请重新调用刚才的 UCU 工具查看结果并继续。'

const WAKE_REASONS = new Set(['answered', 'answered_on_mac'])

function scheduleMicrotask(task) {
  queueMicrotask(task)
}

function nonEmptyString(value) {
  return typeof value === 'string' && value.length > 0
}

/**
 * Read the target Agent's session events without activating a cold session.
 * Returns null when the session object cannot be inspected.
 */
function readSessionEvents(agent) {
  const session = agent?.session
  if (!session || typeof session !== 'object') return null
  try {
    if (typeof session.snapshotEvents === 'function') {
      const events = session.snapshotEvents()
      if (Array.isArray(events)) return events
    }
    if (typeof session.ownEvents === 'function') {
      const events = session.ownEvents()
      if (Array.isArray(events)) return events
    }
    if (Array.isArray(session.events)) return session.events
  } catch {
    return null
  }
  return null
}

/**
 * True when the latest turn was interrupted/cancelled. Fail-closed: if the
 * session cannot be inspected we do not wake it.
 */
export function sessionWasInterrupted(agent) {
  const events = readSessionEvents(agent)
  if (events === null) return true
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]
    if (!event || typeof event !== 'object') continue
    if (event.type === 'turn/end') {
      const reason = event.data?.reason ?? event.reason
      const kind = typeof reason?.kind === 'string' ? reason.kind : null
      if (kind === 'interrupted' || kind === 'aborted') return true
      return false
    }
    if (event.type === 'turn/start') {
      // A turn is still open; the session is alive and not user-cancelled.
      return false
    }
  }
  return false
}

/**
 * Sends at most one fixed wake-up message per requestId after an authoritative
 * `request.closed` with `callWaiting=false`. Never retries and never switches
 * target sessions.
 */
export class UcuWakeCoordinator {
  constructor({
    getAgent,
    logger = null,
    messageText = WAKE_MESSAGE_TEXT,
    queueMicrotask = scheduleMicrotask,
    maxRemembered = 4096,
  }) {
    this.getAgent = getAgent
    this.logger = logger
    this.messageText = messageText
    this.queueMicrotask = queueMicrotask
    this.maxRemembered = Number.isSafeInteger(maxRemembered) && maxRemembered > 0 ? maxRemembered : 4096
    this.woken = new Set()
  }

  /**
   * Called after the terminal state has been applied and broadcast.
   * Returns whether a wake-up was scheduled.
   */
  handleClosed({ requestId, sessionId, reason, action, callWaiting } = {}) {
    if (callWaiting !== false) return { scheduled: false, outcome: 'call_waiting' }
    if (!WAKE_REASONS.has(reason)) return { scheduled: false, outcome: 'reason' }
    if (!nonEmptyString(action)) return { scheduled: false, outcome: 'no_action' }
    if (!nonEmptyString(sessionId)) return { scheduled: false, outcome: 'no_session' }
    if (!nonEmptyString(requestId)) return { scheduled: false, outcome: 'invalid_request' }
    if (this.woken.has(requestId)) return { scheduled: false, outcome: 'duplicate' }
    this.woken.add(requestId)
    // Bound host memory: terminal records expire far before this window, so a
    // forgotten id can no longer be re-woken by a duplicate closed event.
    while (this.woken.size > this.maxRemembered) {
      const oldest = this.woken.values().next().value
      if (oldest === undefined) break
      this.woken.delete(oldest)
    }
    this.queueMicrotask(() => this.deliver(requestId, sessionId))
    return { scheduled: true, outcome: 'scheduled' }
  }

  deliver(requestId, sessionId) {
    try {
      if (typeof this.getAgent !== 'function') {
        this.logger?.info({ event: 'wake', requestId, sessionId, result: 'no_agents' })
        return
      }
      const agent = this.getAgent(sessionId)
      if (agent === undefined || agent === null) {
        this.logger?.info({ event: 'wake', requestId, sessionId, result: 'no_session' })
        return
      }
      if (sessionWasInterrupted(agent)) {
        this.logger?.info({ event: 'wake', requestId, sessionId, result: 'interrupted' })
        return
      }
      if (typeof agent.followup !== 'function') {
        this.logger?.warn({ event: 'wake', requestId, sessionId, result: 'failed', code: 'no_followup' })
        return
      }
      try {
        agent.followup({
          id: randomUUID(),
          role: 'user',
          content: [{ type: 'text', text: this.messageText }],
          source: { kind: 'dsh-ucu-requests' },
        })
        this.logger?.info({ event: 'wake', requestId, sessionId, result: 'sent' })
      } catch {
        // Failure is recorded only: never retry, never pick another session.
        this.logger?.warn({ event: 'wake', requestId, sessionId, result: 'failed', code: 'followup_failed' })
      }
    } catch {
      this.logger?.warn({ event: 'wake', requestId, sessionId, result: 'failed', code: 'internal' })
    }
  }

  dispose() {
    this.woken.clear()
  }
}
