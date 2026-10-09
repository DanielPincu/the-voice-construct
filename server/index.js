import { createReadStream } from 'node:fs'
import { access, mkdir, readFile, stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, resolve, sep } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { englishVoices, model, modelFiles, ptts, root } from './assets.js'
import { createStudio, listRecordings, maxTextLength, recordingId, recordings } from './synthesis.js'

const port = Number(process.env.PORT || 4173)
const allowedHosts = new Set(['127.0.0.1:' + port, 'localhost:' + port])
const publicOrigin = process.env.PUBLIC_ORIGIN ? new URL(process.env.PUBLIC_ORIGIN) : null
