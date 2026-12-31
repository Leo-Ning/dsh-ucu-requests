import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const NOTIFIED_LIMIT = 1024
const DEFAULT_DEBOUNCE_MS = 250
const PUSH_TAG = 'ucu-request'
const NOTIFICATION_HASH = '#ucu-request'

const COPY = {
  zh: {
    title: 'UCU 等你处理',
    body: '有一个请求正在等待你在 Mac 上处理',
  },
  en: {
    title: 'UCU needs your attention',
    body: 'A request is waiting for you on the Mac',
  },
}

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return null
  }
}

function nonEmptyString(value) {
  return typeof value === 'string' && value.length > 0
}

function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error?.code === 'EPERM'
  }
}

/**
 * Locate a running dsh-zen-remote local push gateway. The runtime file is
 * scoped by DSH_HOME so isolated profiles never reach a production gateway.
 */
export function resolvePushGateway(dshHome) {
  const meta = readJson(join(dshHome, 'lan-gate-runtime.json'))
  if (!meta || typeof meta !== 'object') return null
  const port = Number(meta.port)
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null
  if (meta.pid !== undefined && !pidAlive(Number(meta.pid))) return null
  return { port }
}

function resolveLanguage(env, dshHome) {
  let value = env.DSH_PUSH_LANG ?? env.LAN_GATE_LANG
  if (value === undefined) value = readJson(join(dshHome, 'lan-gate.config.json'))?.lang
  return String(value ?? 'zh') === 'en' ? 'en' : 'zh'
}

/**
 * Best-effort, content-free push notifier for new visible UCU requests.
 *
 * It uses the local dsh-zen-remote Web Push gateway (the same channel that
 * delivers DSH question notifications) so a phone PWA can wake up even while
 * it is closed. The payload is intentionally generic: no request title, body,
 * actions, password, screenshot or origin ever leaves this process. When no
 * gateway is available, notifications are simply skipped.
 */
export class UcuPushNotifier {
  constructor({
    env = process.env,
    dshHome = undefined,
    logger = null,
    fetchImpl = globalThis.fetch,
    setTimer = setTimeout,
    clearTimer = clearTimeout,
    debounceMs = DEFAULT_DEBOUNCE_MS,
    resolveSession = null,
  } = {}) {
    this.env = env
    this.dshHome = dshHome ?? env.DSH_HOME ?? join(homedir(), '.dsh')
    this.logger = logger
    this.fetchImpl = typeof fetchImpl === 'function' ? fetchImpl : null
    this.setTimer = setTimer
    this.clearTimer = clearTimer
    this.debounceMs = Number.isFinite(debounceMs) && debounceMs >= 0 ? debounceMs : DEFAULT_DEBOUNCE_MS
    this.resolveSession = typeof resolveSession === 'function' ? resolveSession : null
    this.notified = new Set()
    this.batch = []
    this.timer = null
    this.disposed = false
  }

  report(level, fields) {
    try {
      this.logger?.[level]?.(fields)
    } catch {}
  }

  forget(requestId) {
    if (typeof requestId === 'string' && requestId.length > 0) this.notified.delete(requestId)
  }

  observe(view) {
    if (this.disposed || !view || typeof view !== 'object') return
    const requestId = view.requestId
    if (typeof requestId !== 'string' || requestId.length === 0) return
    if (view.phase === 'terminal') {
      this.notified.delete(requestId)
      return
    }
    if (this.notified.has(requestId)) return
    this.notified.add(requestId)
    if (this.notified.size > NOTIFIED_LIMIT) {
      const oldest = this.notified.values().next().value
      if (oldest !== undefined) this.notified.delete(oldest)
    }
    const routing = view.routing
    if (Object.hasOwn(view, 'ownerSessionId')) {
      const owner = view.ownerSessionId
      this.batch.push({
        sessionId: nonEmptyString(owner) ? owner : null,
        // Normally the Host resolves the owner before publishing the view.
        // Retry once at send time in case the session's tool/call event landed
        // just after request.opened.
        resolve: !nonEmptyString(owner) && routing?.scope === 'dsh_unscoped',
      })
    } else if (routing && routing.scope === 'dsh_session' && nonEmptyString(routing.sessionId)) {
      // Older Host frames without ownerSessionId still route explicit sessions.
      this.batch.push({ sessionId: routing.sessionId, resolve: false })
    } else {
      // DSH marker only: resolve at flush time because the triggering
      // `tool/call` event may be delivered just after the UCU request.
      this.batch.push({ sessionId: null, resolve: routing?.scope === 'dsh_unscoped' })
    }
    this.schedule()
  }

  observeMany(views) {
    if (!Array.isArray(views)) return
    for (const view of views) this.observe(view)
  }

  schedule() {
    if (this.disposed || this.timer !== null || this.batch.length === 0) return
    this.timer = this.setTimer(() => {
      this.timer = null
      void this.flush()
    }, this.debounceMs)
  }

  resolveBatchSession(entries) {
    let common = null
    for (const entry of entries) {
      let sessionId = entry.sessionId
      if (sessionId === null && entry.resolve && this.resolveSession !== null) {
        try {
          const resolved = this.resolveSession()
          if (nonEmptyString(resolved)) sessionId = resolved
        } catch {}
      }
      if (!nonEmptyString(sessionId)) return null
      if (common === null) common = sessionId
      else if (common !== sessionId) return null
    }
    return common
  }

  async flush() {
    if (this.timer !== null) {
      this.clearTimer(this.timer)
      this.timer = null
    }
    if (this.disposed || this.batch.length === 0) return
    const entries = this.batch
    this.batch = []
    const sessionId = this.resolveBatchSession(entries)
    await this.send(sessionId)
  }

  async send(sessionId) {
    if (this.fetchImpl === null) return
    const gateway = resolvePushGateway(this.dshHome)
    if (gateway === null) return
    const copy = COPY[resolveLanguage(this.env, this.dshHome)]
    const payload = {
      title: copy.title,
      body: copy.body,
      tag: PUSH_TAG,
      url: sessionId === null
        ? '/'
        : `/?session=${encodeURIComponent(sessionId)}${NOTIFICATION_HASH}`,
    }
    if (sessionId !== null) payload.sessionId = sessionId
    const options = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
    try {
      if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
        options.signal = AbortSignal.timeout(5000)
      }
    } catch {}
    try {
      const response = await this.fetchImpl(`http://127.0.0.1:${gateway.port}/pwa/push/send`, options)
      if (!response || response.ok !== true) {
        this.report('warn', { event: 'notification', result: 'failed' })
        return
      }
      const value = await response.json().catch(() => null)
      const sent = Number(value && typeof value === 'object' ? value.sent : 0)
      if (Number.isFinite(sent) && sent > 0) {
        this.report('info', { event: 'notification', result: 'sent' })
      } else {
        this.report('info', { event: 'notification', result: 'no_subscribers' })
      }
    } catch {
      this.report('warn', { event: 'notification', result: 'failed' })
    }
  }

  dispose() {
    this.disposed = true
    if (this.timer !== null) {
      this.clearTimer(this.timer)
      this.timer = null
    }
    this.batch = []
    this.notified.clear()
  }
}
