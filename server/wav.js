const sampleRate = 24000
const bytesPerSecond = sampleRate * 2

export function readPcm(wav) {
  if (wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('PTTS did not return a WAV file.')
  }

  let formatMatches = false
  let pcm
