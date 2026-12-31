import { spawn as spawnChild } from 'node:child_process'
import { EventEmitter } from 'node:events'

/**
 * Owns the `ucu requests` child lifecycle: argv-only spawn, bounded stdout lines,
 * continuous stderr drain, backoff reconnect and graceful shutdown.
 */
export class UcuProcessSupervisor extends EventEmitter {
  constructor({
    resolvePath,
    args,
    reconnectInitialMs = 1000,
    reconnectMaxMs = 30000,
    jitterRatio = 0.2,
    maxLineBytes = 4 * 1024 * 1024,
    stopGraceMs = 2000,
    stopTermMs = 500,
    random = Math.random,
    spawn = spawnChild,
    env = process.env,
    now = () => Date.now(),
    setTimer = setTimeout,
    clearTimer = clearTimeout,
    logger = null,
  }) {
    super()
    this.resolvePath = resolvePath
    this.args = [...args]
    this.reconnectInitialMs = reconnectInitialMs
    this.reconnectMaxMs = reconnectMaxMs
    this.jitterRatio = jitterRatio
    this.maxLineBytes = maxLineBytes
    this.stopGraceMs = stopGraceMs
    this.stopTermMs = stopTermMs
    this.random = random
    this.spawn = spawn
    this.env = env
    this.now = now
    this.setTimer = setTimer
    this.clearTimer = clearTimer
    this.logger = logger

    this.connection = 'starting'
    this.generation = 0
    this.child = null
    this.childAlive = false
    this.resolvedPath = null
    this.lastErrorCode = null
    this.lastReconnectAt = null
    this.reconnectCount = 0
    this.backoffAttempt = 0
    this.reconnectTimer = null
    this.killTimer = null
    this.commandId = 0
    this.lineBuffer = Buffer.alloc(0)
    this.pendingFailureCode = null
    this.stopping = false
    this.started = false
    this.everSpawned = false
    this.everConnected = false
    this.stderrBytes = 0
    this.lineTooLongCount = 0
  }

  getStatus() {
    return {
      connection: this.connection,
      ...(this.lastErrorCode === null ? {} : { lastErrorCode: this.lastErrorCode }),
      generation: this.generation,
      childAlive: this.childAlive,
      reconnectCount: this.reconnectCount,
      at: new Date(this.now()).toISOString(),
    }
  }

  getDiagnostic() {
    return {
      connection: this.connection,
      resolvedPath: this.resolvedPath,
      lastErrorCode: this.lastErrorCode,
      lastReconnectAt: this.lastReconnectAt,
      childAlive: this.childAlive,
      generation: this.generation,
      reconnectCount: this.reconnectCount,
      stderrBytes: this.stderrBytes,
      lineTooLongCount: this.lineTooLongCount,
      stopping: this.stopping,
    }
  }

  emitStatus() {
    this.emit('status', this.getStatus())
  }

  log(level, fields) {
    try {
      this.logger?.[level]?.(fields)
    } catch {}
  }

  start() {
    if (this.started || this.stopping) return
    this.started = true
    this.spawnAttempt()
  }

  /** Cancel a pending backoff and try to start a fresh child immediately. */
  retryNow() {
    if (this.stopping) return false
    if (this.childAlive) return false
    if (this.reconnectTimer !== null) {
      this.clearTimer(this.reconnectTimer)
      this.reconnectTimer = null
    }
    this.backoffAttempt = 0
    this.started = true
    if (this.everSpawned) this.connection = 'reconnecting'
    else this.connection = 'starting'
    this.spawnAttempt()
    return true
  }

  markConnected(generation) {
    if (generation !== this.generation || !this.childAlive) return false
    if (this.connection === 'connected') return true
    this.connection = 'connected'
    this.lastErrorCode = null
    this.backoffAttempt = 0
    this.everConnected = true
    this.log('info', {
      event: 'connection',
      connection: 'connected',
      generation,
      reconnectCount: this.reconnectCount,
    })
    this.emitStatus()
    return true
  }

