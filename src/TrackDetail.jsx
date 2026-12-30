import React, { useEffect, useRef, useState } from 'react'
import { Play, Pause, Volume2, VolumeX, Repeat2, Flag } from 'lucide-react'

const palette = [
  '#65ceff',
  '#ff9a4f',
  '#cc7cff',
  '#bdfa4e',
  '#ff7498',
  '#73dec4',
  '#f8c857',
  '#7895ff',
]
const paint = (cue, i) =>
  cue.color ? 'rgb(' + cue.color.join(',') + ')' : palette[(cue.slot >= 0 ? cue.slot : i) % 8]
const seconds = (n) => n.toFixed(3) + 's'
const label = (cue) => (cue.slot < 0 ? 'Memory' : (cue.end ? 'Loop ' : 'Cue ') + (cue.slot + 1))

export function formatTime(n) {
  return Math.floor(n / 60) + ':' + String(Math.floor(n % 60)).padStart(2, '0')
}

export default function TrackDetail({ track: t, file }) {
  const ref = useRef(),
    box = useRef()
  const [duration, setDuration] = useState(0),
    [time, setTime] = useState(0),
    [running, setRunning] = useState(false),
    [muted, setMuted] = useState(false),
    [volume, setVolume] = useState(1),
    [error, setError] = useState(''),
    [active, setActive] = useState(-1)
  useEffect(() => {
    const row = box.current.previousElementSibling
    const container = box.current.parentElement
    container.scrollTop += row.getBoundingClientRect().top - container.getBoundingClientRect().top
  }, [])
  useEffect(() => {
    setError('')
    setActive(-1)
    setDuration(0)
    setTime(0)
    setRunning(false)
    if (!file) return
    const el = ref.current,
      url = URL.createObjectURL(file)
    el.src = url
    return () => {
      el.pause()
      el.removeAttribute('src')
      el.load()
      URL.revokeObjectURL(url)
    }
  }, [file])
  // Some media backends report the previous volume while paused.
  // Keep the fader responsive and reapply its value when playback starts.
  useEffect(() => {
    if (!ref.current) return
    ref.current.volume = volume
    ref.current.muted = muted
  }, [volume, muted, running, file])
  const playing = t.cues[active]
  const looping = playing?.end > 0 && playing.end <= duration && playing.start >= 0
  useEffect(() => {
    const audio = ref.current
    if (!audio || !looping) return
    let frame
    function repeat() {
      if (!audio.paused && audio.currentTime >= playing.end) audio.currentTime = playing.start
      frame = requestAnimationFrame(repeat)
    }
    frame = requestAnimationFrame(repeat)
    return () => cancelAnimationFrame(frame)
  }, [playing, looping])
  const length = duration || t.duration
  const position = (value) => Math.max(0, Math.min(100, (value / length) * 100)) + '%'
  async function audition(c, i = -1) {
    const audio = ref.current
    if (!audio || !duration || c?.start >= duration) return
    if ((!c || active === i) && !audio.paused) {
      audio.pause()
      return
    }
    if (c) audio.currentTime = Math.max(0, c.start)
    setActive(i)
    setError('')
    try {
      await audio.play()
    } catch (e) {
      if (e.name === 'AbortError') return
      setActive(-1)
      setError('Playback unavailable in this browser. You can still export the track.')
    }
  }
  return (
    <div ref={box} className="trackInfo">
      <b>{t.path}</b>
      <p>
        {[
          t.artist,
          t.album,
          t.genre,
          t.year || '',
          t.bpm ? t.bpm + ' BPM' : '',
          t.key,
          t.sampleRate ? t.sampleRate + ' Hz' : '',
          t.bitDepth ? t.bitDepth + '-bit' : '',
          t.grid.length
            ? t.grid.length + (t.grid.length === 1 ? ' grid marker' : ' grid markers')
            : '',
          t.comments,
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {length > 0 && (t.cues.length > 0 || duration > 0) && (
        <div className="timeline">
          <div role="img" aria-label="Cue timeline">
            {t.cues.map((c, j) => (
              <span
                key={j}
                title={label(c) + ' · ' + seconds(c.start)}
                style={{
                  '--marker': paint(c, j),
                  left: position(c.start),
                  width: c.end ? position(c.end - c.start) : '2px',
                }}
              />
            ))}
          </div>
          {duration > 0 && (
            <input
              type="range"
              aria-label="Seek preview"
              aria-valuetext={formatTime(time) + ' of ' + formatTime(duration)}
              min="0"
              max={duration}
              step="0.01"
              value={time}
              onChange={(e) => {
                const next = e.target.valueAsNumber
                setActive(-1)
                setTime(next)
                ref.current.currentTime = next
              }}
            />
          )}
        </div>
      )}
      {file && (
        <div className="listen" role="group" aria-label={'Preview ' + t.title}>
          <audio
            ref={ref}
            hidden
            preload="metadata"
            onLoadedMetadata={(e) => {
              const { duration } = e.target
              if (Number.isFinite(duration)) setDuration(duration)
            }}
            onTimeUpdate={(e) => setTime(e.target.currentTime)}
            onPlay={() => setRunning(true)}
            onPause={(e) => {
              setRunning(false)
              if (!e.target.ended || !looping) setActive(-1)
            }}
            onEnded={() => {
              // A saved loop can end on the final sample, before the next animation frame.
              if (looping) audition(playing, active)
            }}
            onError={() =>
              setError('This browser cannot preview the matched audio. Export is still available.')
            }
          />
          <button
            aria-label={running ? 'Pause preview' : 'Play preview'}
            className="transport"
            disabled={!duration}
            onClick={() => audition()}
          >
            {running ? <Pause /> : <Play />}
          </button>
          <span>
            <b>{formatTime(time)}</b> / {formatTime(duration)}
          </span>
          <button
            aria-label={muted ? 'Unmute preview' : 'Mute preview'}
            onClick={() => setMuted(!muted)}
          >
            {muted ? <VolumeX /> : <Volume2 />}
          </button>
          <input
            type="range"
            aria-label="Preview volume"
            min="0"
            max="100"
            value={muted ? 0 : Math.round(volume * 100)}
            onChange={(e) => {
              const next = e.target.valueAsNumber
              setMuted(next === 0)
              if (next > 0) setVolume(next / 100)
            }}
          />
        </div>
      )}
      {error && <p role="status">{error}</p>}
      {t.cues.length ? (
        <div className="pads">
          {t.cues.map((c, j) => {
            const canPlay = !!file && !!duration && c.start < duration
            const Tag = canPlay ? 'button' : 'div'
            return (
              <Tag
                key={j}
                className="pad"
                style={{ '--marker': paint(c, j) }}
                {...(canPlay
                  ? {
                      onClick: () => audition(c, j),
                      'aria-pressed': active === j,
                      'aria-label': 'Preview ' + label(c) + ' at ' + seconds(c.start),
                    }
                  : {})}
              >
                <strong>
                  {c.end ? <Repeat2 /> : <Flag />}
                  {label(c)}
                  {c.name ? ' · ' + c.name : ''}
                </strong>
                <small>
                  {seconds(c.start)}
                  {c.end ? ' – ' + seconds(c.end) : ''}
                </small>
              </Tag>
            )
          })}
        </div>
      ) : (
        <span>No cue data</span>
      )}
      {duration > 0 && t.cues.some((c) => c.start >= duration || c.end > duration) && (
        <p role="status">
          Some cues extend past the matched audio. Check the filename and version.
        </p>
      )}
    </div>
  )
}
