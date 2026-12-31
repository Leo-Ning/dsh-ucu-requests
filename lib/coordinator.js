/**
 * Coordinates ordinary (non-password) answers: validates through the store,
 * writes exactly one UCU command and applies replies only to the matching
 * child generation + command id. Never retries or resends.
 */
export class UcuAnswerCoordinator {
  constructor({
    store,
    supervisor,
    logger = null,
    now = () => Date.now(),
    busyCooldownMs = 10000,
    answerAllowed = () => false,
    maxPasswordLength = 4096,
  }) {
    this.store = store
    this.supervisor = supervisor
    this.logger = logger
    this.now = now
    this.busyCooldownMs = busyCooldownMs
    this.answerAllowed = answerAllowed
    this.maxPasswordLength = maxPasswordLength
  }

  async submitAnswer({ requestId, revision, action, password }) {
    const status = this.supervisor.getStatus()
    if (status.connection !== 'connected' || status.childAlive !== true) {
      return { accepted: false, code: 'not_connected' }
    }
    if (this.answerAllowed() !== true) {
      this.logger?.info({ event: 'answer.rejected', requestId, code: 'insecure_transport' })
      return { accepted: false, code: 'insecure_transport' }
    }
    const begin = this.store.beginSubmit({
      requestId,
      revision,
      actionId: action,
      password,
      maxPasswordLength: this.maxPasswordLength,
      now: this.now(),
    })
    if (!begin.ok) {
      if (begin.code === 'stale_revision') this.store.republish(requestId)
      this.logger?.info({ event: 'answer.rejected', requestId, code: begin.code })
      return { accepted: false, code: begin.code }
    }
    const generation = this.supervisor.generation
    try {
      const answer = { id: requestId, action }
      if (begin.action.password === true) answer.password = password
      const sent = this.supervisor.sendCommand({ answer })
      this.store.attachAttempt(requestId, {
        commandId: sent.id,
        actionId: action,
        revision,
        childGeneration: generation,
        startedAt: this.now(),
      })
      this.logger?.info({ event: 'answer.accepted', requestId, actionId: action, generation })
      return { accepted: true, attemptId: `${generation}:${String(sent.id)}` }
    } catch (error) {
      const code = error?.code === 'not_connected' || error?.code === 'write_failed'
        ? 'not_connected'
        : 'internal'
      this.store.failSubmit(requestId, { code: 'not_connected', at: this.now() })
      this.logger?.warn({ event: 'answer.write_failed', requestId, code })
      return { accepted: false, code }
    }
  }

  handleReply(reply, generation) {
    const result = this.store.applyReply({
      reply,
      generation,
      now: this.now(),
      busyCooldownMs: this.busyCooldownMs,
    })
    if (!result.applied) return result
    this.logger?.info({
      event: 'reply',
      requestId: result.requestId,
      result: reply.ok === true ? 'ok' : (result.outcome ?? 'error'),
    })
    if (result.restartConnection === true) {
      try {
        this.supervisor.failChild(generation, 'reply_unavailable')
      } catch {}
    }
    return result
  }
}