  spawnAttempt() {
    if (this.stopping) return
    if (!this.everSpawned && this.connection !== 'starting') this.connection = 'starting'

    let resolved = null
    try {
      resolved = this.resolvePath()
    } catch {
      resolved = null
    }
    if (typeof resolved !== 'string' || resolved.length === 0) {
      // The UCU binary may be installed later: keep the documented bounded
      // backoff instead of giving up permanently or forking rapidly.
      this.connection = 'reconnecting'
      this.lastErrorCode = 'ucu_not_found'
      this.lastReconnectAt = new Date(this.now()).toISOString()
      this.emitStatus()
      this.log('warn', {
        event: 'connection',
        connection: 'reconnecting',
        code: 'ucu_not_found',
        reconnectCount: this.reconnectCount,
      })
      this.scheduleReconnect()
      return
    }
    this.resolvedPath = resolved
    this.everSpawned = true

    const generation = ++this.generation
    this.commandId = 0
    this.lineBuffer = Buffer.alloc(0)
    this.pendingFailureCode = null

    let child
    try {
      child = this.spawn(resolved, this.args, {
        stdio: ['pipe', 'pipe', 'pipe'],
        shell: false,
        env: this.env,
      })
    } catch {
      this.connection = 'reconnecting'
      this.lastErrorCode = 'spawn_failed'
      this.lastReconnectAt = new Date(this.now()).toISOString()
      this.child = null
      this.childAlive = false
      this.emitStatus()
      this.log('error', {
        event: 'connection',
        connection: 'reconnecting',
        code: 'spawn_failed',
        reconnectCount: this.reconnectCount,
      })
      this.scheduleReconnect()
      return
    }

    this.child = child
    this.childAlive = true
    let finished = false
    let spawned = false

    const finish = (info) => {
      if (finished) return
      finished = true
      if (generation !== this.generation) return
      this.handleChildGone(generation, info)
    }

    child.stdout?.on('data', (chunk) => {
      if (finished || generation !== this.generation) return
      this.onStdoutData(generation, chunk)
    })
    child.stdout?.on('end', () => {
      if (finished || !spawned || generation !== this.generation || this.stopping) return
      this.failChild(generation, 'stdout_eof')
    })
    child.stderr?.on('data', (chunk) => {
      if (finished || generation !== this.generation) return
      const bytes = Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(String(chunk))
      this.stderrBytes += bytes
      this.emit('stderr', { generation, bytes })
    })
    child.stdin?.on('error', () => {
      if (finished || generation !== this.generation || this.stopping) return
      this.failChild(generation, 'stdin_error')
    })
    child.on('error', (error) => {
      if (generation !== this.generation) return
      const code = error && typeof error === 'object' ? error.code : undefined
      const errorCode = code === 'ENOENT' ? 'ucu_not_found' : 'spawn_failed'
      finish({ errorCode })
    })
    child.on('close', (code, signal) => {
      if (generation !== this.generation) return
      finish({
        code: typeof code === 'number' ? code : null,
        signal: typeof signal === 'string' ? signal : null,
        intentional: this.stopping,
        reason: this.pendingFailureCode,
      })
    })
    child.on('spawn', () => {
      if (finished || generation !== this.generation) return
      spawned = true
      this.emit('spawned', { generation, pid: child.pid ?? null })
    })

    this.emitStatus()
    this.log('info', {
      event: 'connection',
      connection: this.connection,
      generation,
      childAlive: true,
    })
  }

  handleChildGone(generation, info) {
    if (generation !== this.generation) return
    this.clearKillTimer()
    this.child = null
    this.childAlive = false
    this.lineBuffer = Buffer.alloc(0)
    this.emit('exited', {
      generation,
      code: info.code ?? null,
      signal: info.signal ?? null,
      intentional: Boolean(info.intentional),
      reason: info.reason ?? info.errorCode ?? null,
    })
    if (this.stopping || info.intentional) return
    this.connection = 'reconnecting'
    this.lastErrorCode = info.reason ?? info.errorCode ?? 'process_exited'
    this.lastReconnectAt = new Date(this.now()).toISOString()
    this.emitStatus()
    this.log('warn', {
      event: 'connection',
      connection: 'reconnecting',
      code: this.lastErrorCode,
      reconnectCount: this.reconnectCount,
      generation,
    })
    this.scheduleReconnect()
  }

  scheduleReconnect() {
    if (this.stopping || this.reconnectTimer !== null) return
    const base = Math.min(
      this.reconnectMaxMs,
      this.reconnectInitialMs * 2 ** Math.min(this.backoffAttempt, 30),
    )
    this.backoffAttempt += 1
    const factor = 1 + (this.random() * 2 - 1) * this.jitterRatio
    const delay = Math.max(0, Math.round(base * factor))
    this.reconnectCount += 1
    this.log('info', {
      event: 'reconnect_scheduled',
      reconnectCount: this.reconnectCount,
      reconnectDelayMs: delay,
      durationMs: delay,
      generation: this.generation,
    })
    this.reconnectTimer = this.setTimer(() => {
      this.reconnectTimer = null
      if (!this.stopping) this.spawnAttempt()
    }, delay)
    this.reconnectTimer?.unref?.()
  }

