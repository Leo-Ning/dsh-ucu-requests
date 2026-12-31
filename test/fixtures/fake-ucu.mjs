#!/usr/bin/env node
// Test double for `ucu requests`: emits a scripted stdout event sequence and
// records stdin command lines when FAKE_UCU_COMMAND_LOG is set. Never touches UCU.
import { readFileSync, appendFileSync } from 'node:fs'

const scenarioPath = process.env.FAKE_UCU_SCENARIO
const commandLog = process.env.FAKE_UCU_COMMAND_LOG
const controlFile = process.env.FAKE_UCU_CONTROL_FILE

let scenario = {
  stderrBytes: 0,
  events: [{ afterMs: 0, event: { type: 'snapshot', requests: [] } }],
}
if (scenarioPath) {
  scenario = { stderrBytes: 0, ...JSON.parse(readFileSync(scenarioPath, 'utf8')) }
}

if (commandLog) appendFileSync(commandLog, '')

if (scenario.stderrBytes > 0) {
  try {
    process.stderr.write('e'.repeat(scenario.stderrBytes))
  } catch {}
}

if (scenario.ignoreSigterm === true) {
  process.on('SIGTERM', () => {})
}
if (scenario.closeStdoutAfterMs !== undefined) {
  setTimeout(() => {
    try {
      process.stdout.end()
    } catch {}
  }, scenario.closeStdoutAfterMs)
}

for (const step of scenario.events ?? []) {
  if (step.exitAfterMs !== undefined) {
    setTimeout(() => process.exit(step.exitCode ?? 0), step.afterMs ?? 0)
    continue
  }
  const write = () => {
    const line = step.raw !== undefined ? String(step.raw) : JSON.stringify(step.event)
    try {
      process.stdout.write(line + '\n')
    } catch {}
  }
  if (step.afterMs === undefined || step.afterMs <= 0) write()
  else setTimeout(write, step.afterMs)
}

if (scenario.exitAfterMs !== undefined) {
  setTimeout(() => process.exit(scenario.exitCode ?? 0), scenario.exitAfterMs)
}

// Optional test control channel: every appended JSON line in this file is
// emitted to stdout. Used by browser E2E scripts to inject UCU events on cue.
if (controlFile) {
  let offset = 0
  const timer = setInterval(() => {
    try {
      const content = readFileSync(controlFile, 'utf8')
      if (content.length <= offset) return
      const chunk = content.slice(offset)
      const lastNewline = chunk.lastIndexOf('\n')
      if (lastNewline === -1) return
      offset += lastNewline + 1
      for (const line of chunk.slice(0, lastNewline).split('\n')) {
        const trimmed = line.trim()
        if (trimmed.length === 0) continue
        let control
        try {
          control = JSON.parse(trimmed)
        } catch {
          continue
        }
        if (control !== null && typeof control === 'object' && typeof control.__fakeUcuExit === 'number') {
          process.exit(control.__fakeUcuExit)
        }
        try {
          process.stdout.write(trimmed + '\n')
        } catch {}
      }
    } catch {}
  }, 30)
  timer.unref?.()
}

let stdinBuffer = ''
let screenshotIndex = 0
const emit = (object) => {
  try {
    process.stdout.write(JSON.stringify(object) + '\n')
  } catch {}
}
process.stdin.setEncoding('utf8')
process.stdin.on('data', (chunk) => {
  stdinBuffer += chunk
  let index
  while ((index = stdinBuffer.indexOf('\n')) >= 0) {
    const line = stdinBuffer.slice(0, index).trim()
    stdinBuffer = stdinBuffer.slice(index + 1)
    if (line.length === 0) continue
    if (commandLog) {
      try {
        appendFileSync(commandLog, line + '\n')
      } catch {}
    }
    let command
    try {
      command = JSON.parse(line)
    } catch {
      command = null
    }
    if (scenario.onAnswer && typeof scenario.onAnswer === 'object') {
      if (command && command.answer && typeof command.answer.id === 'string') {
        const answer = scenario.onAnswer
        const action = typeof answer.action === 'string' ? answer.action : command.answer.action
        setTimeout(() => {
          emit({
            type: 'reply',
            id: command.id,
            ok: true,
            ...(typeof action === 'string' ? { action } : {}),
            ...(typeof answer.saveError === 'string' ? { saveError: answer.saveError } : {}),
            ...(typeof answer.notice === 'string' ? { notice: answer.notice } : {}),
          })
        }, answer.replyAfterMs ?? 50)
        setTimeout(() => {
          emit({
            type: 'request.closed',
            id: command.answer.id,
            reason: answer.reason ?? 'answered',
            ...(typeof action === 'string' ? { action } : {}),
            ...(typeof answer.saveError === 'string' ? { saveError: answer.saveError } : {}),
            callWaiting: false,
          })
        }, answer.closeAfterMs ?? 150)
      }
    }
    if (scenario.onScreenshot && typeof scenario.onScreenshot === 'object'
      && command && typeof command.screenshot === 'string') {
      const config = scenario.onScreenshot
      const sequence = Array.isArray(config.sequence) ? config.sequence : null
      const step = sequence !== null
        ? (sequence[Math.min(screenshotIndex, sequence.length - 1)] ?? {})
        : config
      screenshotIndex += 1
      setTimeout(() => {
        if (typeof step.error === 'string') {
          emit({ type: 'reply', id: command.id, error: step.error })
        } else {
          emit({
            type: 'reply',
            id: command.id,
            ok: true,
            ...(typeof step.png === 'string' ? { png: step.png } : {}),
          })
        }
      }, step.afterMs ?? 30)
    }
  }
})
process.stdin.on('end', () => {
  if (scenario.holdOnStdinEnd === true) return
  setTimeout(() => process.exit(0), 10)
})
process.stdin.resume()
