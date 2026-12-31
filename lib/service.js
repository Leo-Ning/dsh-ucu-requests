/** Host service exposed as the owner-only `ucuRequests` Remote namespace. */
export function createUcuRequestsService({
  supervisor,
  hub,
  coordinator = null,
  screenshots = null,
  preferences = null,
  logger,
}) {
  return {
    async *watch(signal) {
      yield* hub.subscribe(signal)
    },
    async retryConnection() {
      const accepted = supervisor.retryNow()
      logger?.info({ event: 'retry_connection', result: accepted ? 'accepted' : 'ignored' })
      return { accepted }
    },
    async submitAnswer(requestId, revision, action, password) {
      if (coordinator === null) return { accepted: false, code: 'internal' }
      try {
        return await coordinator.submitAnswer({ requestId, revision, action, password })
      } catch {
        logger?.error({ event: 'answer.internal_error' })
        return { accepted: false, code: 'internal' }
      }
    },
    async requestScreenshot(requestId, revision) {
      if (screenshots === null) return { ok: false, code: 'internal' }
      try {
        return await screenshots.requestScreenshot(requestId, revision)
      } catch {
        logger?.error({ event: 'screenshot.internal_error' })
        return { ok: false, code: 'internal' }
      }
    },
    async getPreferences() {
      if (preferences === null) return { onlyDshRequests: false }
      try {
        const value = preferences.getPreferences()
        return { onlyDshRequests: value?.onlyDshRequests === true }
      } catch {
        return { onlyDshRequests: false }
      }
    },
    async setOnlyDshRequests(enabled) {
      if (preferences === null) return { accepted: false, code: 'internal' }
      try {
        return await preferences.setOnlyDshRequests(enabled)
      } catch {
        logger?.error({ event: 'preferences.internal_error' })
        return { accepted: false, code: 'internal' }
      }
    },
  }
}