  onStdoutData(generation, chunk) {
    if (generation !== this.generation || !this.childAlive || this.pendingFailureCode !== null) return
    const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk))
    if (data.length === 0) return
    this.lineBuffer = this.lineBuffer.length === 0 ? data : Buffer.concat([this.lineBuffer, data])
    let start = 0
    while (true) {
      const newline = this.lineBuffer.indexOf(0x0a, start)
      if (newline === -1) break
      let lineBytes = this.lineBuffer.subarray(start, newline)
      if (lineBytes.length > 0 && lineBytes[lineBytes.length - 1] === 0x0d) {
        lineBytes = lineBytes.subarray(0, lineBytes.length - 1)
      }
      if (lineBytes.length > this.maxLineBytes) {
        this.handleLineTooLong(generation)
        return
      }
      this.emit('line', { generation, line: lineBytes.toString('utf8') })
      start = newline + 1
    }
    if (start > 0) this.lineBuffer = this.lineBuffer.subarray(start)
    if (this.lineBuffer.length > this.maxLineBytes) this.handleLineTooLong(generation)
  }

  handleLineTooLong(generation) {
    if (this.pendingFailureCode !== null || generation !== this.generation) return
    this.lineTooLongCount += 1
    this.pendingFailureCode = 'line_too_long'
    this.lineBuffer = Buffer.alloc(0)
    this.emit('protocolError', { generation, code: 'line_too_long' })
    this.log('warn', { event: 'protocol_error', code: 'line_too_long', generation })
    this.killCurrentChild(generation)
  }

  failChild(generation, code) {
    if (generation !== this.generation || this.stopping || this.pendingFailureCode !== null) return
    this.pendingFailureCode = code
    this.log('warn', { event: 'protocol_error', code, generation })
    this.killCurrentChild(generation)
  }

  killCurrentChild(generation) {
    if (generation !== this.generation) return
    const child = this.child
    if (!child) return
    try {
      child.kill('SIGTERM')
    } catch {}
    if (this.killTimer === null) {
      this.killTimer = this.setTimer(() => {
        this.killTimer = null
        if (generation !== this.generation || !this.childAlive) return
        try {
          this.child?.kill('SIGKILL')
        } catch {}
      }, this.stopTermMs)
      this.killTimer?.unref?.()
    }
  }

  clearKillTimer() {
    if (this.killTimer !== null) {
      this.clearTimer(this.killTimer)
      this.killTimer = null
    }
  }

  nextCommandId() {
    if (!this.childAlive) {
      const error = new Error('UCU child process is not connected')
      error.code = 'not_connected'
      throw error
    }
    return ++this.commandId
  }

  /**
   * Write one JSON command line to UCU stdin. Command ids are per child generation.
   * Write failures are never retried; the child is torn down for reconnect instead.
   */
  sendCommand(command) {
    if (!this.child || !this.childAlive || !this.child.stdin || this.child.stdin.destroyed) {
      const error = new Error('UCU child process is not connected')
      error.code = 'not_connected'
      throw error
    }
    const generation = this.generation
    const id = this.nextCommandId()
    const { id: _ignoredCallerId, ...rest } = command ?? {}
    const line = JSON.stringify({ ...rest, id }) + '\n'
    try {
      const writable = this.child.stdin.write(line, (error) => {
        if (error && !this.stopping) this.failChild(generation, 'stdin_write_error')
      })
      // Stdin backpressure is not a write failure; the line is already queued to the child.
      return { id, writable: writable !== false }
    } catch {
      this.failChild(generation, 'stdin_write_error')
      const error = new Error('UCU stdin write failed')
      error.code = 'write_failed'
      throw error
    }
  }

  async stop() {
    if (this.stopping) return
    this.stopping = true
    this.clearKillTimer()
    if (this.reconnectTimer !== null) {
      this.clearTimer(this.reconnectTimer)
      this.reconnectTimer = null
    }
    const child = this.child
    if (!child || !this.childAlive) return

    const waitClose = (ms) => new Promise((resolve) => {
      let done = false
      const finish = () => {
        if (done) return
        done = true
        this.clearTimer(timer)
        child.removeListener('close', finish)
        child.removeListener('error', finish)
        resolve()
      }
      const timer = this.setTimer(finish, ms)
      child.once('close', finish)
      child.once('error', finish)
    })

    try {
      child.stdin?.end()
    } catch {}
    if (this.childAlive) await waitClose(this.stopGraceMs)
    if (this.childAlive) {
      try {
        child.kill('SIGTERM')
      } catch {}
      await waitClose(this.stopTermMs)
    }
    if (this.childAlive) {
      try {
        child.kill('SIGKILL')
      } catch {}
      await waitClose(this.stopTermMs)
    }
  }
}
