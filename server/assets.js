import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const root = fileURLToPath(new URL('../', import.meta.url))
export const assets = join(root, 'assets')
export const model = join(assets, 'model')
export const catalog = join(assets, 'catalog')
export const weights = 'model.q4k.gguf'
export const localPtts = join(assets, 'bin', process.platform === 'win32' ? 'ptts.exe' : 'ptts')
export const ptts = process.env.PTTS_PATH || localPtts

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

const voiceAliases = {
  X6NceqF285Gr04gb: 'Oliver',
  dGyGDKo2osj7h3s7: 'Graham',
  gfP44RlHwr2kEwk7: 'Clara',
  xPDpsV3F592srkjA: 'Arthur',
  nGzMHMPAWGaJFHOo: 'Nina',
  LMDIYE0Oa377Qh6Z: 'Ethan',
  zUCxzrOrugTSis03: 'George',
  y9bQqIDnyxwqK01t: 'Amelia',
  vjFyp2BcCyTlUmYb: 'Sophie',
  QXNr0SvkukLB4wPq: 'Margaret',
  cXoIXJ2llS8S0WOW: 'Noah',
  GgfEkEJtxZR7gnpy: 'Isabel',
  cYtsRSxV5q9IMehn: 'Henry',
  bXwrkHhURL1VFJdG: 'Rachel',
  '4SZHfMpw-p46Ywgs': 'Emma',
  YyKcxPG7iIgS3jsK: 'Thomas',
  'gDT1nz7Ie36ZhL-C': 'Olivia',
  NIWIOv5vTi5eRMj8: 'Grace',
  m9MxpY6IUGXtWp76: 'Charlotte',
  '6PWnV0Nq4wu7RVBT': 'Alice',
  gSgG5Tor0GPEnqzC: 'Walter',
  '40QrMVgAxFiUnP9f': 'Caleb',
  d9XCyhjo4JhkHF1d: 'Daniel',
  nOykTmcH9ydsGGIc: 'Vivian',
  lX3LavMNdlIbgEHH: 'Edgar',
  uem82D50GRv2Dwma: 'Lucy',
  qIxlZ7Ei8KvWlyQH: 'Nathan',
  _6Aslh2DxfmnRLmP: 'Jack',
  y2eiKxtQo2B67deU: 'William',
  JOW0vchyswkQUMDS: 'James',
  Zn7g6NxLqXlJb7Qi: 'Theo',
  NIWoEurJHMJjyUTe: 'Victoria',
  GXaSqMEmOg12OIYb: 'Victor',
  dME3IWyZBvmh1n1q: 'Leo',
  '0zLApsZfVLLNaEGl': 'Samuel',
  xO8xQo3BrB8FuI6J: 'Robert',
  NbpkqMVS3CJeq2j8: 'Zoe',
}

export async function englishVoices() {
  const manifest = await readFile(join(catalog, 'voices.jsonl'), 'utf8')
  return manifest.trim().split('\n').map(line => JSON.parse(line))
    .filter(voice => voice.language === 'en')
    .map(voice => {
      const name = voiceAliases[voice.voice_id]
      if (!name) throw new Error('Missing display name for voice ' + voice.voice_id)
      return {
        id: voice.voice_id,
        name,
        group: voice.gender === 'female' || voice.gender === 'male' ? voice.gender : 'character',
        sourceName: voice.name,
        description: voice.description,
        file: join(catalog, voice.filename),
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'en'))
}
