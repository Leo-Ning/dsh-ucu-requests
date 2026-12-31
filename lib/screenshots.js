const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
// Decoded-pixel bounds protect the browser from tiny compressed PNGs that
// declare enormous IHDR dimensions. 16384 fits 16K displays; 64M pixels covers
// 8K screens with headroom while bounding RGBA decode memory.
const MAX_PNG_DIMENSION = 16384
const MAX_PNG_PIXELS = 64 * 1024 * 1024
const PNG_BIT_DEPTHS = new Map([
  [0, new Set([1, 2, 4, 8, 16])],
  [2, new Set([8, 16])],
  [3, new Set([1, 2, 4, 8])],
  [4, new Set([8, 16])],
  [6, new Set([8, 16])],
])
const SCREENSHOT_REPLY_ERRORS = new Set([
  'no_screenshot',
  'expired',
  'unavailable',
  'dialog_gone',
  'busy',
  'invalid',
])

function crc32(buffer) {
  let crc = 0xffffffff
  for (let index = 0; index < buffer.length; index += 1) {
    crc ^= buffer[index]
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ ((crc & 1) === 1 ? 0xedb88320 : 0)
    }
  }
  return (crc ^ 0xffffffff) >>> 0
}

/** Walk PNG chunks and verify lengths, ordering, CRCs and the IEND terminator. */
function validatePngStructure(buffer) {
  if (buffer.length < 8 || !buffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) return false
  let offset = PNG_SIGNATURE.length
  let sawIHDR = false
  let sawIDAT = false
  let sawIEND = false
  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset)
    if (length > 0x7fffffff) return false
    const end = offset + 12 + length
    if (end > buffer.length) return false
    const typeBuffer = buffer.subarray(offset + 4, offset + 8)
    const type = typeBuffer.toString('ascii')
    if (!/^[A-Za-z]{4}$/.test(type)) return false
    const data = buffer.subarray(offset + 8, offset + 8 + length)
    if (!sawIHDR) {
      if (type !== 'IHDR' || length !== 13) return false
      const width = data.readUInt32BE(0)
      const height = data.readUInt32BE(4)
      if (width === 0 || height === 0) return false
      if (width > MAX_PNG_DIMENSION || height > MAX_PNG_DIMENSION) return false
      if (width * height > MAX_PNG_PIXELS) return false
      const bitDepths = PNG_BIT_DEPTHS.get(data[9])
      if (bitDepths === undefined || !bitDepths.has(data[8])) return false
      if (data[10] !== 0 || data[11] !== 0 || data[12] > 1) return false
      sawIHDR = true
    } else if (type === 'IHDR') {
      return false
    }
    const storedCrc = buffer.readUInt32BE(offset + 8 + length)
    if (crc32(Buffer.concat([typeBuffer, data])) !== storedCrc) return false
    if (type === 'IDAT') sawIDAT = true
    if (type === 'IEND') {
      if (length !== 0) return false
      sawIEND = true
      offset = end
      break
    }
    offset = end
  }
  return sawIHDR && sawIDAT && sawIEND && offset === buffer.length
}

/**
 * Validate a base64 PNG screenshot without retaining it.
 * Size errors are reported to the caller as `no_screenshot`; the internal
 * reason is only for sanitized logging.
 */
export function validatePngBase64(value, maxBytes) {
  const reject = (reason) => ({ ok: false, reason })
  if (typeof value !== 'string' || value.length === 0) return reject('missing')
  if (value.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) return reject('not_base64')
  const padding = value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0
  const expectedLength = (value.length / 4) * 3 - padding
  if (expectedLength > maxBytes) return reject('too_large')
  if (expectedLength < 33) return reject('too_short')
  const buffer = Buffer.from(value, 'base64')
  if (buffer.length !== expectedLength || buffer.length > maxBytes) return reject('size_mismatch')
  if (!buffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) return reject('bad_signature')
  if (!validatePngStructure(buffer)) return reject('invalid_png')
  return { ok: true }
}

/**
 * On-demand screenshot unary service. Screenshot bytes are never stored on the
 * request record, broadcast, cached or logged; concurrent requests for the same
 * requestId share one in-flight UCU command.
 */
export class UcuScreenshotService {
  constructor({
    supervisor,
    store,
    logger = null,
    timeoutMs = 15000,
    maxBytes = 2 * 1024 * 1024,
    setTimer = setTimeout,
    clearTimer = clearTimeout,
  }) {
    this.supervisor = supervisor
    this.store = store
    this.logger = logger
    this.timeoutMs = timeoutMs
    this.maxBytes = maxBytes
    this.setTimer = setTimer
    this.clearTimer = clearTimer
    this.pending = new Map()
    this.byRequest = new Map()
    this.lastGeneration = null
    this.disposed = false
    this.stats = { requested: 0, delivered: 0, failed: 0 }
  }

