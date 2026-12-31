// Hand-written host Typert manifest, matching the third-party pattern validated in Phase 0.
const strictCodec = (typeSymbol, parse) => ({
  mode: 'strict',
  typeSymbol,
  create() {
    return { parse }
  },
})

const FRAME_TYPES = new Set(['snapshot', 'upsert', 'remove', 'status', 'auto'])

const watchFrameCodec = strictCodec('dsh-ucu-requests#UcuWatchFrame', (value) => {
  if (typeof value !== 'object' || value === null || typeof value.type !== 'string'
    || !FRAME_TYPES.has(value.type)) {
    throw new Error('invalid UCU watch frame')
  }
  return value
})

const retryResultCodec = strictCodec('dsh-ucu-requests#RetryConnectionResult', (value) => {
  if (typeof value !== 'object' || value === null || typeof value.accepted !== 'boolean') {
    throw new Error('invalid retryConnection result')
  }
  return value
})

const requestIdCodec = strictCodec('dsh-ucu-requests#RequestId', (value) => {
  if (typeof value !== 'string' || value.length === 0) throw new Error('invalid requestId')
  return value
})

const revisionCodec = strictCodec('dsh-ucu-requests#Revision', (value) => {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('invalid revision')
  return value
})

const actionIdCodec = strictCodec('dsh-ucu-requests#ActionId', (value) => {
  if (typeof value !== 'string' || value.length === 0) throw new Error('invalid action')
  return value
})

// The value is never echoed in validation errors.
const passwordCodec = strictCodec('dsh-ucu-requests#Password', (value) => {
  if (typeof value !== 'string') throw new Error('invalid password')
  return value
})

const submitAnswerResultCodec = strictCodec('dsh-ucu-requests#SubmitAnswerResult', (value) => {
  if (typeof value !== 'object' || value === null || typeof value.accepted !== 'boolean') {
    throw new Error('invalid submitAnswer result')
  }
  if (value.accepted === true && typeof value.attemptId !== 'string') {
    throw new Error('invalid submitAnswer attemptId')
  }
  if (value.accepted === false && typeof value.code !== 'string') {
    throw new Error('invalid submitAnswer code')
  }
  return value
})

const screenshotResultCodec = strictCodec('dsh-ucu-requests#RequestScreenshotResult', (value) => {
  if (typeof value !== 'object' || value === null || typeof value.ok !== 'boolean') {
    throw new Error('invalid screenshot result')
  }
  if (value.ok === true) {
    if (typeof value.pngBase64 !== 'string' || value.pngBase64.length === 0) {
      throw new Error('invalid screenshot png')
    }
    return { ok: true, pngBase64: value.pngBase64 }
  }
  if (typeof value.code !== 'string' || value.code.length === 0) {
    throw new Error('invalid screenshot code')
  }
  return { ok: false, code: value.code }
})

const booleanCodec = strictCodec('dsh-ucu-requests#Boolean', (value) => {
  if (typeof value !== 'boolean') throw new Error('invalid boolean')
  return value
})

const preferencesResultCodec = strictCodec('dsh-ucu-requests#PreferencesResult', (value) => {
  if (typeof value !== 'object' || value === null || typeof value.onlyDshRequests !== 'boolean') {
    throw new Error('invalid preferences result')
  }
  return { onlyDshRequests: value.onlyDshRequests }
})

const setPreferenceResultCodec = strictCodec('dsh-ucu-requests#SetPreferenceResult', (value) => {
  if (typeof value !== 'object' || value === null || typeof value.accepted !== 'boolean') {
    throw new Error('invalid set preference result')
  }
  if (value.accepted === true) {
    if (typeof value.onlyDshRequests !== 'boolean' || typeof value.persisted !== 'boolean') {
      throw new Error('invalid set preference value')
    }
    return { accepted: true, onlyDshRequests: value.onlyDshRequests, persisted: value.persisted }
  }
  if (typeof value.code !== 'string' || value.code.length === 0) {
    throw new Error('invalid set preference code')
  }
  return { accepted: false, code: value.code }
})

