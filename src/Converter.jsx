import TrackDetail, { formatTime } from './TrackDetail.jsx'
import { exportCues } from './cues.js'
import React, { useEffect, useRef, useState } from 'react'
import {
  ArrowRightLeft,
  ArrowRight,
  ChevronDown,
  Check,
  LockKeyhole,
  Moon,
  Sun,
  FolderOpen,
  Play,
  BookOpen,
  X,
  FileMusic,
  Download,
  ChevronRight,
  Settings2,
  Search,
  Info,
  RotateCcw,
  TriangleAlert,
  Music2,
  LoaderCircle,
  ShieldCheck,
} from 'lucide-react'
import { apps, convert, safeName, writeM3U, slash } from './formats.js'
import { load, download, attach, archive } from './files.js'
import { Logo, Art } from './art.jsx'
import { demo } from './demo.js'
import { mergeVirtual } from './virtual.js'

const items = Object.entries(apps)
const other = (id) => (id === 'rb' ? 'serato' : 'rb')
function Picker({ source, value, onChange, locked }) {
  const [open, setOpen] = useState(false),
    wrap = useRef(),
    trigger = useRef()
  const app = apps[value],
    label = source ? 'From' : 'To'
  useEffect(() => {
    if (!open) return
    function dismiss(e) {
      if (!wrap.current?.contains(e.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [open])
  function key(e) {
    if (e.key === 'Escape') {
      setOpen(false)
      trigger.current.focus()
    }
    if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
      e.preventDefault()
      setOpen(true)
      requestAnimationFrame(() => {
        const buttons = [...wrap.current.querySelectorAll('.menu button')]
        const i = buttons.indexOf(document.activeElement)
        if (i === -1) return buttons.at(e.key === 'ArrowDown' ? 0 : -1)?.focus()
        buttons[(i + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length]?.focus()
      })
    }
  }
  return (
    <div
      className="picker"
      ref={wrap}
      onKeyDown={key}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false)
      }}
    >
      <div className="label">
        <span aria-hidden="true">{source ? 'A' : 'B'}</span>
        {label}
      </div>
      <button
        disabled={locked}
        ref={trigger}
        className="choice"
        aria-label={label + ' ' + app.name}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Logo id={value} />
        <span>{app.name}</span>
        <small>{(source ? app.input : app.output).split(',')[0]}</small>
        {!locked && <ChevronDown size={18} />}
      </button>
      {open && (
        <div className="menu">
          {items.map(([id, a]) => (
            <button
              key={id}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onChange(id)
                setOpen(false)
                trigger.current.focus()
              }}
            >
              <Logo id={id} />
              {a.name}
              {value === id ? (
                <Check size={17} />
              ) : (
                <small>{(source ? a.input : a.output).split(',')[0]}</small>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
function Guide({ id, close }) {
  const ref = useRef(),
    [active, set] = useState(id)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby="help"
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="guide">
        <div className="row">
          <h2 id="help">Format guide</h2>
          <button className="icon" aria-label="Close guide" onClick={close}>
            <X />
          </button>
        </div>
        <p>
          Choose your source and destination, then load a playlist. Review the tracks and download a
          new file to import into your DJ app.
        </p>
        {items.map(([key, a]) => (
          <div className="helpItem" key={key}>
            <button aria-expanded={active === key} onClick={() => set(active === key ? '' : key)}>
              <Logo id={key} />
              {a.name}
              <ChevronDown size={18} />
            </button>
            {active === key && (
              <div className="helpText">
                <b>Source · {a.input}</b>
                <p>{a.from}</p>
                <b>Destination · {a.output}</b>
                <p>{a.to}</p>
                <p>{a.note}</p>
              </div>
            )}
          </div>
        ))}
        <div className="notice">
          <ShieldCheck />{' '}
          <span>
            Files stay in this browser tab. Audio is never resampled or re-encoded. Keep your
            original exports and check cue timing before performing.
          </span>
        </div>
      </div>
    </dialog>
  )
}
function Drop({ source, onLoad, onDemo, busy, error }) {
  const input = useRef(),
    [drag, setDrag] = useState(false)
  return (
    <>
      <input
        type="file"
        ref={input}
        hidden
        multiple
        accept=".xml,.crate,.nml,.m3u,.m3u8,.db,.sqlite,.json"
        onChange={(e) => {
          onLoad([...e.target.files])
          e.target.value = ''
        }}
      />
      <div
        className={'drop ' + (drag ? 'drag' : '')}
        onDragOver={(e) => {
          e.preventDefault()
          setDrag(true)
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setDrag(false)
        }}
        onDrop={(e) => {
          e.preventDefault()
          setDrag(false)
          onLoad([...e.dataTransfer.files])
        }}
        onClick={() => !busy && input.current.click()}
      >
        <Art />
        <h2>
          {busy ? 'Reading playlist…' : drag ? 'Release to import' : 'Drop your playlist here'}
        </h2>
        <p>
          {apps[source].name} <span className="dot">·</span> {apps[source].input}{' '}
          {apps[source].input.includes(',') ? 'files' : 'file'}
        </p>
        <div className="actions">
          <button
            className="primary"
            disabled={busy}
            onClick={(e) => {
              e.stopPropagation()
              input.current.click()
            }}
          >
            {busy ? <LoaderCircle className="spin" /> : <FolderOpen />}Choose file
          </button>
          <button
            className="secondary"
            disabled={busy}
            onClick={(e) => {
              e.stopPropagation()
              onDemo()
            }}
          >
            <Play size={16} />
            Try demo
          </button>
        </div>
      </div>
      {error && (
        <div className="notice warn" role="alert">
          <TriangleAlert />
          {error}
        </div>
      )}
    </>
  )
}
function Preview({ data, to, reset }) {
  const [index, select] = useState(0)
  const option = data.options[index]
  return (
    <>
      <div className="row loaded">
        <FileMusic />
        <strong>{data.filename}</strong>
        <button className="link" onClick={reset}>
          <RotateCcw />
          Start over
        </button>
      </div>
      {data.options.length > 1 && (
        <label className="field">
          Playlist
          <select value={index} onChange={(e) => select(+e.target.value)}>
            {data.options.map((o, i) => (
              <option key={i} value={i}>
                {o.name} ({o.tracks.length})
              </option>
            ))}
          </select>
        </label>
      )}
      <Review key={index} option={option} data={data} to={to} />
    </>
  )
}
function DatabaseMerge({ tracks }) {
  const ref = useRef()
  const [busy, wait] = useState(false),
    [status, message] = useState('')
  async function merge(file) {
    if (!file) return
    wait(true)
    try {
      const result = await mergeVirtual(file, tracks)
      download(result.xml, 'database-merged.xml')
      message(
        result.added +
          ' new tracks, ' +
          result.matched +
          ' matches. Kept ' +
          result.conflicts +
          ' existing cue or grid positions in conflicting slots.',
      )
    } catch (error) {
      message(error.message)
    } finally {
      wait(false)
    }
  }
  return (
    <details>
      <summary>
        <FileMusic />
        Merge with a VirtualDJ database
        <ChevronDown />
      </summary>
      <p>
        Select a backup of database.xml. Matching paths keep existing tags and occupied cue slots.
        Missing tracks, tags and cue slots are added to a separate XML copy. Close VirtualDJ and
        back up your library before trying the merged database.
      </p>
      <input
        type="file"
        accept=".xml"
        hidden
        ref={ref}
        onChange={(e) => {
          merge(e.target.files[0])
          e.target.value = ''
        }}
      />
      <button className="secondary" disabled={busy} onClick={() => ref.current.click()}>
        {busy ? 'Merging…' : 'Choose database and save copy'}
      </button>
      {status && <p role="status">{status}</p>}
    </details>
  )
}
function countLabel(count, noun) {
  return count + ' ' + noun + (count === 1 ? '' : 's')
}
function Review({ data, option, to }) {
  const [tracks, setTracks] = useState(option.tracks),
    [name, setName] = useState(option.name),
    [query, search] = useState(''),
    [detail, expand] = useState(-1),
    [limit, more] = useState(50)
  const [fromPath, from] = useState(''),
    [toPath, dest] = useState(''),
    [busy, wait] = useState(false),
    [copies, setCopies] = useState([]),
    [audio, setAudio] = useState(new Map()),
    [status, message] = useState(''),
    [saved, save] = useState(''),
    [failure, fail] = useState('')
  const input = useRef()
  const result = tracks.map((t) =>
    (fromPath || toPath) && slash(t.path).startsWith(slash(fromPath))
      ? { ...t, path: toPath + slash(t.path).slice(fromPath.length) }
      : t,
  )
  const matched = result.filter((t, i) => t !== tracks[i]).length
  const visible = result
    .map((t, i) => ({ t, i }))
    .filter(({ t }) =>
      (t.title + ' ' + t.artist + ' ' + t.path).toLowerCase().includes(query.toLowerCase()),
    )
  const cues = tracks.flatMap((t) => t.cues)
  const app = apps[to],
    filename = safeName(name) + app.output
  const warnings = [
    data.warning,
    option.missing ? option.missing + ' playlist references were missing from the collection.' : '',
    data.demo ? 'Demo tracks use example paths. No audio files are included.' : '',
    result.some((t) => !/^([a-z]:[\\/]|[\\/]|[a-z]+:\/\/)/i.test(t.path)) &&
    !['serato', 'mixxx'].includes(to)
      ? 'Relative paths detected. Set a path prefix below so your DJ app can locate the music.'
      : '',
    tracks.some((t) =>
      exportCues(t.cues, ['vdj', 'mixxx', 'serato'].includes(to)).some((c, i) => c !== t.cues[i]),
    )
      ? 'Some loops share a pad with a cue or use the second bank. Export maps these to available pads 1–8, or unnumbered markers when full. Your JSON backup keeps the original slots.'
      : '',
    cues.some((c) => c.slot > 7 && (!c.end || c.slot >= 16))
      ? 'Some cues are above slot 8 and may be skipped by your player.'
      : '',
    to === 'vdj' && result.some((t) => !t.bpm && t.cues.some((c) => c.end))
      ? 'Loop lengths without BPM cannot transfer to VirtualDJ.'
      : '',
    to === 'serato' &&
    new Set(result.map((t) => slash(t.path).match(/^(?:[a-z]:|\/Volumes\/[^/]+)/i)?.[0] || '/'))
      .size > 1
      ? 'Serato crates are volume-relative. Split this playlist by music drive before using it.'
      : '',
  ].filter(Boolean)
  async function matchAudio(files) {
    if (!files.length) return
    wait(true)
    message('')
    try {
      // Keep other matches when adding music from a different folder.
      // A replacement is always evaluated against the original playlist.
      const selected = new Set(files.map((file) => file.name.toLowerCase()))
      const previous = [...audio.values()].filter((file) => !selected.has(file.name.toLowerCase()))
      const res = await attach([...files, ...previous], option.tracks)
      setTracks(res.tracks)
      setCopies(res.copies)
      setAudio(res.audio)
      save('')
      message(res.message)
    } catch (e) {
      message(e.message)
    } finally {
      wait(false)
    }
  }
  function clearAudio() {
    setAudio(new Map())
    setTracks(option.tracks)
    setCopies([])
    message('')
    save('')
  }
  async function zip() {
    wait(true)
    try {
      download(await archive(copies), safeName(name) + '-tagged.zip')
    } catch (e) {
      message(e.message)
    } finally {
      wait(false)
    }
  }
  function send() {
    fail('')
    try {
      download(convert(to, name.trim(), result), filename)
      save(to + filename)
    } catch (e) {
      fail(e.message)
    }
  }
  return (
    <div className="review">
      <label className="field">
        Playlist name
        <input
          value={name}
          onChange={(e) => {
            setName(e.target.value)
            save('')
          }}
          maxLength={150}
        />
      </label>
      <div className="summary">
        <strong>
          {tracks.length} track{tracks.length !== 1 ? 's' : ''}
        </strong>{' '}
        · {countLabel(cues.filter((c) => c.slot >= 0 && !c.end).length, 'hot cue')} ·{' '}
        {countLabel(cues.filter((c) => c.end).length, 'loop')} ·{' '}
        {countLabel(cues.filter((c) => c.slot < 0 && !c.end).length, 'memory cue')}
      </div>
      <div className="table">
        <div className="search">
          <Search />
          <input
            placeholder="Search tracks"
            aria-label="Search tracks"
            value={query}
            onChange={(e) => {
              search(e.target.value)
              expand(-1)
            }}
          />
        </div>
        <div className="tr th">
          <span>#</span>
          <span>Track / Artist</span>
          <span>BPM</span>
          <span>Key</span>
          <span>Cues</span>
          <span>Time</span>
        </div>
        <div className="scroll">
          {visible.slice(0, limit).map(({ t, i }) => (
            <React.Fragment key={i}>
              <button
                className="tr"
                aria-expanded={detail === i}
                onClick={() => expand(detail === i ? -1 : i)}
              >
                <span>{i + 1}</span>
                <span>
                  <b>{t.title}</b>
                  <small>{t.artist || 'Unknown artist'}</small>
                </span>
                <span>{+t.bpm.toFixed(2) || '—'}</span>
                <span>{t.key || '—'}</span>
                <span>{t.cues.length}</span>
                <span>{t.duration ? formatTime(t.duration) : '—'}</span>
                <ChevronRight size={15} />
              </button>
              {detail === i && <TrackDetail track={t} file={audio.get(tracks[i].path)} />}
            </React.Fragment>
          ))}
          {!visible.length && <p>No tracks match your search.</p>}
          {visible.length > limit && (
            <button className="link" onClick={() => more(limit + 50)}>
              Show more tracks
            </button>
          )}
        </div>
      </div>
      {warnings.map((w) => (
        <div className="notice warn" key={w}>
          <TriangleAlert />
          {w}
        </div>
      ))}
      <details>
        <summary>
          <Settings2 />
          Replace path prefix
          <ChevronDown />
        </summary>
        <p>
          Leave Find blank to add a prefix to every path. Include the trailing slash. Open a track
          above to check the result.
        </p>
        <div className="paths">
          <label className="field">
            Find
            <input
              value={fromPath}
              onChange={(e) => {
                from(e.target.value)
                save('')
              }}
              placeholder="Users/dj/Music/"
            />
          </label>
          <label className="field">
            Replace with
            <input
              value={toPath}
              onChange={(e) => {
                dest(e.target.value)
                save('')
              }}
              placeholder="D:/Music/"
            />
          </label>
        </div>
        {(fromPath || toPath) && <p>{matched} paths changed</p>}
      </details>
      <details>
        <summary>
          <Music2 />
          Audio files and cue tags
          <ChevronDown />
        </summary>
        <p>
          Match WAV, AIFF, or MP3 files by unique filename. Read ID3 and Serato Markers2 for tracks
          without cues, or create copies with playlist cues replacing their cue and loop tags. Only
          numbered slots 1–8 transfer. Open a matched track to seek on the timeline or press a cue
          pad to listen. Press the active pad again to pause.
        </p>
        <p>
          For Serato or Mixxx, import the extracted copies at the playlist paths. Keep originals
          backed up. No resampling, bit-depth changes, or re-encoding.
        </p>
        <input
          type="file"
          ref={input}
          hidden
          accept=".mp3,.wav,.aif,.aiff,.aifc"
          multiple
          onChange={(e) => {
            matchAudio([...e.target.files])
            e.target.value = ''
          }}
        />
        <div className="audioActions">
          <button className="secondary" disabled={busy} onClick={() => input.current.click()}>
            {busy ? 'Processing…' : audio.size ? 'Match more files' : 'Match audio files'}
          </button>
          {!!audio.size && (
            <button className="link" disabled={busy} onClick={clearAudio}>
              Clear matches
            </button>
          )}
        </div>
        {status && <p role="status">{status}</p>}
        {!!copies.length && (
          <button className="link" disabled={busy} onClick={zip}>
            <Download />
            Download tagged copies ({copies.length})
          </button>
        )}
      </details>
      {to === 'vdj' && <DatabaseMerge tracks={result} />}
      <div className="notice">
        <Info />
        <span>
          <b>
            {app.name} · {app.output}
          </b>
          <br />
          {app.note}
        </span>
      </div>
      <div className="exports">
        <button className="primary" disabled={busy || !name.trim()} onClick={send}>
          <Download />
          Export {app.output}
        </button>
        {to === 'vdj' && (
          <button
            className="secondary"
            onClick={() => download(writeM3U(result), safeName(name) + '.m3u')}
          >
            Download .m3u
          </button>
        )}
        <button
          className="link"
          onClick={() =>
            download(
              JSON.stringify(
                { format: 'AnyPlaylist/1', source: data.source, name, tracks: result },
                null,
                2,
              ),
              safeName(name) + '.json',
            )
          }
        >
          <Download />
          Save full backup
        </button>
      </div>
      {failure && (
        <div className="notice warn" role="alert">
          {failure}
        </div>
      )}
      {saved === to + filename && (
        <div className="notice success" role="status">
          <Check />
          <span>
            <b>Download started · {filename}</b>
            <br />
            {app.to}
          </span>
        </div>
      )}
    </div>
  )
}
export default function App() {
  const [source, setSource] = useState('rb'),
    [to, setTo] = useState('serato'),
    [guide, help] = useState(''),
    [data, setData] = useState(null),
    [error, setError] = useState(''),
    [busy, loading] = useState(false)
  const [dark, toggle] = useState(true)
  useEffect(() => {
    try {
      toggle(localStorage.getItem('deck-theme') !== 'light')
    } catch {}
  }, [])
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    try {
      localStorage.setItem('deck-theme', dark ? 'dark' : 'light')
    } catch {}
  }, [dark])
  function pick(id) {
    if (id === to) setTo(source === id ? other(id) : source)
    setSource(id)
    setError('')
  }
  function target(id) {
    if (!data && id === source) setSource(to === source ? other(id) : to)
    setTo(id)
    setError('')
  }
  async function open(files) {
    if (!files.length || busy) return
    loading(true)
    setError('')
    try {
      const lib = await load(files, source)
      pick(lib.source)
      setData({ ...lib, filename: files.map((f) => f.name).join(' + ') })
    } catch (e) {
      setError(e.message || 'Unable to open this file.')
    } finally {
      loading(false)
    }
  }
  return (
    <>
      <header>
        <nav>
          <div className="brand">
            <img src="/mark.svg" alt="" />
            AnyPlaylist
          </div>
          <button className="help" onClick={() => help(source)}>
            <BookOpen />
            Format guide
          </button>
          <span className="divider" />
          <button
            className="icon"
            aria-label={dark ? 'Use light theme' : 'Use dark theme'}
            onClick={() => toggle(!dark)}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
        </nav>
      </header>
      <main className={data ? 'preview' : ''}>
        <section className="intro">
          <h1>{data ? 'Review playlist' : 'DJ playlist converter'}</h1>
          <p>
            {data
              ? 'Check your tracks and cue points before exporting.'
              : 'Move playlists, hot cues, and metadata between DJ software.'}
          </p>
        </section>
        <section className="card">
          <div className="route">
            <Picker source value={source} onChange={pick} locked={!!data || busy} />
            {data ? (
              <div className="swap fixed">
                <ArrowRight />
              </div>
            ) : (
              <button
                className="swap"
                disabled={busy}
                aria-label="Swap source and destination"
                onClick={() => {
                  setSource(to)
                  setTo(source)
                  setError('')
                }}
              >
                <ArrowRightLeft />
              </button>
            )}
            <Picker value={to} onChange={target} locked={busy} />
          </div>
          {data ? (
            <Preview
              data={data}
              to={to}
              reset={() => {
                setData(null)
                setError('')
                window.scrollTo(0, 0)
              }}
            />
          ) : (
            <Drop
              source={source}
              error={error}
              busy={busy}
              onLoad={open}
              onDemo={() =>
                setData({
                  ...demo(source),
                  filename: 'Midnight Session' + apps[source].input.split(',')[0],
                  demo: true,
                })
              }
            />
          )}
          <div className="privacy">
            <LockKeyhole />
            Files are processed locally in your browser
          </div>
        </section>
        {!data && (
          <section className="supported">
            <div className="caption">Supported software</div>
            <div className="logos">
              {items.map(([id, a]) => (
                <button key={id} onClick={() => help(id)}>
                  <Logo id={id} />
                  {a.name}
                </button>
              ))}
            </div>
          </section>
        )}
      </main>
      {guide && <Guide id={guide} close={() => help('')} />}
    </>
  )
}
