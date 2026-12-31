import { createHash } from 'node:crypto'

const ALLOWED_FIELDS = new Set([
  'event',
  'type',
  'endpoint',
  'code',
  'requestIdPrefix',
  'sessionIdPrefix',
  'source',
  'kind',
  'actionId',
  'durationMs',
  'reconnectCount',
  'parseErrorCount',
  'malformedCount',
  'invalidEventCount',
  'unknownEventCount',
  'generation',
  'bytes',
  'lineCount',
  'pendingCount',
  'watchers',
  'result',
  'reason',
  'connection',
  'reconnectDelayMs',
])

/** Only explicitly allowed, non-sensitive structured fields are ever serialized. */
const FORBIDDEN_FIELD_TEST = /^(title|body|origin|env|password|pass|secret|saveError|notice|png|command|args|payload|content)$/i

function cleanString(value) {
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 160)
}

function hashRequestId(value) {
  return createHash('sha256').update(String(value)).digest('hex').slice(0, 8)
}

function defaultSink(level, line) {
  try {
    if (level === 'error') console.error(`[dsh-ucu-requests] ${line}`)
    else if (level === 'warn') console.warn(`[dsh-ucu-requests] ${line}`)
    else console.info(`[dsh-ucu-requests] ${line}`)
  } catch {}
}

/**
 * Structured, allow-listed, rate-limited logger.
 * Logging failures and oversized entries never affect the bridge's main flow.
 */
export class UcuLogger {
  constructor({
    sink = defaultSink,
    now = () => Date.now(),
    windowMs = 10000,
    maxPerWindow = 200,
    maxLineBytes = 2048,
  } = {}) {
    this.sink = sink
    this.now = now
    this.windowMs = windowMs
    this.maxPerWindow = maxPerWindow
    this.maxLineBytes = maxLineBytes
    this.windowStart = now()
    this.windowCount = 0
    this.suppressed = 0
  }

  sanitize(fields) {
    if (typeof fields !== 'object' || fields === null || Array.isArray(fields)) {
      return { event: 'invalid_log_fields' }
    }
    const out = {}
    for (const [key, value] of Object.entries(fields)) {
      if (key === 'requestId') {
        if (typeof value === 'string' || typeof value === 'number') {
          out.requestIdPrefix = hashRequestId(value)
        }
        continue
      }
      if (key === 'sessionId') {
        if (typeof value === 'string' || typeof value === 'number') {
          out.sessionIdPrefix = hashRequestId(value)
        }
        continue
      }
      if (FORBIDDEN_FIELD_TEST.test(key)) continue
      if (!ALLOWED_FIELDS.has(key)) continue
      if (typeof value === 'string') out[key] = cleanString(value)
      else if (typeof value === 'number' && Number.isFinite(value)) out[key] = value
      else if (typeof value === 'boolean' || value === null) out[key] = value
    }
    return out
  }

  log(level, fields) {
    try {
      const now = this.now()
      if (now - this.windowStart >= this.windowMs) {
        this.windowStart = now
        this.windowCount = 0
      }
      if (this.windowCount >= this.maxPerWindow) {
        this.suppressed += 1
        return
      }
      this.windowCount += 1
      const payload = { time: new Date(now).toISOString(), level, ...this.sanitize(fields) }
      let line = JSON.stringify(payload)
      if (Buffer.byteLength(line) > this.maxLineBytes) {
        line = JSON.stringify({ time: payload.time, level, event: 'log_dropped', reason: 'too_large' })
      }
      this.sink(level, line)
    } catch {}
  }

  info(fields) {
    this.log('info', fields)
  }

  warn(fields) {
    this.log('warn', fields)
  }

  error(fields) {
    this.log('error', fields)
  }
}
