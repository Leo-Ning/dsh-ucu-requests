/** Parse and normalize UCU stdout events. Never invents fields; unknown data is ignored. */

function isObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function nonEmptyString(value) {
  return typeof value === 'string' && value.length > 0
}

function normalizeActions(raw) {
  if (!Array.isArray(raw)) return []
  const actions = []
  for (const item of raw) {
    if (!isObject(item) || !nonEmptyString(item.id)) continue
    const action = {
      id: item.id,
      label: typeof item.label === 'string' ? item.label : '',
      password: item.password === true,
    }
    if (typeof item.style === 'string') action.style = item.style
    actions.push(action)
  }
  return actions
}

function normalizeOrigin(raw) {
  const origin = { chain: [], env: {} }
  if (!isObject(raw)) return origin
  if (typeof raw.pid === 'number' && Number.isSafeInteger(raw.pid) && raw.pid >= 0) origin.pid = raw.pid
  if (Array.isArray(raw.chain)) {
    for (const entry of raw.chain) {
      if (!isObject(entry) || !nonEmptyString(entry.path)) continue
      if (typeof entry.pid !== 'number' || !Number.isSafeInteger(entry.pid) || entry.pid < 0) continue
      origin.chain.push({ pid: entry.pid, path: entry.path })
    }
  }
  if (isObject(raw.env)) {
    // Only the two requested variables are read; other values are never retained.
    for (const name of ['DSH_SESSION_ID', 'DSH_UCU_ORIGIN']) {
      if (nonEmptyString(raw.env[name])) origin.env[name] = raw.env[name]
    }
  }
  return origin
}

/** Normalize one UCU Request. Returns null when the id is unusable. */
export function normalizeRequest(raw) {
  if (!isObject(raw) || !nonEmptyString(raw.id)) return null
  const request = {
    id: raw.id,
    source: typeof raw.source === 'string' ? raw.source : '',
    kind: typeof raw.kind === 'string' ? raw.kind : '',
    title: typeof raw.title === 'string' ? raw.title : '',
    actions: normalizeActions(raw.actions),
    passwordRejected: raw.passwordRejected === true,
    hasScreenshot: raw.hasScreenshot === true,
    origin: normalizeOrigin(raw.origin),
  }
  if (typeof raw.body === 'string') request.body = raw.body
  if (typeof raw.createdAt === 'string' && raw.createdAt.length > 0) request.createdAt = raw.createdAt
  if (typeof raw.expiresAt === 'string' && raw.expiresAt.length > 0) request.expiresAt = raw.expiresAt
  return request
}

function normalizeClosed(raw) {
  if (!isObject(raw) || !nonEmptyString(raw.id)) return null
  const closed = {
    id: raw.id,
    reason: nonEmptyString(raw.reason) ? raw.reason : 'unknown',
  }
  if (nonEmptyString(raw.action)) closed.action = raw.action
  if (typeof raw.saveError === 'string') closed.saveError = raw.saveError
  if (typeof raw.callWaiting === 'boolean') closed.callWaiting = raw.callWaiting
  return closed
}

function normalizeReply(raw) {
  if (!isObject(raw) || typeof raw.id !== 'number' || !Number.isSafeInteger(raw.id)) return null
  const reply = { id: raw.id }
  if (raw.ok === true) {
    reply.ok = true
    if (nonEmptyString(raw.action)) reply.action = raw.action
    if (typeof raw.saveError === 'string') reply.saveError = raw.saveError
    if (typeof raw.notice === 'string') reply.notice = raw.notice
    // Screenshot bytes are returned only to the awaiting unary caller; the
    // request store and state stream never retain them.
    if (typeof raw.png === 'string') reply.png = raw.png
  } else if (nonEmptyString(raw.error)) {
    // UCU documents a failed reply as {"type":"reply","id":N,"error":"..."} without ok:false.
    reply.ok = false
    reply.error = raw.error
  } else if (raw.ok === false) {
    reply.ok = false
    reply.error = 'unknown'
  } else {
    return null
  }
  return reply
}

function normalizeAuto(raw) {
  if (!isObject(raw)) return null
  const auto = {
    title: typeof raw.title === 'string' ? raw.title : '',
    rule: typeof raw.rule === 'string' ? raw.rule : '',
    origin: normalizeOrigin(raw.origin),
  }
  if (typeof raw.at === 'string' && raw.at.length > 0) auto.at = raw.at
  return auto
}

export class UcuProtocolCodec {
  constructor() {
    this.stats = {
      lines: 0,
      parsed: 0,
      emptyLines: 0,
      malformedLines: 0,
      invalidEvents: 0,
      invalidRequests: 0,
      unknownEvents: 0,
      replies: 0,
      autoEvents: 0,
    }
  }

  /**
   * Decode one stdout line. Malformed, unknown, or unsupported data returns null
   * and is counted; the caller's event loop never sees an exception from UCU text.
   */
  decodeLine(line) {
    this.stats.lines += 1
    if (typeof line !== 'string') {
      this.stats.malformedLines += 1
      return null
    }
    if (line.trim().length === 0) {
      this.stats.emptyLines += 1
      return null
    }
    let raw
    try {
      raw = JSON.parse(line)
    } catch {
      this.stats.malformedLines += 1
      return null
    }
    if (!isObject(raw) || typeof raw.type !== 'string' || raw.type.length === 0) {
      this.stats.malformedLines += 1
      return null
    }

    let event = null
    switch (raw.type) {
      case 'snapshot': {
        if (!Array.isArray(raw.requests)) break
        const requests = []
        let valid = true
        for (const item of raw.requests) {
          const request = normalizeRequest(item)
          if (request === null) {
            this.stats.invalidRequests += 1
            valid = false
            continue
          }
          requests.push(request)
        }
        // A partially malformed snapshot must not silently clear valid Host state.
        if (valid) event = { type: 'snapshot', requests }
        break
      }
      case 'request.opened':
      case 'request.updated': {
        const request = normalizeRequest(raw.request)
        if (request !== null) event = { type: raw.type, request }
        break
      }
      case 'request.closed': {
        const closed = normalizeClosed(raw)
        if (closed !== null) event = { type: 'request.closed', ...closed }
        break
      }
      case 'request.auto': {
        const auto = normalizeAuto(raw)
        if (auto !== null) {
          event = { type: 'request.auto', ...auto }
          this.stats.autoEvents += 1
        }
        break
      }
      case 'reply': {
        const reply = normalizeReply(raw)
        if (reply !== null) {
          event = { type: 'reply', reply }
          this.stats.replies += 1
        }
        break
      }
      default:
        this.stats.unknownEvents += 1
        return null
    }
    if (event === null) {
      this.stats.invalidEvents += 1
      return null
    }
    this.stats.parsed += 1
    return event
  }

  getStats() {
    return { ...this.stats }
  }
}