  log(requestId, result) {
    try {
      this.logger?.info({
        event: 'screenshot',
        ...(typeof requestId === 'string' && requestId.length > 0 ? { requestId } : {}),
        result,
      })
    } catch {}
  }

  getStats() {
    return {
      pending: this.pending.size,
      requested: this.stats.requested,
      delivered: this.stats.delivered,
      failed: this.stats.failed,
    }
  }

  handleStatus(status) {
    if (!status || typeof status !== 'object') return
    const generation = Number.isSafeInteger(status.generation) ? status.generation : null
    if (status.connection !== 'connected') {
      this.clearPending('not_connected')
    } else if (this.lastGeneration !== null && generation !== null && generation !== this.lastGeneration) {
      this.clearPending('not_connected')
    }
    if (generation !== null) this.lastGeneration = generation
  }

  /**
   * Request one PNG for a visible request. Returns `{ ok: true, pngBase64 }` or
   * `{ ok: false, code }`. The optional revision is accepted by contract but the
   * screenshot always reflects UCU's current dialog.
   */
  async requestScreenshot(requestId, _revision) {
    if (this.disposed) return { ok: false, code: 'internal' }
    if (typeof requestId !== 'string' || requestId.length === 0) return { ok: false, code: 'not_found' }
    const status = this.supervisor.getStatus()
    if (status.connection !== 'connected' || status.childAlive !== true) {
      return { ok: false, code: 'not_connected' }
    }
    const view = this.store.getView(requestId)
    if (view === null) return { ok: false, code: 'not_found' }
    if (view.phase === 'terminal') return { ok: false, code: 'expired' }
    if (view.hasScreenshot !== true) return { ok: false, code: 'no_screenshot' }

    const existingKey = this.byRequest.get(requestId)
    if (existingKey !== undefined) {
      const existing = this.pending.get(existingKey)
      if (existing !== undefined) return existing.promise
      this.byRequest.delete(requestId)
    }

    const generation = this.supervisor.generation
    let sent
    try {
      sent = this.supervisor.sendCommand({ screenshot: requestId })
    } catch {
      this.log(requestId, 'not_connected')
      return { ok: false, code: 'not_connected' }
    }
    const key = `${generation}:${sent.id}`
    let resolvePromise
    const promise = new Promise((resolve) => { resolvePromise = resolve })
    const timer = this.setTimer(() => {
      this.finish(key, { ok: false, code: 'no_screenshot', reason: 'timeout' })
    }, this.timeoutMs)
    timer?.unref?.()
    const entry = { requestId, generation, resolve: resolvePromise, timer, promise }
    this.pending.set(key, entry)
    this.byRequest.set(requestId, key)
    this.stats.requested += 1
    this.log(requestId, 'requested')
    return await promise
  }

  /** Route a `reply` line from the current child generation to a pending screenshot. */
  handleReply(reply, generation) {
    if (!reply || typeof reply !== 'object' || !Number.isSafeInteger(reply.id)) return false
    const key = `${generation}:${reply.id}`
    if (!this.pending.has(key)) return false
    if (reply.ok === true) {
      const check = validatePngBase64(reply.png, this.maxBytes)
      if (check.ok) {
        this.finish(key, { ok: true, pngBase64: reply.png })
      } else {
        this.finish(key, { ok: false, code: 'no_screenshot', reason: check.reason ?? 'invalid_png' })
      }
    } else {
      const rawError = typeof reply.error === 'string' ? reply.error : 'no_screenshot'
      const code = SCREENSHOT_REPLY_ERRORS.has(rawError) ? rawError : 'no_screenshot'
      this.finish(key, { ok: false, code, reason: code })
    }
    return true
  }

  finish(key, outcome) {
    const entry = this.pending.get(key)
    if (!entry) return
    this.pending.delete(key)
    if (this.byRequest.get(entry.requestId) === key) this.byRequest.delete(entry.requestId)
    try {
      this.clearTimer(entry.timer)
    } catch {}
    if (outcome.ok === true) this.stats.delivered += 1
    else this.stats.failed += 1
    this.log(entry.requestId, outcome.ok === true ? 'ok' : (outcome.reason ?? outcome.code))
    // Resolve with only the documented fields; drop internal reasons and base64
    // from every retained structure.
    entry.resolve(outcome.ok === true
      ? { ok: true, pngBase64: outcome.pngBase64 }
      : { ok: false, code: typeof outcome.code === 'string' ? outcome.code : 'no_screenshot' })
  }

  clearPending(code = 'not_connected') {
    for (const key of [...this.pending.keys()]) {
      this.finish(key, { ok: false, code, reason: 'disconnected' })
    }
  }

  dispose() {
    this.disposed = true
    this.clearPending('not_connected')
  }
}
