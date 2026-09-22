import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, open, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { catalog, model, ptts, root, weights } from './assets.js'
import { durationFor, headerFor, readPcm } from './wav.js'

export const recordings = join(root, 'recordings')
export const maxTextLength = 500_000
const segmentLimit = 450
const sentences = new Intl.Segmenter('en', { granularity: 'sentence' })
