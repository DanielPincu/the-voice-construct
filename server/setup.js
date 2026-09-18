import { access, copyFile, mkdir, rename, rm } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { catalog, catalogSource, englishVoices, modelFiles, modelSource } from './assets.js'

const exec = promisify(execFile)
const hub = process.env.HF_HUB_CACHE ||
