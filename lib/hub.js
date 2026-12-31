import { randomUUID } from 'node:crypto'

/**
 * Owner-only state stream fan-out. Every subscriber has a bounded queue with
 * per-request coalescing; the UCU reader is never blocked by a slow Client.
 */
export class UcuStateHub {
  constructor({
    store,
    supervisor,
    hostInstanceId = randomUUID(),
    maxQueuedFrames = 128,
    now = () => new Date().toISOString(),
    getReadOnly = () => false,
  }) {
    this.store = store
    this.supervisor = supervisor
    this.hostInstanceId = hostInstanceId
    this.maxQueuedFrames = maxQueuedFrames
    this.now = now
    this.getReadOnly = getReadOnly
    const status = supervisor.getStatus()
    this.connection = status.connection
    this.lastErrorCode = status.lastErrorCode
    this.subscribers = new Set()
    this.disposed = false

    this.onStoreSnapshot = () => this.publishSnapshot()
    this.onStoreUpsert = (view) => this.publishUpsert(view)
    this.onStoreRemove = (change) => this.publishRemove(change)
    this.onStatus = (next) => {
      this.connection = next.connection
      this.lastErrorCode = next.lastErrorCode
      this.publishStatus()
    }
    store.on('snapshot', this.onStoreSnapshot)
    store.on('upsert', this.onStoreUpsert)
    store.on('remove', this.onStoreRemove)
    supervisor.on('status', this.onStatus)
  }

  header() {
    return { hostInstanceId: this.hostInstanceId, serverTime: this.now() }
  }

  snapshotFrame() {
    return {
      type: 'snapshot',
      ...this.header(),
      connection: this.connection,
      readOnly: this.getReadOnly() === true,
      requests: this.store.getViews(),
    }
  }

  statusFrame() {
    const frame = {
      type: 'status',
      ...this.header(),
      connection: this.connection,
      readOnly: this.getReadOnly() === true,
    }
    if (this.lastErrorCode !== undefined) frame.lastErrorCode = this.lastErrorCode
    return frame
  }

  upsertFrame(view) {
    return { type: 'upsert', ...this.header(), request: view }
  }

  removeFrame(change) {
    return {
      type: 'remove',
      ...this.header(),
      requestId: change.requestId,
      revision: change.revision,
    }
  }

  autoFrame(auto) {
    const frame = {
      type: 'auto',
      ...this.header(),
      title: auto.title,
      rule: auto.rule,
    }
    if (auto.at !== undefined) frame.at = auto.at
    if (Array.isArray(auto.origin?.chain) && auto.origin.chain.length > 0) {
      frame.originChain = auto.origin.chain.map((entry) => ({ ...entry }))
    }
    return frame
  }

  publish(frame) {
    for (const sub of [...this.subscribers]) this.enqueue(sub, frame)
  }

  publishSnapshot() {
    this.publish(this.snapshotFrame())
  }

  publishStatus() {
    this.publish(this.statusFrame())
  }

  publishUpsert(view) {
    this.publish(this.upsertFrame(view))
  }

  publishRemove(change) {
    this.publish(this.removeFrame(change))
  }

  publishAuto(auto) {
    this.publish(this.autoFrame(auto))
  }

  enqueue(sub, frame) {
    if (sub.closed || this.disposed) return
    if (frame.type === 'snapshot') {
      sub.queue = [frame]
    } else if (frame.type === 'status') {
      sub.queue = sub.queue.filter((queued) => queued.type !== 'status')
      sub.queue.push(frame)
    } else if (frame.type === 'upsert' || frame.type === 'remove') {
      const requestId = frame.type === 'upsert' ? frame.request.requestId : frame.requestId
      sub.queue = sub.queue.filter((queued) => {
        if (queued.type === 'upsert') return queued.request.requestId !== requestId
        if (queued.type === 'remove') return queued.requestId !== requestId
        return true
      })
      sub.queue.push(frame)
    } else {
      sub.queue.push(frame)
    }
    if (sub.queue.length > this.maxQueuedFrames) {
      sub.queue = [this.snapshotFrame()]
    }
    if (sub.waiter !== null) {
      const wake = sub.waiter
      sub.waiter = null
      wake()
    }
  }

  wake(sub) {
    if (sub.waiter !== null) {
      const wake = sub.waiter
      sub.waiter = null
      wake()
    }
  }

  async take(sub, signal) {
    while (true) {
      if (sub.closed || this.disposed || signal?.aborted === true) return null
      if (sub.queue.length > 0) return sub.queue.shift()
      await new Promise((resolve) => {
        const onAbort = () => wake()
        const wake = () => {
          if (sub.waiter === wake) sub.waiter = null
          signal?.removeEventListener('abort', onAbort)
          resolve()
        }
        sub.waiter = wake
        signal?.addEventListener('abort', onAbort, { once: true })
      })
    }
  }

  async *subscribe(signal) {
    if (this.disposed) return
    const sub = { queue: [], waiter: null, closed: false }
    this.subscribers.add(sub)
    this.enqueue(sub, this.snapshotFrame())
    try {
      while (true) {
        const frame = await this.take(sub, signal)
        if (frame === null) break
        yield frame
      }
    } finally {
      sub.closed = true
      this.subscribers.delete(sub)
      this.wake(sub)
    }
  }

  getWatcherCount() {
    return this.subscribers.size
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.store.removeListener('snapshot', this.onStoreSnapshot)
    this.store.removeListener('upsert', this.onStoreUpsert)
    this.store.removeListener('remove', this.onStoreRemove)
    this.supervisor.removeListener('status', this.onStatus)
    for (const sub of this.subscribers) {
      sub.closed = true
      this.wake(sub)
    }
    this.subscribers.clear()
  }
}
