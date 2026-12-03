import { createReadStream } from 'node:fs'
import { access, mkdir, readFile, stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, resolve, sep } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { englishVoices, model, modelFiles, ptts, root } from './assets.js'
import { createStudio, deleteRecording, listRecordings, maxTextLength, previewVoice, recordingId, recordings } from './synthesis.js'

const port = Number(process.env.PORT || 4173)
const allowedHosts = new Set(['127.0.0.1:' + port, 'localhost:' + port])
const publicOrigin = process.env.PUBLIC_ORIGIN ? new URL(process.env.PUBLIC_ORIGIN) : null
if (publicOrigin) {
  if (publicOrigin.protocol !== 'https:' || publicOrigin.pathname !== '/' ||
      publicOrigin.search || publicOrigin.hash || publicOrigin.username || publicOrigin.password) {
    throw new Error('PUBLIC_ORIGIN must be an HTTPS origin, such as https://studio.example.com')
  }
  allowedHosts.add(publicOrigin.host)
}
const dist = join(root, 'dist')
const dev = process.argv.includes('--dev')
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
}
const builtIn = { id: 'default', name: 'Alex', group: 'default', description: 'The voice bundled with the English model.' }
let voices
try {
  voices = [builtIn, ...await englishVoices()]
  await Promise.all([
    ...modelFiles.map(name => access(join(model, name))),
    ...voices.filter(voice => voice.file).map(voice => access(voice.file)),
  ])
} catch (error) {
  console.error('Local assets are incomplete. Run npm run setup. ' + error.message)
  process.exit(1)
}
await access(ptts).catch(() => {
  console.error('PTTS was not found at ' + ptts + '. Run npm run setup or set PTTS_PATH to its executable.')
  process.exit(1)
})
if (!dev) {
  await access(join(dist, 'index.html')).catch(() => {
    console.error('Run npm run build before starting The Voice Construct.')
    process.exit(1)
  })
}
await mkdir(recordings, { recursive: true })
const studio = createStudio()

function json(response, status, value) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  response.end(JSON.stringify(value))
}

async function bodyOf(request) {
  const buffers = []
  let bytes = 0
  for await (const part of request.iterator({ destroyOnReturn: false })) {
    bytes += part.length
    if (bytes > 8_000_000) {
      request.resume()
      throw Object.assign(new Error('The request is too large.'), { status: 413 })
    }
    buffers.push(part)
  }
  try {
    return JSON.parse(Buffer.concat(buffers).toString('utf8'))
  } catch {
    throw Object.assign(new Error('Invalid JSON.'), { status: 400 })
  }
}

function parseRange(value, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(value)
  if (!match || (!match[1] && !match[2])) return null
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]))
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1
  return start <= end && start < size ? { start, end } : null
}

