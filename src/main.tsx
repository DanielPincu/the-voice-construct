import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './style.css'

type Voice = { id: string; name: string; group: 'default' | 'female' | 'male' | 'character'; description: string }
type Recording = {
  id: string
  title: string
  voice: string
  createdAt: string
  duration: number
  elapsed: number
}
type Job = {
  id: string
  status: 'running' | 'cancelling' | 'saving' | 'completed' | 'cancelled' | 'failed'
  totalSegments: number
  completedSegments: number
  elapsed: number
  duration: number
  recording?: Recording
  error?: string
}

const maxLength = 1_000_000
const numbers = new Intl.NumberFormat()
const dates = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })
const systemTheme = () => matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'

function readLocal(key: string) {
  try {
    return localStorage.getItem('phonon-' + key) || ''
  } catch {
    return ''
  }
}

function writeLocal(key: string, value: string) {
  try {
    localStorage.setItem('phonon-' + key, value)
  } catch {
    // The editor and player also work with browser storage disabled.
  }
}

async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch('/api/' + path, { cache: 'no-store', ...options })
  const value = await response.json()
  if (!response.ok) throw new Error(value.error || 'The local server could not complete the request.')
  return value
}

function clock(value: number) {
  const seconds = Math.max(0, Math.floor(value))
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const tail = String(seconds % 60).padStart(2, '0')
  return hours ? hours + ':' + String(minutes).padStart(2, '0') + ':' + tail : minutes + ':' + tail
}

const metricTime = (seconds: number) => seconds < 60 ? seconds.toFixed(1) + ' s' : clock(seconds)

const audioUrl = (id: string) => '/api/recordings/' + id + '/audio.wav'
const active = (job: Job | null) => job && ['running', 'saving', 'cancelling'].includes(job.status)
const message = (error: unknown) => error instanceof Error ? error.message : String(error)

function Wave({ small = false }: { small?: boolean }) {
  return <span aria-hidden="true" className={
    'inline-flex size-[34px] shrink-0 items-center justify-center gap-0.5 rounded-[9px] ' +
    (small ? 'bg-tint text-accent' : 'bg-[#6247c5] text-white')
  }>
    <i className="h-[7px] w-0.5 rounded-full bg-current" />
    <i className="h-3 w-0.5 rounded-full bg-current" />
    <i className="h-[18px] w-0.5 rounded-full bg-current" />
    <i className="h-3 w-0.5 rounded-full bg-current" />
    <i className="h-[7px] w-0.5 rounded-full bg-current" />
  </span>
}

function Player({ recording }: { recording: Recording }) {
  const audio = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [position, setPosition] = useState(0)
  const [duration, setDuration] = useState(recording.duration)
  const [error, setError] = useState('')

  async function toggle() {
    const element = audio.current
    if (!element) return
    if (!element.paused) {
      element.pause()
      return
    }
    try {
      setError('')
      await element.play()
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) setError(message(error))
    }
  }

  return <>
    <audio ref={audio} src={audioUrl(recording.id)} preload="metadata"
      onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
      onEnded={() => setPlaying(false)}
      onLoadedMetadata={event => {
        if (Number.isFinite(event.currentTarget.duration)) setDuration(event.currentTarget.duration)
      }}
      onTimeUpdate={event => setPosition(event.currentTarget.currentTime)}
      onError={() => setError('This recording could not be loaded.')} />
    <p className="mt-3 text-sm font-semibold break-words">{recording.title}</p>
    <p className="mt-0.5 text-xs text-muted">{recording.voice}</p>
    <div className="mt-2.5 flex items-center gap-2.5">
      <button type="button" className="grid size-9 shrink-0 place-items-center rounded-full border-0 bg-tint text-accent hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent" aria-label={playing ? 'Pause' : 'Play'} onClick={toggle}>
        <span aria-hidden="true" className={playing
          ? 'h-[11px] w-[9px] border-x-[3px] border-current'
          : 'ml-0.5 h-0 w-0 border-y-[6px] border-l-[9px] border-r-0 border-y-transparent border-l-current'} />
      </button>
      <div className="min-w-0 flex-1">
        <input className="m-0 h-4 w-full cursor-pointer accent-accent" aria-label="Seek audio" aria-valuetext={clock(position) + ' of ' + clock(duration)}
          type="range" min={0} max={duration} step="any" value={Math.min(position, duration)}
          onChange={event => {
            const time = Number(event.currentTarget.value)
            if (audio.current) audio.current.currentTime = time
            setPosition(time)
          }} />
        <div className="flex justify-between gap-2 text-xs text-muted tabular-nums"><span>{clock(position)}</span><span>{clock(duration)}</span></div>
      </div>
    </div>
    {error && <p className="mt-2.5 text-[13px] text-danger break-words" role="alert">{error}</p>}
    <a className="mt-3 flex justify-between rounded-lg border border-border px-2.5 py-2 text-[13px] font-semibold text-accent no-underline hover:bg-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent" href={audioUrl(recording.id) + '?download'}>Download WAV <span aria-hidden="true">↓</span></a>
  </>
}

