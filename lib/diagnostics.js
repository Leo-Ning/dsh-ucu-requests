/** Sanitized diagnostics facade: status, counters, no request content or secrets. */
export class UcuDiagnostics {
  constructor({ supervisor, codec, store, hub, screenshots = null, answerPolicy = () => null, now = () => Date.now() }) {
    this.supervisor = supervisor
    this.codec = codec
    this.store = store
    this.hub = hub
    this.screenshots = screenshots
    this.answerPolicy = answerPolicy
    this.now = now
    this.startedAt = new Date(now()).toISOString()
  }

  snapshot() {
    const sup = this.supervisor.getDiagnostic()
    const codec = this.codec.getStats()
    let policy = null
    try {
      policy = this.answerPolicy()
    } catch {}
    const shot = this.screenshots?.getStats?.() ?? { pending: 0, requested: 0, delivered: 0, failed: 0 }
    return {
      connection: sup.connection,
      ucuPath: sup.resolvedPath ?? null,
      lastErrorCode: sup.lastErrorCode ?? null,
      lastReconnectAt: sup.lastReconnectAt ?? null,
      childAlive: sup.childAlive,
      generation: sup.generation,
      reconnectCount: sup.reconnectCount,
      stderrBytes: sup.stderrBytes,
      lineTooLongCount: sup.lineTooLongCount,
      parseErrorCount: codec.malformedLines + codec.invalidEvents,
      malformedLineCount: codec.malformedLines,
      invalidEventCount: codec.invalidEvents,
      invalidRequestCount: codec.invalidRequests,
      unknownEventCount: codec.unknownEvents,
      replyEventCount: codec.replies,
      autoEventCount: codec.autoEvents,
      pendingCount: this.store.getPendingCount(),
      hiddenCount: this.store.getHiddenCount(),
      terminalCount: this.store.getTerminalCount(),
      watcherCount: this.hub.getWatcherCount(),
      screenshotPending: shot.pending,
      screenshotRequested: shot.requested,
      screenshotDelivered: shot.delivered,
      screenshotFailed: shot.failed,
      answersAllowed: policy?.allowed === true,
      answerTransportReason: typeof policy?.reason === 'string' ? policy.reason : null,
      readOnly: policy === null ? true : policy?.readOnly === true,
      startedAt: this.startedAt,
      updatedAt: new Date(this.now()).toISOString(),
    }
  }
}
