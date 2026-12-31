/**
 * Host-side transport policy (03 section 6.6 / 04 section 5.2).
 *
 * DSH 0.4.0-rc.1 gives a plugin no per-request transport metadata, so the only
 * trustworthy facts are the listener configuration (`webServer.protocol/host`)
 * and whether the deployment accepts remote authorities. Anything we cannot
 * prove safe is read-only (fail closed).
 */

function parseIpv4(value) {
  const parts = value.split('.')
  if (parts.length !== 4) return null
  const octets = []
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null
    const number = Number(part)
    if (number > 255) return null
    octets.push(number)
  }
  return octets
}

/** Parse an IPv6 literal into 8 hextets; supports `::` and a dotted IPv4 tail. */
function parseIpv6(value) {
  let text = value
  let tail = null
  const lastColon = text.lastIndexOf(':')
  if (lastColon !== -1 && text.includes('.', lastColon)) {
    const ipv4 = parseIpv4(text.slice(lastColon + 1))
    if (ipv4 === null) return null
    tail = [(ipv4[0] << 8) | ipv4[1], (ipv4[2] << 8) | ipv4[3]]
    text = text.slice(0, lastColon)
    if (text === '') text = ':'
  }
  const doubleColon = text.indexOf('::')
  if (doubleColon !== -1 && text.indexOf('::', doubleColon + 2) !== -1) return null
  const split = (part) => (part === '' ? [] : part.split(':').map((item) => {
    if (!/^[0-9a-f]{1,4}$/.test(item)) return null
    return Number.parseInt(item, 16)
  }))
  const targetLength = tail === null ? 8 : 6
  let head = split(text.slice(0, doubleColon === -1 ? undefined : doubleColon))
  if (head.some((item) => item === null)) return null
  if (doubleColon === -1) {
    const full = tail === null ? head : [...head, ...tail]
    return full.length === 8 ? full : null
  }
  const rest = split(text.slice(doubleColon + 2))
  if (rest.some((item) => item === null)) return null
  if (head.length + rest.length > targetLength - 1) return null
  head = [...head, ...new Array(targetLength - head.length - rest.length).fill(0), ...rest]
  const full = tail === null ? head : [...head, ...tail]
  return full.length === 8 ? full : null
}

/** True only for addresses that denote this machine's loopback interface. */
export function isLoopbackHost(host) {
  if (typeof host !== 'string') return false
  let text = host.trim().toLowerCase()
  if (text.startsWith('[') && text.endsWith(']')) text = text.slice(1, -1)
  if (text === '') return false
  const zone = text.indexOf('%')
  if (zone !== -1) text = text.slice(0, zone)
  if (text === 'localhost') return true
  if (!text.includes(':')) {
    const ipv4 = parseIpv4(text)
    return ipv4 !== null && ipv4[0] === 127
  }
  const hextets = parseIpv6(text)
  if (hextets === null) return false
  const firstFiveZero = hextets.slice(0, 5).every((item) => item === 0)
  const lastIsOne = hextets.slice(0, 7).every((item) => item === 0) && hextets[7] === 1
  if (lastIsOne) return true
  // IPv4-mapped IPv6 (::ffff:a.b.c.d) is loopback only when the IPv4 is 127/8.
  if (firstFiveZero && hextets[5] === 0xffff) {
    return (hextets[6] >> 8) === 127
  }
  return false
}

/**
 * Evaluate whether answers and password submission are allowed.
 * @param {{ webServer?: unknown, connection?: unknown }} services
 * @returns {{ allowed: boolean, readOnly: boolean, reason: string }}
 */
export function evaluateAnswerTransport({ webServer, connection } = {}) {
  const protocol = typeof webServer?.protocol === 'string' ? webServer.protocol : null
  const host = typeof webServer?.host === 'string' ? webServer.host : null
  if (protocol === 'https:') {
    return { allowed: true, readOnly: false, reason: 'direct_https_listener' }
  }
  if (protocol === 'http:') {
    if (host === null || !isLoopbackHost(host)) {
      return { allowed: false, readOnly: true, reason: 'non_loopback_http' }
    }
    if (connection?.allowsRemoteAuthorities !== false) {
      return { allowed: false, readOnly: true, reason: 'remote_authorities_enabled' }
    }
    return { allowed: true, readOnly: false, reason: 'loopback_http_only' }
  }
  return { allowed: false, readOnly: true, reason: 'unknown_transport' }
}
