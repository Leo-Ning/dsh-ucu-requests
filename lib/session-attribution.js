const DEFAULT_TOOL_PREFIX = 'mcp__ucu__'
const DEFAULT_MAX_AGE_MS = 30 * 60 * 1000
const DEFAULT_MAX_CALLS = 256

function nonEmptyString(value) {
  return typeof value === 'string' && value.length > 0
}

function resultCallId(event) {
  const data = event?.data
  if (!data || typeof data !== 'object') return null
  const candidates = [
    data.message?.source?.callId,
    data.message?.toolCallId,
    data.callId,
  ]
  for (const candidate of candidates) {
    if (nonEmptyString(candidate)) return candidate
  }
  return null
}

/**
 * Attributes a DSH-originated UCU request to its session.
 *
 * The shared `ucu mcp` process does not know which DSH conversation invoked a
 * tool, so requests made through it carry only `DSH_UCU_ORIGIN` and no
 * `DSH_SESSION_ID`. While such a tool call is running, its session has a live
 * `tool/call` event without a matching `tool/result`; tracking those calls lets
 * the Host associate the resulting request with the one waiting session.
 * When more than one session has an active UCU MCP call, the attribution is
 * intentionally withheld rather than guessing a wrong conversation.
 */
export class UcuMcpSessionTracker {
  constructor({
    now = Date.now,
    maxAgeMs = DEFAULT_MAX_AGE_MS,
    maxCalls = DEFAULT_MAX_CALLS,
    toolPrefix = DEFAULT_TOOL_PREFIX,
  } = {}) {
    this.now = now
    this.maxAgeMs = Number.isFinite(maxAgeMs) && maxAgeMs > 0 ? maxAgeMs : DEFAULT_MAX_AGE_MS
    this.maxCalls = Number.isSafeInteger(maxCalls) && maxCalls > 0 ? maxCalls : DEFAULT_MAX_CALLS
    this.toolPrefix = typeof toolPrefix === 'string' && toolPrefix.length > 0 ? toolPrefix : DEFAULT_TOOL_PREFIX
    this.calls = new Map()
    this.sessionCalls = new Map()
  }

  removeCall(callId) {
    const entry = this.calls.get(callId)
    if (entry === undefined) return
    this.calls.delete(callId)
    const forSession = this.sessionCalls.get(entry.sessionId)
    if (forSession === undefined) return
    forSession.delete(callId)
    if (forSession.size === 0) this.sessionCalls.delete(entry.sessionId)
  }

  prune() {
    const cutoff = this.now() - this.maxAgeMs
    for (const [callId, entry] of this.calls) {
      if (entry.startedAt < cutoff) this.removeCall(callId)
    }
  }

  clearSession(sessionId) {
    const forSession = this.sessionCalls.get(sessionId)
    if (forSession === undefined) return
    for (const callId of [...forSession]) this.removeCall(callId)
  }

  handleSessionEvent(session, event) {
    try {
      this.prune()
      const sessionId = session?.id
      if (!nonEmptyString(sessionId) || !event || typeof event !== 'object') return
      const data = event.data
      if (event.type === 'tool/call') {
        const name = data?.name
        const callId = data?.callId
        if (typeof name !== 'string' || !name.startsWith(this.toolPrefix) || !nonEmptyString(callId)) return
        this.removeCall(callId)
        const time = Number(event.time)
        const startedAt = Number.isFinite(time) ? time : this.now()
        this.calls.set(callId, { sessionId, startedAt })
        let forSession = this.sessionCalls.get(sessionId)
        if (forSession === undefined) {
          forSession = new Set()
          this.sessionCalls.set(sessionId, forSession)
        }
        forSession.add(callId)
        while (this.calls.size > this.maxCalls) {
          const oldest = this.calls.keys().next().value
          if (oldest === undefined) break
          this.removeCall(oldest)
        }
        return
      }
      if (event.type === 'tool/result') {
        const callId = resultCallId(event)
        if (callId !== null) this.removeCall(callId)
        return
      }
      if (event.type === 'turn/end') this.clearSession(sessionId)
    } catch {}
  }

  /**
   * Returns the one session currently running a UCU MCP call, or null when no
   * call is active or several sessions could own the request.
   */
  resolveSession() {
    try {
      this.prune()
      if (this.sessionCalls.size !== 1) return null
      const sessionId = this.sessionCalls.keys().next().value
      return this.sessionCalls.get(sessionId).size > 0 ? sessionId : null
    } catch {
      return null
    }
  }

  dispose() {
    this.calls.clear()
    this.sessionCalls.clear()
  }
}
