import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'

/** The only environment variable names requested from UCU. */
export const UCU_ENV_NAMES = Object.freeze(['DSH_SESSION_ID', 'DSH_UCU_ORIGIN'])

/** Fixed argv for the UCU bridge child process; never built from UCU output. */
export const UCU_REQUEST_ARGS = Object.freeze([
  'requests',
  '--env',
  UCU_ENV_NAMES[0],
  '--env',
  UCU_ENV_NAMES[1],
])

export const DEFAULT_UCU_APP_PATH = '/Applications/UCU.app/Contents/MacOS/ucu'

export const CONFIG_DEFAULTS = Object.freeze({
  ucuPath: '',
  onlyDshRequests: false,
  reconnectInitialMs: 1000,
  reconnectMaxMs: 30000,
  maxEventLineBytes: 4 * 1024 * 1024,
  terminalRetentionMs: 5 * 60 * 1000,
  terminalMaxEntries: 50,
  // Defensive cap for the password field only; UCU defines no maximum.
  maxPasswordLength: 4096,
  screenshotTimeoutMs: 15000,
  // Decoded PNG cap; the supervisor line cap is raised to fit its base64 form.
  maxScreenshotBytes: 2 * 1024 * 1024,
})

const KNOWN_KEYS = new Set(Object.keys(CONFIG_DEFAULTS))
const CONTROL_CHARS = /[\u0000\r\n]/

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
}

function addIssue(issues, message, field) {
  issues.push({ message, path: field === undefined ? [] : [field] })
}

function readInteger(issues, raw, field, min, max) {
  const value = raw[field]
  if (value === undefined) return CONFIG_DEFAULTS[field]
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    addIssue(issues, `${field} 必须是 ${min} 到 ${max} 之间的整数`, field)
    return CONFIG_DEFAULTS[field]
  }
  return value
}

/**
 * Validate and normalize the plugin's user config.
 * @param {unknown} raw raw config from the profile row.
 * @returns {{issues: Array<{message: string, path: Array<string>}>, value: typeof CONFIG_DEFAULTS}}
 */
export function validateConfig(raw) {
  const issues = []
  const input = raw === undefined || raw === null ? {} : raw
  if (!isPlainObject(input)) {
    addIssue(issues, '插件配置必须是一个对象')
    return { issues, value: { ...CONFIG_DEFAULTS } }
  }
  for (const key of Object.keys(input)) {
    if (!KNOWN_KEYS.has(key)) addIssue(issues, `未知配置项 ${key}`, key)
  }

  let ucuPath = CONFIG_DEFAULTS.ucuPath
  if (input.ucuPath !== undefined) {
    if (typeof input.ucuPath !== 'string') {
      addIssue(issues, 'ucuPath 必须是字符串', 'ucuPath')
    } else if (input.ucuPath.length > 0) {
      if (CONTROL_CHARS.test(input.ucuPath)) {
        addIssue(issues, 'ucuPath 不能包含控制字符', 'ucuPath')
      } else if (!isAbsolute(input.ucuPath)) {
        addIssue(issues, 'ucuPath 必须是绝对路径', 'ucuPath')
      } else {
        ucuPath = input.ucuPath
      }
    }
  }

  let onlyDshRequests = CONFIG_DEFAULTS.onlyDshRequests
  if (input.onlyDshRequests !== undefined) {
    if (typeof input.onlyDshRequests !== 'boolean') {
      addIssue(issues, 'onlyDshRequests 必须是布尔值', 'onlyDshRequests')
    } else {
      onlyDshRequests = input.onlyDshRequests
    }
  }

  const reconnectInitialMs = readInteger(issues, input, 'reconnectInitialMs', 10, 300000)
  const reconnectMaxMs = readInteger(issues, input, 'reconnectMaxMs', 10, 3600000)
  if (reconnectMaxMs < reconnectInitialMs) {
    addIssue(issues, 'reconnectMaxMs 不能小于 reconnectInitialMs', 'reconnectMaxMs')
  }
  const maxEventLineBytes = readInteger(issues, input, 'maxEventLineBytes', 1024, 64 * 1024 * 1024)
  const terminalRetentionMs = readInteger(issues, input, 'terminalRetentionMs', 0, 24 * 60 * 60 * 1000)
  const terminalMaxEntries = readInteger(issues, input, 'terminalMaxEntries', 0, 10000)
  const maxPasswordLength = readInteger(issues, input, 'maxPasswordLength', 1, 65536)
  const screenshotTimeoutMs = readInteger(issues, input, 'screenshotTimeoutMs', 100, 120000)
  const maxScreenshotBytes = readInteger(issues, input, 'maxScreenshotBytes', 1024, 16 * 1024 * 1024)

  return {
    issues,
    value: {
      ucuPath,
      onlyDshRequests,
      reconnectInitialMs,
      reconnectMaxMs,
      maxEventLineBytes,
      terminalRetentionMs,
      terminalMaxEntries,
      maxPasswordLength,
      screenshotTimeoutMs,
      maxScreenshotBytes,
    },
  }
}

/** Validate and throw a readable error (used by apply when called directly). */
export function normalizeConfig(raw) {
  const { issues, value } = validateConfig(raw)
  if (issues.length > 0) {
    throw new TypeError('invalid config:\n' + issues.map((issue) => {
      const at = issue.path.length > 0 ? ` (at ${issue.path.join('.')})` : ''
      return `  - ${issue.message}${at}`
    }).join('\n'))
  }
  return value
}

/** Standard Schema adapter consumed by Cordis before the plugin activates. */
export const Config = {
  '~standard': {
    version: 1,
    vendor: 'dsh-ucu-requests',
    validate(raw) {
      const { issues, value } = validateConfig(raw)
      return issues.length > 0 ? { issues } : { value }
    },
  },
}

/**
 * Resolve the UCU executable path: explicit config first, otherwise the documented
 * controlled discovery order (`~/.local/bin/ucu`, then UCU.app).
 * A missing file is a runtime "unavailable" state, not a config validation failure.
 */
export function resolveUcuPath(config, env = process.env, options = {}) {
  if (config.ucuPath) return config.ucuPath
  const exists = options.exists ?? existsSync
  const home = options.homeDir ?? env.HOME ?? homedir()
  const candidates = [join(home, '.local', 'bin', 'ucu'), DEFAULT_UCU_APP_PATH]
  for (const candidate of candidates) {
    try {
      if (exists(candidate)) return candidate
    } catch {}
  }
  return null
}
