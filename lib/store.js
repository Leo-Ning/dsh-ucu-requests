import { EventEmitter } from 'node:events'

const KNOWN_REPLY_ERRORS = new Set(['expired', 'invalid', 'busy', 'dialog_gone', 'no_screenshot', 'unavailable'])

function nonEmptyString(value) {
  return typeof value === 'string' && value.length > 0
}

/** Derive routing only from source and the two requested environment values. */
export function routingFor(request) {
  if (request.source === 'system') return { scope: 'system' }
  const env = request.origin?.env ?? {}
  if (nonEmptyString(env.DSH_SESSION_ID)) {
    return { scope: 'dsh_session', sessionId: env.DSH_SESSION_ID }
  }
  if (nonEmptyString(env.DSH_UCU_ORIGIN)) return { scope: 'dsh_unscoped' }
  return { scope: 'unattributed' }
}

function cloneOrigin(origin) {
  const view = { chain: (origin?.chain ?? []).map((entry) => ({ pid: entry.pid, path: entry.path })) }
  if (origin && typeof origin.pid === 'number') view.pid = origin.pid
  return view
}

function cloneActions(actions) {
  return (actions ?? []).map((action) => ({
    id: action.id,
    label: action.label,
    ...(action.style === undefined ? {} : { style: action.style }),
    password: action.password === true,
  }))
}

function cloneTerminal(terminal) {
  if (terminal === null) return null
  const view = { reason: terminal.reason }
  if (terminal.action !== undefined) view.action = terminal.action
  if (terminal.saveError !== undefined) view.saveError = terminal.saveError
  if (terminal.notice !== undefined) view.notice = terminal.notice
  if (terminal.callWaiting !== undefined) view.callWaiting = terminal.callWaiting
  return view
}

function cloneLastError(error) {
  if (error === null || error === undefined) return null
  return { ...error }
}

function cloneLastReply(reply) {
  if (reply === null || reply === undefined) return null
  const view = {}
  if (reply.ok !== undefined) view.ok = reply.ok === true
  if (reply.action !== undefined) view.action = reply.action
  if (reply.saveError !== undefined) view.saveError = reply.saveError
  if (reply.notice !== undefined) view.notice = reply.notice
  return view
}

/**
 * In-memory state authority for visible UCU requests.
 * It never stores passwords and never exposes origin.env to Client views.
 */
export class UcuRequestStore extends EventEmitter {
  constructor({
    onlyDshRequests = false,
    terminalRetentionMs = 5 * 60 * 1000,
    terminalMaxEntries = 50,
    now = () => Date.now(),
    setTimer = setTimeout,
    clearTimer = clearTimeout,
    resolveOwnerSession = null,
  } = {}) {
    super()
    this.onlyDshRequests = onlyDshRequests === true
    this.terminalRetentionMs = terminalRetentionMs
    this.terminalMaxEntries = terminalMaxEntries
    this.now = now
    this.setTimer = setTimer
    this.clearTimer = clearTimer
    this.resolveOwnerSession = typeof resolveOwnerSession === 'function' ? resolveOwnerSession : null
    this.records = new Map()
    this.hiddenIds = new Set()
    this.timer = null
    this.disposed = false
  }

  isoNow() {
    return new Date(this.now()).toISOString()
  }

  isVisible(routing) {
    switch (routing.scope) {
      case 'system':
      case 'dsh_session':
      case 'dsh_unscoped':
        return true
      case 'unattributed':
        return !this.onlyDshRequests
      default:
        return false
    }
  }

  /**
   * The conversation owning this request. Explicit DSH_SESSION_ID always wins.
   * A request from the shared UCU MCP process only carries DSH_UCU_ORIGIN; the
   * tracker can attribute it when exactly one session is running a UCU MCP call.
   * Once attributed, the owner is kept across updates. Without a unique owner
   * the request is a machine/global request (owner null).
   */
  ownerSessionFor(routing, existingOwner = null) {
    if (routing.scope === 'dsh_session') {
      return nonEmptyString(routing.sessionId) ? routing.sessionId : null
    }
    if (routing.scope !== 'dsh_unscoped') return null
    if (nonEmptyString(existingOwner)) return existingOwner
    if (this.resolveOwnerSession === null) return null
    try {
      const resolved = this.resolveOwnerSession()
      return nonEmptyString(resolved) ? resolved : null
    } catch {
      return null
    }
  }

