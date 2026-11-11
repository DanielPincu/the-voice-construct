import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './style.css'

type Voice = { id: string; name: string; description: string }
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

const maxLength = 500_000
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
  return <span aria-hidden="true" className={small ? 'wave wave-small' : 'wave'}>
    <i /><i /><i /><i /><i />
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
    <p className="track-title">{recording.title}</p>
    <p className="track-voice">{recording.voice}</p>
    <div className="transport">
      <button type="button" className="play" aria-label={playing ? 'Pause' : 'Play'} onClick={toggle}>
        <span aria-hidden="true" className={playing ? 'pause-icon' : 'play-icon'} />
      </button>
      <div className="seek">
        <input aria-label="Seek audio" aria-valuetext={clock(position) + ' of ' + clock(duration)}
          type="range" min={0} max={duration} step="any" value={Math.min(position, duration)}
          onChange={event => {
            const time = Number(event.currentTarget.value)
            if (audio.current) audio.current.currentTime = time
            setPosition(time)
          }} />
        <div className="times"><span>{clock(position)}</span><span>{clock(duration)}</span></div>
      </div>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    <a className="download-button" href={audioUrl(recording.id) + '?download'}>Download WAV <span aria-hidden="true">↓</span></a>
  </>
}

function App() {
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
  const busy = Boolean(active(job))
  const voice = voices.find(voice => voice.id === voiceId)
  const jobId = job?.id
  const words = text.match(/\S+/gu)?.length ?? 0

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#17171d' : '#f5f4f8')
  }, [theme])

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

  const completion = job ? Math.round(job.completedSegments / job.totalSegments * 100) : 0
  let status = 'Ready'
  if (job?.status === 'running') status = 'Generating segment ' + Math.min(job.completedSegments + 1, job.totalSegments) + ' of ' + job.totalSegments
  if (job?.status === 'saving') status = 'Saving recording…'
  if (job?.status === 'cancelling') status = 'Cancelling…'
  if (job?.status === 'completed') status = 'Saved to recordings'
  if (job?.status === 'cancelled') status = 'Generation cancelled'
  if (job?.status === 'failed') status = 'Generation failed'

  return <>
    <header className="topbar">
      <div className="topbar-inner">
        <div className="brand"><Wave /><span>The Voice Construct</span></div>
        <div className="topbar-actions">
          <span className="local"><i /> Local studio</span>
          <button type="button" className="theme" onClick={() => {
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

    <main>
      <div className="intro">
        <h1>Text to speech</h1>
        <p>Turn scripts, stories, and chapters into spoken audio.</p>
      </div>

      <div className="workspace">
        <section className="card script" aria-labelledby="script-heading">
          <div className="script-header">
            <h2 id="script-heading">Script</h2>
            <span className="language">English</span>
          </div>
          <label className="sr-only" htmlFor="title">Recording title (optional)</label>
          <input id="title" className="title-input" value={title} maxLength={100} placeholder="Recording title (optional)"
            onChange={event => { setTitle(event.target.value); writeLocal('title', event.target.value) }} />
          <label className="sr-only" htmlFor="script">Script text</label>
          <textarea id="script" value={text} maxLength={maxLength} placeholder="Write or paste your script here…"
            onChange={event => { setText(event.target.value); writeLocal('script', event.target.value) }} />
          <div className="editor-footer">
            <span>{numbers.format(words)} {words === 1 ? 'word' : 'words'}</span>
            <span>{numbers.format(text.length)} / {numbers.format(maxLength)} characters</span>
          </div>
        </section>

        <div className="inspector">
          <section className="card synthesis" aria-labelledby="generation-heading">
            <h2 id="generation-heading">Generation</h2>
            <p className="model">Phonon-31M English <span>Q8</span></p>
            <label htmlFor="voice">Voice</label>
            <select id="voice" value={voiceId} disabled={!voices.length || busy}
              onChange={event => { setVoiceId(event.target.value); writeLocal('voice', event.target.value) }}>
              {!voices.length && <option value="default">Loading voices…</option>}
              {voices.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
            <p className="voice-description">{voice?.description}</p>
            {busy
              ? <button className="primary cancel" type="button" onClick={cancel}
                  disabled={pending || job?.status !== 'running'}>Cancel generation</button>
              : <button className="primary" type="button" onClick={start}
                  disabled={pending || !voice || !text.trim()}><span className="generate-icon" aria-hidden="true">✦</span> Generate audio</button>}
            <div className="generation-status">
              <div className="status-line"><span role="status">{status}</span><span>{completion}%</span></div>
              <progress max={100} value={completion} aria-label="Generation progress" />
              <dl className="stats">
                <div><dt>Elapsed</dt><dd>{job ? metricTime(job.elapsed) : '—'}</dd></div>
                <div><dt>Audio duration</dt><dd>{job?.duration ? metricTime(job.duration) : '—'}</dd></div>
                <div><dt title="Generation time divided by audio duration. Below 1× is faster than real time.">Real-time factor</dt>
                  <dd>{job?.duration ? (job.elapsed / job.duration).toFixed(2) + '×' : '—'}</dd></div>
              </dl>
            </div>
            {(error || job?.error) && <p className="error" role="alert">{error || job?.error}</p>}
          </section>

          <section className="card player" aria-labelledby="playback-heading">
            <h2 id="playback-heading">Playback</h2>
            {selected ? <Player key={selected.id} recording={selected} /> : <div className="player-empty">
              <Wave small />
              <p>Generate audio or open a saved recording to listen.</p>
            </div>}
          </section>
        </div>
      </div>

      <section className="card library" aria-labelledby="recordings-heading">
        <div className="library-header">
          <h2 id="recordings-heading">Recordings</h2>
          <span>{recordings.length} saved locally</span>
        </div>
        {recordings.length > 0 ? <ul>
          {recordings.map(recording => <li key={recording.id} className={selected?.id === recording.id ? 'selected' : ''}>
            <button type="button" className="recording" aria-pressed={selected?.id === recording.id}
              onClick={() => setSelected(recording)}>
              <span className="recording-icon"><Wave small /></span>
              <span className="recording-text"><strong>{recording.title}</strong>
                <span>{recording.voice} · {dates.format(new Date(recording.createdAt))}</span></span>
              <span className="recording-duration">{clock(recording.duration)}</span>
            </button>
            <a className="row-download" href={audioUrl(recording.id) + '?download'}
              aria-label={'Download ' + recording.title + ' as WAV'} title="Download WAV">↓</a>
          </li>)}
        </ul> : <p className="library-empty">Your generated WAV files will appear here.</p>}
      </section>
    </main>
  </>
}

createRoot(document.getElementById('root')!).render(<App />)
