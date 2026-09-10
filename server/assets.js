import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const root = fileURLToPath(new URL('../', import.meta.url))
export const assets = join(root, 'assets')
export const model = join(assets, 'model')
export const catalog = join(assets, 'catalog')
export const weights = 'model.q8.gguf'
export const ptts = process.env.PTTS_PATH || '/opt/homebrew/bin/ptts'

export const modelSource = {
  repo: 'phonon-31m-en',
  revision: '92741c5b07d085ff840e26fea8ce43110b87852f',
  directory: model,