function App() {
  const deleteDialog = useRef<HTMLDialogElement>(null)
  const previewAudio = useRef<HTMLAudioElement>(null)
  const [text, setText] = useState(() => readLocal('script'))
  const [title, setTitle] = useState(() => readLocal('title'))
  const [voiceId, setVoiceId] = useState(() => readLocal('voice') || 'default')
  const [theme, setTheme] = useState(() => readLocal('theme') || systemTheme())
  const [voices, setVoices] = useState<Voice[]>([])
  const [recordings, setRecordings] = useState<Recording[]>([])
  const [selected, setSelected] = useState<Recording | null>(null)
  const [job, setJob] = useState<Job | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [recordingToDelete, setRecordingToDelete] = useState<Recording | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [libraryError, setLibraryError] = useState('')
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewPlaying, setPreviewPlaying] = useState(false)
  const [previewError, setPreviewError] = useState('')
  const busy = Boolean(active(job))
  const voice = voices.find(voice => voice.id === voiceId)
  const jobId = job?.id
  const words = text.match(/\S+/gu)?.length ?? 0

  useEffect(() => {
    return () => {
      const audio = previewAudio.current
      if (audio) {
        audio.pause()
        audio.removeAttribute('src')
        audio.load()
      }
    }
  }, [voiceId])

  function togglePreview() {
    const audio = previewAudio.current
    if (!audio || !voice) return
    if (previewLoading || !audio.paused) {
      audio.pause()
      if (previewLoading) {
        audio.removeAttribute('src')
        audio.load()
      }
      setPreviewLoading(false)
      setPreviewPlaying(false)
      return
    }
    setPreviewError('')
    setPreviewLoading(true)
    if (!audio.getAttribute('src')) audio.src = '/api/voices/' + encodeURIComponent(voice.id) + '/preview.wav'
    audio.play().catch(error => {
      if (error.name !== 'AbortError') {
        setPreviewError('Could not play this voice sample.')
        setPreviewLoading(false)
      }
    })
  }

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#17171d' : '#f5f4f8')
  }, [theme])

  useEffect(() => {
    if (recordingToDelete && !deleteDialog.current?.open) deleteDialog.current?.showModal()
  }, [recordingToDelete])

  useEffect(() => {
    Promise.all([api<Voice[]>('voices'), api<Recording[]>('recordings'), api<Job | null>('job')])
      .then(([available, saved, current]) => {
        setVoices(available)
        setVoiceId(id => available.some(voice => voice.id === id) ? id : 'default')
        const latest = current?.recording
        const library = latest ? [latest, ...saved.filter(item => item.id !== latest.id)] : saved
        setRecordings(library)
        setSelected(library[0] ?? null)
        setJob(current)
      })
      .catch(error => setError(message(error)))
  }, [])

  useEffect(() => {
    if (!busy || !jobId) return
    let disposed = false
    let timer: ReturnType<typeof setTimeout>

    async function update() {
      try {
        const current = await api<Job | null>('job')
        if (disposed) return
        setJob(current)
        if (current?.recording) {
          const recording = current.recording
          setRecordings(saved => [recording, ...saved.filter(item => item.id !== recording.id)])
          setSelected(recording)
        }
        if (!active(current)) return
      } catch {
        if (disposed) return
      }
      timer = setTimeout(update, 350)
    }

    timer = setTimeout(update, 350)
    return () => {
      disposed = true
      clearTimeout(timer)
    }
  }, [busy, jobId])

  async function start() {
    setPending(true)
    setError('')
    try {
      setJob(await api<Job>('job', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, title, voiceId }),
      }))
    } catch (error) {
      setError(message(error))
      const current = await api<Job | null>('job').catch(() => null)
      if (active(current)) setJob(current)
    } finally {
      setPending(false)
    }
  }

  async function cancel() {
    if (!job) return
    setPending(true)
    try {
      await api<Job>('job/' + job.id, { method: 'DELETE' })
    } catch (error) {
      setError(message(error))
    } finally {
      setPending(false)
    }
  }

  async function remove() {
    if (!recordingToDelete) return
    setDeletingId(recordingToDelete.id)
    setLibraryError('')
    try {
      const saved = await api<Recording[]>('recordings/' + recordingToDelete.id, { method: 'DELETE' })
      setRecordings(saved)
      setSelected(current => current?.id === recordingToDelete.id ? saved[0] ?? null : current)
      deleteDialog.current?.close()
    } catch (error) {
      setLibraryError(message(error))
    } finally {
      setDeletingId(null)
    }
  }

  const completion = job ? Math.round(job.completedSegments / job.totalSegments * 100) : 0
  let status = 'Ready'
  if (job?.status === 'running') status = 'Generating segment ' + Math.min(job.completedSegments + 1, job.totalSegments) + ' of ' + job.totalSegments
  if (job?.status === 'saving') status = 'Saving recording…'
  if (job?.status === 'cancelling') status = 'Cancelling…'
  if (job?.status === 'completed') status = 'Saved to recordings'
  if (job?.status === 'cancelled') status = 'Generation cancelled'
  if (job?.status === 'failed') status = 'Generation failed'

  return <>
    <header className="border-b border-border bg-surface">
      <div className="mx-auto flex min-h-[65px] w-[calc(100%-4rem)] max-w-[1120px] items-center justify-between gap-3 max-md:w-[calc(100%-2rem)]">
        <div className="flex items-center gap-2.5 text-[15px] font-bold"><Wave /><span>The Voice Construct</span></div>
        <div className="flex items-center gap-[18px] max-[380px]:gap-[9px]">
          <span className="flex items-center gap-[7px] text-xs text-muted max-[380px]:text-[11px]"><i className="size-[7px] rounded-full bg-success" /> Studio ready</span>
          <button type="button" className="grid size-[35px] place-items-center rounded-[9px] border border-border bg-subtle text-xl leading-none hover:bg-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent" onClick={() => {
            const next = theme === 'dark' ? 'light' : 'dark'
            setTheme(next)
            writeLocal('theme', next)
          }} aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}>
            <span aria-hidden="true">{theme === 'dark' ? '☼' : '☾'}</span>
          </button>
        </div>
      </div>
    </header>

    <main className="mx-auto w-[calc(100%-4rem)] max-w-[1120px] py-10 max-md:w-[calc(100%-2rem)] max-md:pt-7">
      <div className="mb-[25px]">
        <h1 className="text-[clamp(30px,4vw,42px)] leading-[1.1] font-bold tracking-[-0.05em]">Text to speech</h1>
        <p className="mt-[9px] text-sm leading-normal text-muted">Turn scripts, stories, and chapters into spoken audio.</p>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_minmax(280px,330px)] gap-[18px] max-md:grid-cols-1 max-md:gap-3">
        <section className="flex min-w-0 flex-col rounded-[15px] border border-border bg-surface shadow-sm" aria-labelledby="script-heading">
          <div className="flex items-center justify-between gap-2.5 border-b border-border px-5 py-[17px]">
            <h2 className="text-[15px] font-semibold tracking-[-0.015em]" id="script-heading">Script</h2>
            <span className="text-xs text-muted">English</span>
          </div>
          <label className="sr-only" htmlFor="title">Recording title (optional)</label>
          <input id="title" className="mx-5 mt-3 border-0 border-b border-border bg-transparent px-[3px] py-[9px] text-[15px] font-semibold outline-none placeholder:text-muted focus-visible:border-accent" value={title} maxLength={100} placeholder="Recording title (optional)"
            onChange={event => { setTitle(event.target.value); writeLocal('title', event.target.value) }} />
          <label className="sr-only" htmlFor="script">Script text</label>
          <textarea className="mx-5 my-3 min-h-[300px] w-[calc(100%-2.5rem)] flex-1 resize-y border-0 bg-transparent px-[3px] pb-3 pt-1.5 text-base leading-[1.7] outline-none placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent max-md:min-h-[258px]" id="script" value={text} maxLength={maxLength} placeholder="Write or paste your script here…"
            onChange={event => { setText(event.target.value); writeLocal('script', event.target.value) }} />
          <div className="flex items-center justify-between gap-2.5 border-t border-border px-5 py-[13px] text-xs text-muted tabular-nums max-[380px]:px-[14px]">
            <span>{numbers.format(words)} {words === 1 ? 'word' : 'words'}</span>
            <span>{numbers.format(text.length)} / {numbers.format(maxLength)} characters</span>
          </div>
        </section>

        <div className="grid content-start gap-[18px] max-md:gap-3">
          <section className="min-w-0 rounded-[15px] border border-border bg-surface p-[18px] shadow-sm" aria-labelledby="generation-heading">
            <h2 className="text-[15px] font-semibold tracking-[-0.015em]" id="generation-heading">Generation</h2>
            <p className="mb-[18px] mt-1.5 text-xs text-muted">English voice model <span className="ml-1 rounded bg-tint px-[5px] py-0.5 font-semibold text-accent">Q4K</span></p>
            <label className="mb-[7px] block text-[13px] font-semibold" htmlFor="voice">Voice</label>
            <div className="flex gap-2">
              <select className="block min-h-[38px] min-w-0 flex-1 rounded-lg border border-border bg-subtle px-2 py-1.5 text-sm disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent" id="voice" value={voiceId} disabled={!voices.length || busy}
                onChange={event => { setPreviewLoading(false); setPreviewPlaying(false); setPreviewError(''); setVoiceId(event.target.value); writeLocal('voice', event.target.value) }}>
                {!voices.length && <option value="default">Loading voices…</option>}
                {voices.filter(item => item.group === 'default').map(item => <option key={item.id} value={item.id}>{item.name} (default)</option>)}
                {(['female', 'male', 'character'] as const).map(group =>
                  <optgroup key={group} label={{ female: 'Female voices', male: 'Male voices', character: 'Character voices' }[group]}>
                    {voices.filter(item => item.group === group).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </optgroup>
                )}
              </select>
              <button className="min-h-[38px] w-24 shrink-0 rounded-lg border border-border bg-subtle text-xs font-semibold text-ink hover:enabled:bg-tint disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent" type="button" onClick={togglePreview} disabled={!voice} aria-label={(previewLoading ? 'Stop' : previewPlaying ? 'Pause' : 'Play') + ' sample of ' + (voice?.name || 'voice')}>
                <span aria-hidden="true">{previewLoading ? '◼' : previewPlaying ? '❚❚' : '▶'}</span> {previewLoading ? 'Loading' : previewPlaying ? 'Pause' : 'Preview'}
              </button>
            </div>
            <audio ref={previewAudio} onPlaying={() => { setPreviewLoading(false); setPreviewPlaying(true) }} onPause={() => setPreviewPlaying(false)} onEnded={() => setPreviewPlaying(false)} onError={() => { setPreviewLoading(false); setPreviewPlaying(false); setPreviewError('Could not play this voice sample.') }} />
            <p className="mb-3 mt-[7px] h-28 text-xs leading-[1.45] text-muted max-[360px]:h-32">{voice?.description}</p>
            {previewError && <p className="mb-3 text-xs text-danger" role="alert">{previewError}</p>}
            {busy
              ? <button className="flex min-h-10 w-full items-center justify-center gap-[7px] rounded-[9px] border border-border bg-subtle p-2 text-sm font-semibold text-ink hover:enabled:bg-surface hover:enabled:text-danger disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent" type="button" onClick={cancel}
                  disabled={pending || job?.status !== 'running'}>Cancel generation</button>
              : <button className="flex min-h-10 w-full items-center justify-center gap-[7px] rounded-[9px] border border-transparent bg-accent p-2 text-sm font-semibold text-white hover:enabled:bg-accent-hover disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent [[data-theme=dark]_&]:text-[#241939]" type="button" onClick={start}
                  disabled={pending || !voice || !text.trim()}><span className="text-base" aria-hidden="true">✦</span> Generate audio</button>}
            <div className="mt-[17px]">
              <div className="flex justify-between gap-2 text-xs text-muted"><span role="status">{status}</span><span>{completion}%</span></div>
              <progress className="my-[8px] mb-[15px] block h-[5px] w-full appearance-none overflow-hidden rounded-lg border-0 bg-border accent-accent [&::-webkit-progress-bar]:bg-border [&::-webkit-progress-value]:rounded-lg [&::-webkit-progress-value]:bg-accent [&::-moz-progress-bar]:bg-accent" max={100} value={completion} aria-label="Generation progress" />
              <dl className="m-0 grid grid-cols-3 gap-[5px]">
                <div><dt className="text-[11px] text-muted">Elapsed</dt><dd className="mt-1 text-sm font-semibold tabular-nums">{job ? metricTime(job.elapsed) : '—'}</dd></div>
                <div><dt className="text-[11px] text-muted">Audio duration</dt><dd className="mt-1 text-sm font-semibold tabular-nums">{job?.duration ? metricTime(job.duration) : '—'}</dd></div>
                <div><dt className="text-[11px] text-muted" title="Audio duration divided by generation time. Higher is faster.">Generation speed</dt>
                  <dd className="mt-1 text-sm font-semibold tabular-nums">{job?.duration && job.elapsed > 0 ? (job.duration / job.elapsed).toFixed(1) + '×' : '—'}</dd></div>
              </dl>
            </div>
            {(error || job?.error) && <p className="mt-2.5 text-[13px] text-danger break-words" role="alert">{error || job?.error}</p>}
          </section>

          <section className="min-w-0 rounded-[15px] border border-border bg-surface p-[18px] shadow-sm" aria-labelledby="playback-heading">
            <h2 className="text-[15px] font-semibold tracking-[-0.015em]" id="playback-heading">Playback</h2>
            {selected ? <Player key={selected.id} recording={selected} /> : <div className="flex items-center gap-2.5 pt-[14px]">
              <Wave small />
              <p className="text-xs leading-normal text-muted">Generate audio or open a saved recording to listen.</p>
            </div>}
          </section>
        </div>
      </div>

      <section className="mt-[18px] min-w-0 overflow-hidden rounded-[15px] border border-border bg-surface shadow-sm max-md:mt-3" aria-labelledby="recordings-heading">
        <div className="flex items-center justify-between gap-2.5 border-b border-border px-5 py-4">
          <h2 className="text-[15px] font-semibold tracking-[-0.015em]" id="recordings-heading">Recordings</h2>
          <span className="text-xs text-muted">{recordings.length} saved locally</span>
        </div>
        {recordings.length > 0 ? <ul className="m-0 list-none p-0">
          {recordings.map(recording => <li key={recording.id} className={selected?.id === recording.id ? 'flex items-center border-b border-border bg-subtle px-3 py-[5px] last:border-0' : 'flex items-center border-b border-border px-3 py-[5px] last:border-0'}>
            <button type="button" className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg border-0 bg-transparent px-2 py-1.5 text-left hover:bg-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent" aria-pressed={selected?.id === recording.id}
              onClick={() => setSelected(recording)}>
              <span ><Wave small /></span>
              <span className="grid min-w-0 gap-[3px]"><strong className="overflow-hidden text-ellipsis whitespace-nowrap text-[13px]">{recording.title}</strong>
                <span className="overflow-hidden text-ellipsis whitespace-nowrap text-xs text-muted">{recording.voice} · {dates.format(new Date(recording.createdAt))}</span></span>
              <span className="ml-auto text-xs text-muted tabular-nums">{clock(recording.duration)}</span>
            </button>
            <a className="grid h-9 w-8 place-items-center rounded-lg text-lg text-accent no-underline hover:bg-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent" href={audioUrl(recording.id) + '?download'}
              aria-label={'Download ' + recording.title + ' as WAV'} title="Download WAV">↓</a>
            <button type="button" className="rounded-lg px-2 py-2 text-xs font-medium text-danger hover:bg-tint disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              aria-label={'Delete ' + recording.title} disabled={deletingId !== null} onClick={() => {
                setLibraryError('')
                setRecordingToDelete(recording)
              }}>Delete</button>
          </li>)}
        </ul> : <p className="px-5 py-[18px] text-[13px] text-muted">Your generated WAV files will appear here.</p>}
      </section>
    </main>
    <dialog ref={deleteDialog} aria-labelledby="delete-title" aria-describedby="delete-description"
      onClose={() => setRecordingToDelete(null)}
      onCancel={event => { if (deletingId) event.preventDefault() }}
      onClick={event => {
        if (event.target === event.currentTarget && !deletingId) deleteDialog.current?.close()
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-[420px] rounded-2xl border border-border bg-surface p-6 text-ink shadow-2xl backdrop:bg-black/50 backdrop:backdrop-blur-sm">
      <h2 id="delete-title" className="text-lg font-semibold">Delete recording?</h2>
      <p id="delete-description" className="mt-2 text-sm leading-6 text-muted break-words">
        “{recordingToDelete?.title}” and its WAV file will be permanently removed.
      </p>
      {libraryError && <p className="mt-3 text-sm text-danger" role="alert">{libraryError}</p>}
      <div className="mt-6 flex justify-end gap-2">
        <button type="button" autoFocus disabled={deletingId !== null}
          onClick={() => deleteDialog.current?.close()}
          className="rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-subtle disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">Cancel</button>
        <button type="button" disabled={deletingId !== null} onClick={remove}
          className="rounded-lg bg-danger px-4 py-2 text-sm font-semibold text-white hover:brightness-90 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">{deletingId ? 'Deleting…' : 'Delete recording'}</button>
      </div>
    </dialog>
  </>
}

createRoot(document.getElementById('root')!).render(<App />)
