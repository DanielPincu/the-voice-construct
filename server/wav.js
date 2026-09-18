const sampleRate = 24000
const bytesPerSecond = sampleRate * 2

export function readPcm(wav) {
  if (wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('PTTS did not return a WAV file.')
  }

  let formatMatches = false
  let pcm
  for (let offset = 12; offset + 8 <= wav.length;) {
    const name = wav.toString('ascii', offset, offset + 4)
    const size = wav.readUInt32LE(offset + 4)
    const start = offset + 8
    if (start + size > wav.length) break
    if (name === 'fmt ' && size >= 16) {
      formatMatches = wav.readUInt16LE(start) === 1 && wav.readUInt16LE(start + 2) === 1 &&
        wav.readUInt32LE(start + 4) === sampleRate && wav.readUInt16LE(start + 14) === 16
    }
    if (name === 'data') pcm = wav.subarray(start, start + size)
    offset = start + size + (size % 2)
  }
  if (!formatMatches || !pcm?.length || pcm.length % 2) {
    throw new Error('PTTS returned empty or incompatible audio.')
  }

  return pcm
}

export function headerFor(byteLength) {
  if (byteLength > 0xffffffff - 36) throw new Error('This recording exceeds the WAV size limit.')
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(36 + byteLength, 4)
  header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(bytesPerSecond, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(byteLength, 40)
  return header
}

export const durationFor = byteLength => byteLength / bytesPerSecond
