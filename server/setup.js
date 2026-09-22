import { access, copyFile, mkdir, rename, rm } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { catalog, catalogSource, englishVoices, modelFiles, modelSource } from './assets.js'

const exec = promisify(execFile)
const hub = process.env.HF_HUB_CACHE ||
  join(process.env.HF_HOME || join(homedir(), '.cache', 'huggingface'), 'hub')

async function install(source, filename) {
  const destination = join(source.directory, filename)
  if (await access(destination).then(() => true, () => false)) return

  await mkdir(dirname(destination), { recursive: true })
  const temporary = destination + '.' + process.pid + '.tmp'
  const cacheFile = join(hub, 'models--gradium--' + source.repo, 'snapshots', source.revision, filename)
  const url = 'https://huggingface.co/gradium/' + source.repo + '/resolve/' + source.revision + '/' + filename
  try {
    try {
      await copyFile(cacheFile, temporary)
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
      await exec('/usr/bin/curl', ['-fsSL', '--retry', '2', '--connect-timeout', '15',
        '--max-time', '120', '-o', temporary, url])
    }
    await rename(temporary, destination)
  } finally {
    await rm(temporary, { force: true })
  }
}

await Promise.all([
  ...modelFiles.map(file => install(modelSource, file)),
  install(catalogSource, 'voices.jsonl'),
])
const voices = await englishVoices()
for (let index = 0; index < voices.length; index += 6) {
  await Promise.all(voices.slice(index, index + 6).map(voice =>
    install(catalogSource, voice.file.slice(catalog.length + 1))))
}
console.log('Installed the local Q8 model and ' + voices.length + ' English catalog voices.')
