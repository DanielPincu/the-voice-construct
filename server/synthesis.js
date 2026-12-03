import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, open, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { assets, catalog, englishVoices, model, ptts, root, weights } from './assets.js'
import { durationFor, headerFor, readPcm } from './wav.js'

export const recordings = join(root, 'recordings')
export const maxTextLength = 1_000_000
const segmentLimit = 450
const sentences = new Intl.Segmenter('en', { granularity: 'sentence' })
const work = join(recordings, '.work')
const previews = join(assets, 'previews')
const previewJobs = new Map()

export function splitText(text) {
  const segments = []
  let current = ''
  const flush = () => {
    if (/[\p{L}\p{N}]/u.test(current)) segments.push(current)
    current = ''
  }
  const append = piece => {
    if (current.length + piece.length + 1 > segmentLimit) flush()
    current = current ? current + ' ' + piece : piece
  }

  for (const paragraph of text.split(/\n\s*\n/u)) {
    for (const { segment } of sentences.segment(paragraph)) {
      const sentence = segment.replace(/\s+/gu, ' ').trim()
      if (!sentence) continue
      if (sentence.length <= segmentLimit) {
        append(sentence)
        continue
      }

      flush()
      for (const word of sentence.split(' ')) {
        if (word.length <= segmentLimit) {
          append(word)
          continue
        }

        flush()
        for (const character of word) {
          if (current.length + character.length > segmentLimit) flush()
          current += character
        }
        flush()
      }
    }
    flush()
  }

  return segments
}

function synthesize(text, output, voice, signal) {
  return new Promise((resolve, reject) => {
    const args = [
      '--model', model, '--voice-catalog', catalog, '--weights', weights,
      '--quant', 'q4k', '--device', 'cpu', '--lang', 'en', '--output', output,
    ]
    if (voice.file) args.push('--voice', voice.file)
    args.push('--', text)

    const child = spawn(ptts, args, {
      shell: false,
      signal,
      stdio: ['ignore', 'ignore', 'pipe'],
      env: { ...process.env, HF_HUB_OFFLINE: '1' },
    })
    let stderr = ''
    let spawnError
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', data => { stderr = (stderr + data).slice(-2000) })
    child.on('error', error => { spawnError = error })
    child.on('close', code => {
      if (spawnError) reject(spawnError)
      else if (code !== 0) reject(new Error('PTTS exited with status ' + code + '. ' + stderr.trim()))
      else resolve()
    })
  })
}

export async function previewVoice(voice) {
  const file = join(previews, voice.id + '-q4k.wav')
  try {
    if ((await stat(file)).size > 44) return file
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  if (!previewJobs.has(voice.id)) {
    const job = (async () => {
      await mkdir(previews, { recursive: true })
      const temporary = join(previews, voice.id + '-' + randomUUID() + '.wav')
      try {
        await synthesize('Hello. This is a sample of my voice.', temporary, voice)
        await rename(temporary, file)
        return file
      } finally {
        await rm(temporary, { force: true })
      }
    })()
    previewJobs.set(voice.id, job)
    job.finally(() => previewJobs.delete(voice.id)).catch(() => {})
  }
  return previewJobs.get(voice.id)
}

async function writeAll(file, buffer, position) {
  let offset = 0
  while (offset < buffer.length) {
    const { bytesWritten } = await file.write(buffer, offset, buffer.length - offset, position + offset)
    if (!bytesWritten) throw new Error('Could not write the recording.')
    offset += bytesWritten
  }
}

export function createStudio() {
  let job = null

  async function generate(run, segments, voice) {
    let directory
    try {
      await mkdir(work, { recursive: true })
      directory = await mkdtemp(join(work, 'job-'))
      const output = join(directory, 'audio.wav')
      const part = join(directory, 'segment.wav')
      const file = await open(output, 'wx')
      let bytes = 0
      try {
        await writeAll(file, headerFor(0), 0)
        for (const segment of segments) {
          run.controller.signal.throwIfAborted()
          await synthesize(segment, part, voice, run.controller.signal)
          run.controller.signal.throwIfAborted()
          const pcm = readPcm(await readFile(part))
          await writeAll(file, pcm, 44 + bytes)
          await rm(part)
          bytes += pcm.length
          run.completedSegments += 1
          run.duration = durationFor(bytes)
        }
        await writeAll(file, headerFor(bytes), 0)
      } finally {
        await file.close()
      }

      const recording = {
        id: run.id,
        title: run.title,
        voice: voice.name,
        createdAt: new Date().toISOString(),
        duration: run.duration,
        elapsed: (Date.now() - run.startedAt) / 1000,
      }
      await writeFile(join(directory, 'recording.json'), JSON.stringify(recording))
      run.controller.signal.throwIfAborted()
      run.status = 'saving'
      await rename(directory, join(recordings, run.id))
      directory = undefined
      run.status = 'completed'
      run.recording = recording
    } catch (error) {
      run.status = run.controller.signal.aborted ? 'cancelled' : 'failed'
      if (run.status === 'failed') run.error = error.message
    } finally {
      run.finishedAt = Date.now()
      if (directory) await rm(directory, { recursive: true, force: true }).catch(console.error)
    }
  }

  return {
    status() {
      if (!job) return null
      const { controller, task, ...status } = job
      return { ...status, elapsed: ((status.finishedAt || Date.now()) - status.startedAt) / 1000 }
    },
    start(text, title, voice) {
      if (job && ['running', 'cancelling', 'saving'].includes(job.status)) {
        throw Object.assign(new Error('A recording is already being generated.'), { status: 409 })
      }
      const segments = splitText(text)
      if (!segments.length) {
        throw Object.assign(new Error('Enter text containing words or numbers.'), { status: 400 })
      }
      job = {
        id: randomUUID(),
        title: title || [...text.split('\n')[0]].slice(0, 72).join(''),
        status: 'running',
        startedAt: Date.now(),
        totalSegments: segments.length,
        completedSegments: 0,
        duration: 0,
        controller: new AbortController(),
      }
      job.task = generate(job, segments, voice)
      return this.status()
    },
    cancel(id) {
      if (job?.id === id && job.status === 'running') {
        job.status = 'cancelling'
        job.controller.abort()
      }
      return this.status()
    },
    async stop() {
      if (job) this.cancel(job.id)
      await job?.task
    },
  }
}

export const recordingId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/

export async function deleteRecording(id) {
  await mkdir(work, { recursive: true })
  const deleted = join(work, 'deleted-' + randomUUID())
  await rename(join(recordings, id), deleted)
  await rm(deleted, { recursive: true })
  return listRecordings()
}

export async function listRecordings() {
  const aliases = new Map((await englishVoices()).map(voice => [voice.sourceName, voice.name]))
  aliases.set('Phonon Default', 'Alex')
  aliases.set('Default English', 'Alex')
  aliases.set('Origin', 'Alex')
  const entries = await readdir(recordings, { withFileTypes: true })
  const results = await Promise.all(entries
    .filter(entry => entry.isDirectory() && recordingId.test(entry.name))
    .map(async entry => {
      const recording = JSON.parse(await readFile(join(recordings, entry.name, 'recording.json'), 'utf8'))
      recording.voice = aliases.get(recording.voice) ?? recording.voice
      return recording
    }))
  return results.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}
