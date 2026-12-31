/** Wires supervisor stdout lines to the codec, request store and state stream. */
export class UcuBridge {
  constructor({ supervisor, codec, store, hub, logger, coordinator = null, wake = null, screenshots = null, notifier = null }) {
    this.supervisor = supervisor
    this.codec = codec
    this.store = store
    this.hub = hub
    this.logger = logger
    this.coordinator = coordinator
    this.wake = wake
    this.screenshots = screenshots
    this.notifier = notifier
    this.onLine = ({ generation, line }) => this.handleLine(generation, line)
    this.onProtocolError = ({ generation, code }) => {
      this.logger?.warn({ event: 'protocol_error', code, generation })
    }
    this.onStatus = (status) => {
      if (status.connection !== 'connected') this.store.clearAnswerLocks()
      this.screenshots?.handleStatus(status)
    }
    this.started = false
  }

  start() {
    if (this.started) return
    this.started = true
    this.supervisor.on('line', this.onLine)
    this.supervisor.on('protocolError', this.onProtocolError)
    this.supervisor.on('status', this.onStatus)
    this.supervisor.start()
  }

  handleLine(generation, line) {
    if (generation !== this.supervisor.generation) return
    const event = this.codec.decodeLine(line)
    if (event === null) return
    switch (event.type) {
      case 'snapshot': {
        // Mark connected before applying the snapshot so the broadcast snapshot
        // frame reports the connected state.
        this.supervisor.markConnected(generation)
        this.store.applySnapshot(event.requests)
        this.notifier?.observeMany(this.store.getViews())
        this.logger?.info({
          event: 'snapshot',
          generation,
          lineCount: event.requests.length,
          pendingCount: this.store.getPendingCount(),
        })
        break
      }
      case 'request.opened': {
        const view = this.store.applyOpened(event.request)
        if (view !== null) {
          this.notifier?.observe(view)
          this.logger?.info({
            event: 'request.opened',
            requestId: event.request.id,
            source: event.request.source,
            kind: event.request.kind,
          })
        }
        break
      }
      case 'request.updated': {
        const view = this.store.applyUpdated(event.request)
        if (view !== null) {
          this.notifier?.observe(view)
          this.logger?.info({
            event: 'request.updated',
            requestId: event.request.id,
            source: event.request.source,
            kind: event.request.kind,
          })
        }
        break
      }
      case 'request.closed': {
        const view = this.store.applyClosed(event)
        this.notifier?.forget(event.id)
        if (view !== null) {
          this.logger?.info({
            event: 'request.closed',
            requestId: event.id,
            result: event.reason,
          })
          if (this.wake !== null) {
            const routing = view.routing
            this.wake.handleClosed({
              requestId: event.id,
              sessionId: routing?.scope === 'dsh_session' ? routing.sessionId : undefined,
              reason: view.terminal?.reason ?? event.reason,
              action: view.terminal?.action,
              callWaiting: view.terminal?.callWaiting,
            })
          }
        }
        break
      }
      case 'request.auto': {
        // P1 notification data shape only: not a pending request, never queued.
        const env = event.origin?.env ?? {}
        const dshOrigin = Boolean(env.DSH_SESSION_ID || env.DSH_UCU_ORIGIN)
        if (!this.store.onlyDshRequests || dshOrigin) {
          this.hub.publishAuto(event)
          this.logger?.info({ event: 'request.auto', generation })
        }
        break
      }
      case 'reply': {
        if (this.screenshots !== null) {
          this.screenshots.handleReply(event.reply, generation)
        }
        if (this.coordinator !== null) {
          this.coordinator.handleReply(event.reply, generation)
        }
        break
      }
      default:
        break
    }
  }

  dispose() {
    if (!this.started) return
    this.started = false
    this.supervisor.removeListener('line', this.onLine)
    this.supervisor.removeListener('protocolError', this.onProtocolError)
    this.supervisor.removeListener('status', this.onStatus)
  }
}