  toView(record) {
    const request = record.request
    const passwordRejected = record.attempt !== null
      ? record.attemptRejected === true
      : request.passwordRejected === true
    const view = {
      requestId: request.id,
      revision: record.revision,
      source: request.source,
      kind: request.kind,
      title: request.title,
      actions: cloneActions(request.actions),
      passwordRejected,
      hasScreenshot: request.hasScreenshot === true,
      origin: cloneOrigin(request.origin),
      routing: {
        scope: record.routing.scope,
        ...(record.routing.scope === 'dsh_session' ? { sessionId: record.routing.sessionId } : {}),
      },
      ownerSessionId: record.ownerSessionId ?? null,
      phase: record.phase,
    }
    if (request.body !== undefined) view.body = request.body
    if (request.createdAt !== undefined) view.createdAt = request.createdAt
    if (request.expiresAt !== undefined) view.expiresAt = request.expiresAt
    if (record.retryAfter !== null) view.retryAfter = new Date(record.retryAfter).toISOString()
    if (record.lastError !== null) view.lastError = cloneLastError(record.lastError)
    if (record.lastReply !== null) view.lastReply = cloneLastReply(record.lastReply)
    if (record.phase === 'terminal') view.terminal = cloneTerminal(record.terminal)
    return view
  }

  getViews() {
    return [...this.records.values()].map((record) => this.toView(record))
  }

  /** One current view for Host-side readers (screenshot validation); never cached. */
  getView(requestId) {
    const record = this.records.get(requestId)
    return record === undefined ? null : this.toView(record)
  }

  getPendingCount() {
    let count = 0
    for (const record of this.records.values()) {
      if (record.phase !== 'terminal') count += 1
    }
    return count
  }

  getHiddenCount() {
    return this.hiddenIds.size
  }

  /**
   * Change the only-DSH-source filter at runtime. Turning it on removes and
   * forgets unattributed records (as required by the privacy rule); turning it
   * off does not resurrect forgotten records until UCU sends new events or a
   * fresh snapshot.
   */
  setOnlyDshRequests(enabled) {
    if (this.disposed) return
    const next = enabled === true
    if (this.onlyDshRequests === next) return
    this.onlyDshRequests = next
    if (next) {
      for (const [id, record] of [...this.records]) {
        if (record.routing.scope !== 'unattributed') continue
        this.records.delete(id)
        this.hiddenIds.add(id)
        this.emitRemove(id, record.revision + 1)
      }
    } else {
      this.hiddenIds.clear()
    }
    // Replacing the filter is a state reset for clients: a snapshot clears
    // stale request/auto-notice state on every subscriber (including fallback
    // changes that do not reload the plugin).
    this.emit('snapshot')
  }

  getTerminalCount() {
    let count = 0
    for (const record of this.records.values()) {
      if (record.phase === 'terminal') count += 1
    }
    return count
  }

  makeRecord(request, routing, revision) {
    return {
      request,
      routing,
      ownerSessionId: this.ownerSessionFor(routing),
      revision,
      phase: 'ready',
      terminal: null,
      terminalAt: null,
      attempt: null,
      attemptRejected: false,
      retryAfter: null,
      lastError: null,
      lastReply: null,
    }
  }

  emitRemove(requestId, revision) {
    this.emit('remove', { requestId, revision })
  }

  emitUpsert(record) {
    const view = this.toView(record)
    this.emit('upsert', view)
    return view
  }

  /**
   * Replace the active set with the UCU snapshot. A snapshot comes from a UCU
   * (re)connection, so old terminal records from the previous connection are
   * cleared; they must not reappear after reconnect.
   */
  applySnapshot(requests) {
    if (this.disposed) return []
    const incoming = new Map()
    for (const request of requests) incoming.set(request.id, request)
    const visible = new Map()
    const hidden = new Set()

    for (const [id, request] of incoming) {
      const routing = routingFor(request)
      if (!this.isVisible(routing)) {
        hidden.add(id)
        continue
      }
      const existing = this.records.get(id)
      const revision = existing ? existing.revision + 1 : 1
      visible.set(id, this.makeRecord(request, routing, revision))
    }

    for (const [id] of [...this.records]) {
      if (visible.has(id)) continue
      // Old active requests are gone and terminal records belong to the previous
      // UCU connection; drop both before publishing the replacement snapshot.
      this.records.delete(id)
    }
    for (const id of visible.keys()) this.records.set(id, visible.get(id))
    this.hiddenIds = hidden
    this.emit('snapshot')
    this.schedule()
    return this.getViews()
  }