async function serveAudio(request, response, id, download) {
  const file = join(recordings, id, 'audio.wav')
  const { size } = await stat(file)
  const headers = { 'Content-Type': 'audio/wav', 'Accept-Ranges': 'bytes' }
  if (download) {
    const { title } = JSON.parse(await readFile(join(recordings, id, 'recording.json'), 'utf8'))
    const name = title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_') + '.wav'
    headers['Content-Disposition'] = "attachment; filename*=UTF-8''" +
      encodeURIComponent(name.toWellFormed()).replace(/['()*]/g, char => '%' + char.charCodeAt(0).toString(16))
  }
  const range = request.headers.range ? parseRange(request.headers.range, size) : null
  if (request.headers.range && !range) {
    response.writeHead(416, { ...headers, 'Content-Range': 'bytes */' + size }).end()
    return
  }
  if (range) {
    headers['Content-Range'] = 'bytes ' + range.start + '-' + range.end + '/' + size
  }
  headers['Content-Length'] = range ? range.end - range.start + 1 : size
  response.writeHead(range ? 206 : 200, headers)
  if (request.method === 'HEAD') response.end()
  else await pipeline(createReadStream(file, range ?? {}), response)
}

async function handle(request, response) {
  if (!allowedHosts.has(request.headers.host)) {
    return json(response, 403, { error: 'This address is not configured for The Voice Construct.' })
  }
  const { pathname, searchParams } = new URL(request.url, 'http://localhost')
  const method = request.method
  const reads = method === 'GET' || method === 'HEAD'
  const expectedOrigin = request.headers.host === publicOrigin?.host
    ? publicOrigin.origin : 'http://' + request.headers.host
  if (!reads && request.headers.origin && request.headers.origin !== expectedOrigin) {
    return json(response, 403, { error: 'Open The Voice Construct directly to make changes.' })
  }

  if (pathname === '/api/voices' && method === 'GET') {
    return json(response, 200, voices.map(({ id, name, group, description }) => ({ id, name, group, description })))
  }
  const previewRoute = /^\/api\/voices\/([^/]+)\/preview\.wav$/.exec(pathname)
  if (reads && previewRoute) {
    const voice = voices.find(voice => voice.id === previewRoute[1])
    if (!voice) return json(response, 404, { error: 'Voice not found.' })
    const file = await previewVoice(voice)
    const { size } = await stat(file)
    response.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': size, 'Cache-Control': 'private, max-age=3600' })
    if (method === 'HEAD') response.end()
    else await pipeline(createReadStream(file), response)
    return
  }
  if (pathname === '/api/recordings' && method === 'GET') {
    return json(response, 200, await listRecordings())
  }
  const recordingRoute = /^\/api\/recordings\/([^/]+)$/.exec(pathname)
  if (method === 'DELETE' && recordingRoute && recordingId.test(recordingRoute[1])) {
    return json(response, 200, await deleteRecording(recordingRoute[1]))
  }
  const audioRoute = /^\/api\/recordings\/([^/]+)\/audio\.wav$/.exec(pathname)
  if (reads && audioRoute && recordingId.test(audioRoute[1])) {
    return serveAudio(request, response, audioRoute[1], searchParams.has('download'))
  }
  if (pathname === '/api/job' && method === 'GET') {
    return json(response, 200, studio.status())
  }
  if (pathname === '/api/job' && method === 'POST') {
    if (request.headers['content-type']?.split(';')[0] !== 'application/json') {
      return json(response, 415, { error: 'Send the script as JSON.' })
    }
    const body = await bodyOf(request)
    const voice = voices.find(voice => voice.id === body?.voiceId)
    if (!voice) return json(response, 400, { error: 'Choose an English voice.' })
    const text = typeof body.text === 'string' ? body.text.trim() : ''
    if (!text || text.length > maxTextLength || text.includes('\u0000')) {
      return json(response, 400, { error: 'Enter 1 to 1,000,000 characters of plain text.' })
    }
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 100) : ''
    return json(response, 202, studio.start(text, title, voice))
  }
  const jobRoute = /^\/api\/job\/([^/]+)$/.exec(pathname)
  if (method === 'DELETE' && jobRoute && recordingId.test(jobRoute[1])) {
    return json(response, 200, studio.cancel(jobRoute[1]))
  }
  if (pathname.startsWith('/api/')) return json(response, 404, { error: 'Endpoint not found.' })

  if (dev) {
    vite.middlewares(request, response)
    return
  }
  if (!reads) return json(response, 405, { error: 'Method not allowed.' })
  const file = pathname === '/' ? join(dist, 'index.html') : resolve(dist, '.' + decodeURIComponent(pathname))
  if (!file.startsWith(dist + sep)) return json(response, 404, { error: 'File not found.' })
  const info = await stat(file)
  if (!info.isFile()) return json(response, 404, { error: 'File not found.' })
  response.writeHead(200, {
    'Content-Type': types[extname(file)] || 'application/octet-stream',
    'Content-Length': info.size,
    'Cache-Control': 'no-cache',
  })
  if (method === 'HEAD') response.end()
  else await pipeline(createReadStream(file), response)
}

const server = createServer((request, response) => {
  handle(request, response).catch(error => {
    if (response.destroyed || response.headersSent) return
    const status = error.status || (error.code === 'ENOENT' ? 404 : 500)
    if (status === 500) console.error(error)
    json(response, status, { error: status === 404 ? 'File not found.' : error.message })
  })
})
const vite = dev ? await (await import('vite')).createServer({
  root,
  server: { middlewareMode: true, hmr: { server } },
}) : null
server.listen(port, '127.0.0.1', () => console.log('The Voice Construct is running at http://127.0.0.1:' + port))

async function shutdown() {
  server.close()
  await studio.stop()
  await vite?.close()
}
process.once('SIGINT', shutdown)
process.once('SIGTERM', shutdown)
