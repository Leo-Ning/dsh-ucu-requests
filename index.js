import { randomUUID } from 'node:crypto'
import { Config, UCU_REQUEST_ARGS, normalizeConfig, resolveUcuPath } from './lib/config.js'
import { UcuProtocolCodec } from './lib/codec.js'
import { UcuRequestStore } from './lib/store.js'
import { UcuProcessSupervisor } from './lib/supervisor.js'
import { UcuStateHub } from './lib/hub.js'
import { UcuLogger } from './lib/logger.js'
import { UcuDiagnostics } from './lib/diagnostics.js'
import { UcuBridge } from './lib/bridge.js'
import { createUcuRequestsService } from './lib/service.js'
import { UcuAnswerCoordinator } from './lib/coordinator.js'
import { evaluateAnswerTransport } from './lib/transport.js'
import { UcuWakeCoordinator } from './lib/wake.js'
import { UcuScreenshotService } from './lib/screenshots.js'
import { UcuPreferences } from './lib/preferences.js'
import { UcuPushNotifier } from './lib/notifications.js'
import { UcuMcpSessionTracker } from './lib/session-attribution.js'

export const name = 'ucu-requests'
export { Config }

/**
 * Host entry: UCU bridge with ordinary/password answer submission, host-side
 * transport policy and fixed-message auto-wake for known DSH sessions.
 */
export function apply(ctx, rawConfig) {
  const config = normalizeConfig(rawConfig)
  const readService = (name) => {
    try {
      return typeof ctx.get === 'function' ? ctx.get(name) : ctx[name]
    } catch {
      return undefined
    }
  }
  const evaluateTransport = () => evaluateAnswerTransport({
    webServer: readService('webServer'),
    connection: readService('connection'),
  })
  const logger = new UcuLogger()
  const sessionTracker = new UcuMcpSessionTracker()
  let disposeSessionEvents = null
  if (typeof ctx.on === 'function') {
    try {
      disposeSessionEvents = ctx.on('session/event', (session, event) => {
        sessionTracker.handleSessionEvent(session, event)
      }, { global: true })
    } catch {
      disposeSessionEvents = null
    }
  }
  const supervisor = new UcuProcessSupervisor({
    resolvePath: () => resolveUcuPath(config, process.env),
    args: UCU_REQUEST_ARGS,
    reconnectInitialMs: config.reconnectInitialMs,
    reconnectMaxMs: config.reconnectMaxMs,
    // Screenshot replies travel on stdout as one base64 PNG line; keep the
    // effective line cap large enough for the configured decoded PNG cap.
    maxLineBytes: Math.max(
      config.maxEventLineBytes,
      Math.ceil((config.maxScreenshotBytes * 4) / 3) + 65536,
    ),
    logger,
  })
  const codec = new UcuProtocolCodec()
  const store = new UcuRequestStore({
    onlyDshRequests: config.onlyDshRequests,
    terminalRetentionMs: config.terminalRetentionMs,
    terminalMaxEntries: config.terminalMaxEntries,
    resolveOwnerSession: () => sessionTracker.resolveSession(),
  })
  const hub = new UcuStateHub({
    store,
    supervisor,
    hostInstanceId: randomUUID(),
    getReadOnly: () => evaluateTransport().readOnly,
  })
  const screenshots = new UcuScreenshotService({
    supervisor,
    store,
    logger,
    timeoutMs: config.screenshotTimeoutMs,
    maxBytes: config.maxScreenshotBytes,
  })
  const diagnostics = new UcuDiagnostics({
    supervisor, codec, store, hub, screenshots, answerPolicy: evaluateTransport,
  })
  const coordinator = new UcuAnswerCoordinator({
    store,
    supervisor,
    logger,
    answerAllowed: () => evaluateTransport().allowed,
    maxPasswordLength: config.maxPasswordLength,
  })
  const wake = new UcuWakeCoordinator({
    getAgent: (sessionId) => {
      const agents = readService('agents')
      return typeof agents?.get === 'function' ? agents.get(sessionId) : undefined
    },
    logger,
  })
  const notifier = new UcuPushNotifier({
    env: process.env,
    logger,
    resolveSession: () => sessionTracker.resolveSession(),
  })
  const bridge = new UcuBridge({ supervisor, codec, store, hub, logger, coordinator, wake, screenshots, notifier })
  const preferences = new UcuPreferences({
    store,
    // Resolve lazily: configEditor may activate after this row.
    configEditor: () => readService('configEditor'),
    logger,
  })
  const service = createUcuRequestsService({ supervisor, hub, coordinator, screenshots, preferences, logger })

  // The Gateway consumes this binding; non-owner Peers are denied before the service.
  Object.defineProperty(service, 'typertRemote', {
    value: { service, serviceKey: 'ucuRequests', namespace: 'ucuRequests' },
  })
  // Host-only diagnostic accessor for tests/diagnostics; not in the Typert manifest.
  Object.defineProperty(service, 'diagnostics', {
    value: () => diagnostics.snapshot(),
    enumerable: false,
  })

  ctx.provide('ucuRequests', service)
  ctx.effect(() => {
    bridge.start()
    return async () => {
      if (typeof disposeSessionEvents === 'function') disposeSessionEvents()
      bridge.dispose()
      notifier.dispose()
      sessionTracker.dispose()
      hub.dispose()
      wake.dispose()
      screenshots.dispose()
      store.dispose()
      await supervisor.stop()
    }
  }, 'ucu-requests: bridge lifecycle')
}