  applyRequest(request, fromOpened) {
    if (this.disposed) return null
    const id = request.id
    const routing = routingFor(request)
    if (!this.isVisible(routing)) {
      const existing = this.records.get(id)
      if (existing) {
        this.records.delete(id)
        this.emitRemove(id, existing.revision + 1)
      }
      this.hiddenIds.add(id)
      return null
    }
    this.hiddenIds.delete(id)
    const existing = this.records.get(id)
    if (existing === undefined) {
      const record = this.makeRecord(request, routing, 1)
      this.records.set(id, record)
      return this.emitUpsert(record)
    }
    if (existing.phase === 'terminal') {
      if (!fromOpened) return null
      // A new request.opened with the same id starts a fresh record.
      const record = this.makeRecord(request, routing, existing.revision + 1)
      this.records.set(id, record)
      return this.emitUpsert(record)
    }
    const previousPhase = existing.phase
    const wasRejected = existing.request.passwordRejected === true
    const newlyRejected = request.passwordRejected === true && wasRejected !== true
    existing.request = request
    existing.routing = routing
    existing.ownerSessionId = this.ownerSessionFor(routing, existing.ownerSessionId)
    existing.revision += 1
    if (existing.attempt !== null && request.passwordRejected === true) {
      existing.attemptRejected = true
    }
    if (newlyRejected && (previousPhase === 'ready' || previousPhase === 'busy')) {
      // A rejection update that arrives after a reply error (invalid/busy) or
      // while ready must still surface as the password-rejected state.
      existing.phase = 'ready'
      existing.attempt = null
      existing.attemptRejected = false
      existing.retryAfter = null
      existing.lastReply = null
      existing.lastError = { code: 'password_rejected', at: this.isoNow() }
    } else if (previousPhase === 'awaiting_close') {
      if (request.passwordRejected === true) {
        existing.phase = 'ready'
        existing.attempt = null
        existing.attemptRejected = false
        existing.retryAfter = null
        existing.lastReply = null
        existing.lastError = { code: 'password_rejected', at: this.isoNow() }
      }
    } else if (previousPhase === 'unverified') {
      existing.phase = 'ready'
      existing.attempt = null
      existing.attemptRejected = false
      existing.retryAfter = null
      existing.lastReply = null
      existing.lastError = {
        code: request.passwordRejected === true ? 'password_rejected' : 'request_still_open',
        at: this.isoNow(),
      }
    } else if (previousPhase === 'busy') {
      // Keep the busy phase, retryAfter and cooldown; only refresh request data.
    } else if (previousPhase === 'submitting' || previousPhase === 'awaiting_reply') {
      // Keep the in-flight lock and attempt; updates never unlock an in-flight attempt.
    } else if (previousPhase === 'ready') {
      // Pure content refresh; no automatic retry or lock changes.
    }
    return this.emitUpsert(existing)
  }

  applyOpened(request) {
    return this.applyRequest(request, true)
  }

  applyUpdated(request) {
    return this.applyRequest(request, false)
  }

  applyClosed(closed) {
    if (this.disposed) return null
    const id = closed.id
    if (this.hiddenIds.has(id)) {
      this.hiddenIds.delete(id)
      return null
    }
    const record = this.records.get(id)
    if (!record) return null
    if (record.phase === 'terminal') {
      // A late UCU request.closed is authoritative over a local reply-terminal result.
      if (typeof record.terminal?.reason !== 'string' || !record.terminal.reason.startsWith('reply_')) {
        return null
      }
    }
    const terminal = { reason: closed.reason }
    // Some UCU builds report the effective action / save error on `reply` only.
    const action = closed.action ?? record.lastReply?.action
    const saveError = closed.saveError ?? record.lastReply?.saveError
    if (action !== undefined) terminal.action = action
    if (saveError !== undefined) terminal.saveError = saveError
    if (record.lastReply?.notice !== undefined) terminal.notice = record.lastReply.notice
    if (closed.callWaiting !== undefined) terminal.callWaiting = closed.callWaiting
    record.phase = 'terminal'
    record.terminal = terminal
    record.terminalAt = this.now()
    record.attempt = null
    record.attemptRejected = false
    record.retryAfter = null
    record.lastError = null
    record.lastReply = null
    record.revision += 1
    const view = this.emitUpsert(record)
    this.enforceTerminalLimit()
    this.schedule()
    return view
  }

