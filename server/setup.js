import { createHash } from 'node:crypto'
import { access, chmod, copyFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { assets, catalog, catalogSource, englishVoices, localPtts, modelFiles, modelSource } from './assets.js'

const exec = promisify(execFile)
const hub = process.env.HF_HUB_CACHE ||
  join(process.env.HF_HOME || join(homedir(), '.cache', 'huggingface'), 'hub')

const pttsRelease = 'v0.8.0'
const releaseUrl = 'https://github.com/gradium-ai/xn-ptts/releases/download/' + pttsRelease + '/'
const pttsAssets = {
  'linux x64': 'ptts-0.8.0-x86_64-unknown-linux-gnu.tar.gz',
  'linux arm64': 'ptts-0.8.0-aarch64-unknown-linux-gnu.tar.gz',
  'darwin arm64': 'ptts-0.8.0-aarch64-apple-darwin.tar.gz',
  'darwin x64': 'ptts-0.8.0-x86_64-apple-darwin.tar.gz',
  'win32 x64': 'ptts-0.8.0-x86_64-pc-windows-msvc.zip',
}

async function download(url, file) {
  const response = await fetch(url)
  if (!response.ok) throw new Error('Downloading ' + url + ' failed with status ' + response.status)
  await writeFile(file, Buffer.from(await response.arrayBuffer()))
}

async function verify(asset, file) {
  const response = await fetch(releaseUrl + 'SHA256SUMS')
  if (!response.ok) throw new Error('Downloading SHA256SUMS failed with status ' + response.status)
  const entry = (await response.text()).split('\n').find(line => line.trim().endsWith('  ' + asset))
  const expected = entry && entry.trim().split(/\s+/)[0]
  if (!expected) throw new Error('SHA256SUMS has no entry for ' + asset)
  const actual = createHash('sha256').update(await readFile(file)).digest('hex')
  if (actual !== expected) throw new Error('Checksum mismatch for ' + asset)
}

async function installPtts() {
  if (await access(localPtts).then(() => true, () => false)) return
  const asset = pttsAssets[process.platform + ' ' + process.arch]
  if (!asset) {
    throw new Error('No prebuilt PTTS for ' + process.platform + ' ' + process.arch +
      '. Install PTTS manually and set PTTS_PATH.')
  }

  const archive = join(assets, '.ptts-download')
  const extracted = join(assets, '.ptts-extract')
  try {
    await download(releaseUrl + asset, archive)
    await verify(asset, archive)
    await rm(extracted, { recursive: true, force: true })
    await mkdir(extracted, { recursive: true })
    await exec('tar', [asset.endsWith('.zip') ? '-xf' : '-xzf', archive, '-C', extracted])
    const top = asset.replace(/\.(tar\.gz|zip)$/, '')
    const binary = join(extracted, top, process.platform === 'win32' ? 'ptts.exe' : 'ptts')
    await mkdir(dirname(localPtts), { recursive: true })
    await chmod(binary, 0o755).catch(() => {})
    await rename(binary, localPtts)
  } finally {
    await rm(archive, { force: true })
    await rm(extracted, { recursive: true, force: true })
  }
}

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
  installPtts(),
])
const voices = await englishVoices()
for (let index = 0; index < voices.length; index += 6) {
  await Promise.all(voices.slice(index, index + 6).map(voice =>
    install(catalogSource, voice.file.slice(catalog.length + 1))))
}
console.log('Installed the local Q4K model, ' + voices.length + ' English catalog voices, and PTTS 0.8.0.')
