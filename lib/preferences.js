/**
 * Owner-only plugin preference access. `onlyDshRequests` is persisted through
 * DSH's config editor when possible; otherwise the runtime filter still
 * applies and the result says it was not persisted.
 */
export class UcuPreferences {
  constructor({
    store,
    configEditor = null,
    logger = null,
    rowId = 'ucu-requests',
  }) {
    this.store = store
    this.configEditor = configEditor
    this.logger = logger
    this.rowId = rowId
    this.persisted = null
    this.persistedValue = null
    this.writeQueue = Promise.resolve()
  }

  getPreferences() {
    return { onlyDshRequests: this.store.onlyDshRequests === true }
  }

  async setOnlyDshRequests(enabled) {
    if (typeof enabled !== 'boolean') return { accepted: false, code: 'invalid' }
    const run = () => this.applyOnlyDshRequests(enabled)
    const task = this.writeQueue.then(run, run)
    this.writeQueue = task.then(() => undefined, () => undefined)
    return task
  }

  async applyOnlyDshRequests(enabled) {
    // After a successful write the running store may be replaced by a DSH
    // reload; use the value actually written instead of the old store's value.
    if (this.persisted === true && this.persistedValue === enabled) {
      return { accepted: true, onlyDshRequests: enabled, persisted: true }
    }
    let persisted = false
    let editor = this.configEditor
    if (typeof editor === 'function') {
      try {
        editor = editor()
      } catch {
        editor = null
      }
    }
    if (editor !== null && typeof editor === 'object'
      && typeof editor.entries === 'function' && typeof editor.editRow === 'function') {
      try {
        const entry = editor.entries().find((candidate) => candidate?.options?.id === this.rowId)
        if (entry !== undefined) {
          await editor.editRow(entry, (current) => ({
            ...(current && typeof current === 'object' ? current : {}),
            onlyDshRequests: enabled,
          }))
          persisted = true
        }
      } catch {
        persisted = false
      }
    }
    if (!persisted) {
      this.persisted = false
      if (this.store.disposed === true) {
        this.logPreference(false)
        return { accepted: false, code: 'unavailable' }
      }
      this.store.setOnlyDshRequests(enabled)
    } else {
      this.persisted = true
      this.persistedValue = enabled
    }
    this.logPreference(persisted)
    return { accepted: true, onlyDshRequests: enabled, persisted }
  }

  logPreference(persisted) {
    try {
      this.logger?.info({ event: 'preferences', result: persisted ? 'persisted' : 'runtime_only' })
    } catch {}
  }
}