  /**
   * Begin a user answer attempt: validates state, revision, action and the
   * password shape, takes the single-flight lock and emits `submitting`.
   * The password is validated only; it is never stored on the record.
   */
  beginSubmit({
    requestId,
    revision,
    actionId,
    password,
    maxPasswordLength = 4096,
    now = this.now(),
  }) {
    if (this.disposed) return { ok: false, code: 'not_found' }
    const record = this.records.get(requestId)
    if (!record) return { ok: false, code: 'not_found' }
    if (record.phase === 'terminal') return { ok: false, code: 'terminal' }
    if (record.phase === 'busy') {
      if (record.retryAfter !== null && now < record.retryAfter) return { ok: false, code: 'busy' }
    } else if (record.phase !== 'ready') {
      return { ok: false, code: 'in_flight' }
    }
    if (record.revision !== revision) return { ok: false, code: 'stale_revision' }
    const action = record.request.actions.find((candidate) => candidate.id === actionId)
    if (!action) return { ok: false, code: 'action_unavailable' }
    if (action.password === true) {
      if (password === undefined || password === null) return { ok: false, code: 'password_required' }
      if (typeof password !== 'string') return { ok: false, code: 'password_required' }
      if (password.length === 0) return { ok: false, code: 'empty_password' }
      if (password.length > maxPasswordLength) return { ok: false, code: 'password_too_long' }
    } else if (password !== undefined && password !== null && password !== '') {
      return { ok: false, code: 'password_not_allowed' }
    }
    record.phase = 'submitting'
    record.request.passwordRejected = false
    record.attempt = null
    record.attemptRejected = false
    record.retryAfter = null
    record.lastError = null
    record.lastReply = null
    record.revision += 1
    const view = this.emitUpsert(record)
    return { ok: true, action, view, revision: record.revision }
  }

  attachAttempt(requestId, attempt) {
    if (this.disposed) return null
    const record = this.records.get(requestId)
    if (!record || record.phase !== 'submitting') return null
    record.attempt = attempt
    record.phase = 'awaiting_reply'
    record.revision += 1
    return this.emitUpsert(record)
  }

  failSubmit(requestId, { code = 'not_connected', at = this.now() } = {}) {
    if (this.disposed) return null
    const record = this.records.get(requestId)
    if (!record || record.phase !== 'submitting') return null
    record.phase = 'ready'
    record.request.passwordRejected = false
    record.attempt = null
    record.attemptRejected = false
    record.retryAfter = null
    record.lastReply = null
    record.lastError = { code, at: new Date(at).toISOString() }
    record.revision += 1
    return this.emitUpsert(record)
  }

