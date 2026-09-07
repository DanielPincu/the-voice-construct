import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const root = fileURLToPath(new URL('../', import.meta.url))
export const assets = join(root, 'assets')
export const model = join(assets, 'model')
export const catalog = join(assets, 'catalog')