export const TYPERT = {
  package: 'dsh-ucu-requests',
  face: 'host',
  schemas: [],
  model: {
    services: [
      {
        key: 'ucuRequests',
        exportName: 'UcuRequestsService',
        description: 'UCU request bridge service: watch, retryConnection, submitAnswer, owner-only requestScreenshot for automatic display/refresh and owner preferences.',
        summary: 'UCU request bridge.',
        tags: [],
        members: [
          {
            kind: 'method',
            name: 'watch',
            signature: 'watch(signal: AbortSignal): AsyncIterable<UcuWatchFrame>',
            summary: 'Subscribe to the owner-only read-only UCU request state stream.',
          },
          {
            kind: 'method',
            name: 'retryConnection',
            signature: 'retryConnection(): Promise<RetryConnectionResult>',
            summary: 'Cancel a pending reconnect backoff and start a fresh UCU child immediately.',
          },
          {
            kind: 'method',
            name: 'submitAnswer',
            signature: 'submitAnswer(requestId: RequestId, revision: Revision, action: ActionId, password?: Password): Promise<SubmitAnswerResult>',
            summary: 'Submit one action answer; password is required only for password:true actions and never stored, logged or broadcast.',
          },
          {
            kind: 'method',
            name: 'requestScreenshot',
            signature: 'requestScreenshot(requestId: RequestId, revision?: Revision): Promise<RequestScreenshotResult>',
            summary: 'Fetch one PNG screenshot for the automatic viewer or a refresh; never cached, broadcast or logged.',
          },
          {
            kind: 'method',
            name: 'getPreferences',
            signature: 'getPreferences(): Promise<PreferencesResult>',
            summary: 'Read the current owner preferences (onlyDshRequests).',
          },
          {
            kind: 'method',
            name: 'setOnlyDshRequests',
            signature: 'setOnlyDshRequests(enabled: boolean): Promise<SetPreferenceResult>',
            summary: 'Change the onlyDshRequests filter; persists through DSH config editor when available.',
          },
        ],
        types: [],
      },
    ],
    events: [],
    objects: [],
  },
  invocations: [
    {
      id: 'dsh-ucu-requests#ucuRequests/watch',
      service: 'ucuRequests',
      namespace: 'ucuRequests',
      method: 'watch',
      mode: 'stream',
      invocation: { kind: 'direct' },
      parameters: [],
      cancellation: { parameter: 'signal' },
      result: watchFrameCodec,
      description: 'Read-only UCU request state stream.',
    },
    {
      id: 'dsh-ucu-requests#ucuRequests/retryConnection',
      service: 'ucuRequests',
      namespace: 'ucuRequests',
      method: 'retryConnection',
      invocation: { kind: 'direct' },
      parameters: [],
      result: retryResultCodec,
      description: 'Request an immediate UCU reconnect.',
    },
    {
      id: 'dsh-ucu-requests#ucuRequests/submitAnswer',
      service: 'ucuRequests',
      namespace: 'ucuRequests',
      method: 'submitAnswer',
      invocation: { kind: 'direct' },
      parameters: [
        { name: 'requestId', wire: 'requestId', source: 'json', codec: requestIdCodec },
        { name: 'revision', wire: 'revision', source: 'json', codec: revisionCodec },
        { name: 'action', wire: 'action', source: 'json', codec: actionIdCodec },
        {
          name: 'password',
          wire: 'password',
          source: 'json',
          codec: passwordCodec,
          acceptsUndefined: true,
          description: 'Password for a password:true action; omitted for ordinary actions.',
        },
      ],
      result: submitAnswerResultCodec,
      description: 'Submit one action answer (ordinary or password action).',
    },
    {
      id: 'dsh-ucu-requests#ucuRequests/requestScreenshot',
      service: 'ucuRequests',
      namespace: 'ucuRequests',
      method: 'requestScreenshot',
      invocation: { kind: 'direct' },
      parameters: [
        { name: 'requestId', wire: 'requestId', source: 'json', codec: requestIdCodec },
        { name: 'revision', wire: 'revision', source: 'json', codec: revisionCodec, acceptsUndefined: true },
      ],
      result: screenshotResultCodec,
      description: 'Fetch one PNG screenshot for an owner-visible request (automatic display/refresh).',
    },
    {
      id: 'dsh-ucu-requests#ucuRequests/getPreferences',
      service: 'ucuRequests',
      namespace: 'ucuRequests',
      method: 'getPreferences',
      invocation: { kind: 'direct' },
      parameters: [],
      result: preferencesResultCodec,
      description: 'Read current owner preferences.',
    },
    {
      id: 'dsh-ucu-requests#ucuRequests/setOnlyDshRequests',
      service: 'ucuRequests',
      namespace: 'ucuRequests',
      method: 'setOnlyDshRequests',
      invocation: { kind: 'direct' },
      parameters: [
        { name: 'enabled', wire: 'enabled', source: 'json', codec: booleanCodec },
      ],
      result: setPreferenceResultCodec,
      description: 'Change the onlyDshRequests filter.',
    },
  ],
}

export default TYPERT