  /**
   * Apply a UCU reply that matches one in-flight attempt by generation + command id.
   * `reply ok` is not terminal; it moves to awaiting_close or unverified (notice).
   */
  applyReply({ reply, generation, now = this.now(), busyCooldownMs = 10000 }) {
    if (this.disposed) return { applied: false }
    let record = null
    for (const candidate of this.records.values()) {
      if (candidate.attempt !== null
        && candidate.attempt.commandId === reply.id
        && candidate.attempt.childGeneration === generation) {
        record = candidate
        break
      }
    }
    if (record === null || record.phase !== 'awaiting_reply') return { applied: false }
    const requestId = record.request.id
    // A rejection observed on THIS attempt wins over `reply ok` or any reply error.
    if (record.attemptRejected === true) {
      record.lastReply = null
      record.phase = 'ready'
      record.attempt = null
      record.attemptRejected = false
      record.retryAfter = null
      record.lastError = { code: 'password_rejected', at: new Date(now).toISOString() }
      record.revision += 1
      const view = this.emitUpsert(record)
      return { applied: true, requestId, outcome: 'password_rejected', view }
    }
    if (reply.ok === true) {
      record.lastError = null
      const lastReply = { ok: true }
      if (reply.action !== undefined) lastReply.action = reply.action
      if (reply.saveError !== undefined) lastReply.saveError = reply.saveError
      if (reply.notice !== undefined) lastReply.notice = reply.notice
      record.lastReply = lastReply
      if (reply.notice !== undefined) {
        record.phase = 'unverified'
      } else {
        record.phase = 'awaiting_close'
      }
      record.revision += 1
      const view = this.emitUpsert(record)
      return { applied: true, requestId, outcome: record.phase, view }
    }

    const code = KNOWN_REPLY_ERRORS.has(reply.error) ? reply.error : 'unknown'
    record.attempt = null
    record.attemptRejected = false
    record.lastReply = null
    if (code === 'expired' || code === 'dialog_gone') {
      record.phase = 'terminal'
      record.terminal = { reason: code === 'expired' ? 'reply_expired' : 'reply_dialog_gone' }
      record.terminalAt = now
      record.retryAfter = null
      record.lastError = null
      record.revision += 1
      const view = this.emitUpsert(record)
      this.enforceTerminalLimit()
      this.schedule()
      return { applied: true, requestId, outcome: code, terminal: true, view }
    }
    if (code === 'busy') {
      record.phase = 'busy'
      record.retryAfter = now + busyCooldownMs
      record.lastError = { code: 'busy', at: new Date(now).toISOString() }
    } else if (code === 'invalid' || code === 'no_screenshot') {
      record.phase = 'ready'
      record.retryAfter = null
      record.lastError = { code, at: new Date(now).toISOString() }
    } else if (code === 'unavailable') {
      record.phase = 'ready'
      record.retryAfter = null
      record.lastError = { code: 'unavailable', at: new Date(now).toISOString() }
    } else {
      record.phase = 'ready'
      record.retryAfter = null
      record.lastError = { code: 'unknown', at: new Date(now).toISOString() }
    }
    record.revision += 1
    const view = this.emitUpsert(record)
    return {
      applied: true,
      requestId,
      outcome: code === 'unknown' ? 'unknown' : code,
      restartConnection: code === 'unavailable',
      view,
    }
  }

  republish(requestId) {
    if (this.disposed) return null
    const record = this.records.get(requestId)
    if (!record) return null
    const view = this.toView(record)
    this.emit('upsert', view)
    return view
  }

  /** Connection loss clears answer locks and pending attempt associations. */
  clearAnswerLocks() {
    if (this.disposed) return
    for (const record of this.records.values()) {
      if (record.phase === 'terminal') continue
      if (record.phase === 'ready' && record.attempt === null && record.retryAfter === null
        && record.lastReply === null && record.attemptRejected === false
        && record.request.passwordRejected !== true && record.lastError === null) continue
      record.phase = 'ready'
      record.attempt = null
      record.attemptRejected = false
      record.retryAfter = null
      record.lastReply = null
      record.lastError = null
      record.request.passwordRejected = false
      record.revision += 1
      this.emitUpsert(record)
    }
  }

  enforceTerminalLimit() {
    const terminals = [...this.records.values()]
      .filter((record) => record.phase === 'terminal')
      .sort((a, b) => (a.terminalAt ?? 0) - (b.terminalAt ?? 0))
    while (terminals.length > Math.max(0, this.terminalMaxEntries)) {
      const oldest = terminals.shift()
      this.records.delete(oldest.request.id)
      this.emitRemove(oldest.request.id, oldest.revision + 1)
    }
  }

  prune(now = this.now()) {
    if (this.disposed) return []
    const removed = []
    for (const [id, record] of [...this.records]) {
      if (record.phase !== 'terminal' || record.terminalAt === null) continue
      if (now - record.terminalAt < this.terminalRetentionMs) continue
      this.records.delete(id)
      const entry = { requestId: id, revision: record.revision + 1 }
      removed.push(entry)
      this.emitRemove(entry.requestId, entry.revision)
    }
    this.schedule()
    return removed
  }

  schedule() {
    if (this.disposed) return
    if (this.timer !== null) {
      this.clearTimer(this.timer)
      this.timer = null
    }
    let earliest = Infinity
    for (const record of this.records.values()) {
      if (record.phase !== 'terminal' || record.terminalAt === null) continue
      const expiry = record.terminalAt + this.terminalRetentionMs
      if (expiry < earliest) earliest = expiry
    }
    if (!Number.isFinite(earliest)) return
    const delay = Math.max(0, earliest - this.now())
    this.timer = this.setTimer(() => {
      this.timer = null
      try {
        this.prune(this.now())
      } catch {}
    }, delay)
    this.timer?.unref?.()
  }

  dispose() {
    this.disposed = true
    if (this.timer !== null) {
      this.clearTimer(this.timer)
      this.timer = null
    }
    this.removeAllListeners()
  }
}
