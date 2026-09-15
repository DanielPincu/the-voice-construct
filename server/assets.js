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
}
export const catalogSource = {
  repo: 'phonon-voices',
  revision: 'da6c9ec0d47be8df5c87c730a3aa97187f3229c3',
  directory: catalog,
}

export const modelFiles = ['config.json', 'tokenizer.json', weights, 'default-voice.safetensors']

export async function englishVoices() {
  const manifest = await readFile(join(catalog, 'voices.jsonl'), 'utf8')
  return manifest.trim().split('\n').map(line => JSON.parse(line))
    .filter(voice => voice.language === 'en')
    .map(voice => ({
      id: voice.voice_id,
      name: voice.name,
      description: voice.description,
      file: join(catalog, voice.filename),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'en'))
}
