import { deflateSync } from 'node:zlib'

function crc32(buffer) {
  let crc = 0xffffffff
  for (let index = 0; index < buffer.length; index += 1) {
    crc ^= buffer[index]
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ ((crc & 1) === 1 ? 0xedb88320 : 0)
    }
  }
  return (crc ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const name = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])))
  return Buffer.concat([length, name, data, crc])
}

/** Build a small valid RGBA PNG for tests (never used in production code). */
export function makePngBase64(width = 8, height = 8, rgba = [40, 120, 200, 255]) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  const row = width * 4 + 1
  const raw = Buffer.alloc(row * height)
  for (let y = 0; y < height; y += 1) {
    raw[y * row] = 0
    for (let x = 0; x < width; x += 1) {
      const offset = y * row + 1 + x * 4
      raw[offset] = rgba[0]
      raw[offset + 1] = rgba[1]
      raw[offset + 2] = rgba[2]
      raw[offset + 3] = rgba[3]
    }
  }
  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]).toString('base64')
}

/**
 * Test-only helper: rewrite IHDR dimensions/flags and fix its CRC while
 * keeping the rest of the PNG bytes. Used to build hostile headers cheaply.
 */
export function mutatePngHeader(base64, { width, height, bitDepth, colorType }) {
  const buffer = Buffer.from(base64, 'base64')
  const dataStart = 16
  if (width !== undefined) buffer.writeUInt32BE(width, dataStart)
  if (height !== undefined) buffer.writeUInt32BE(height, dataStart + 4)
  if (bitDepth !== undefined) buffer[dataStart + 8] = bitDepth
  if (colorType !== undefined) buffer[dataStart + 9] = colorType
  const crc = crc32(buffer.subarray(12, dataStart + 13))
  buffer.writeUInt32BE(crc, dataStart + 13)
  return buffer.toString('base64')
}
