import { basename, stem, slash, readFile, normalize } from './formats.js'
import { inspectAudio, taggedCopy } from './serato.js'

export function download(data, name) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(
    data instanceof Blob ? data : new Blob([data], { type: 'application/octet-stream' }),
  )
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 60000)
}
export async function load(files, source) {
  if (files.length === 1) return readFile(files[0], source)
  const db = files.find((f) => /\.xml$/i.test(f.name)),
    playlist = files.find((f) => /\.m3u8?$/i.test(f.name))
  if (files.length !== 2 || !db || !playlist)
    throw Error(
      'Select one library or playlist at a time. You can also pair a VirtualDJ XML with one M3U.',
    )
  const [library, list] = await Promise.all([readFile(db, source), readFile(playlist, 'vdj')])
  if (library.source !== 'vdj') throw Error('Choose a VirtualDJ database.xml to pair with M3U.')
  const pathKey = (p) => (/^[a-z]:/i.test(p) ? slash(p).toLowerCase() : slash(p))
  const byPath = new Map(library.options.at(-1).tracks.map((t) => [pathKey(t.path), t]))
  let missed = 0
  for (const option of list.options)
    option.tracks = option.tracks.map((t) => {
      const full = byPath.get(pathKey(t.path))
      if (!full) missed++
      return full || t
    })
  return {
    ...list,
    warning: missed ? missed + ' paths had no exact match in the VirtualDJ database.' : '',
  }
}
// macOS and Windows can use different Unicode forms for the same name.
export const audioKey = (name) => name.normalize('NFC').toLowerCase()

export async function attach(files, tracks) {
  const map = new Map(),
    audio = new Map(),
    dupes = new Set(),
    copies = [],
    corrections = [],
    errors = []
  for (const file of files) {
    const key = audioKey(file.name)
    if (map.has(key)) dupes.add(key)
    map.set(key, file)
  }
  const paths = new Map()
  for (const t of tracks) {
    const key = audioKey(basename(t.path))
    if (paths.has(key) && paths.get(key) !== t.path) dupes.add(key)
    paths.set(key, t.path)
  }
  const result = [],
    cache = new Map()
  for (const t of tracks) {
    const key = audioKey(basename(t.path)),
      file = map.get(key)
    if (!file || dupes.has(key) || !/\.(mp3|wav|aiff?|aifc|flac)$/i.test(key)) {
      result.push(t)
      continue
    }
    if (cache.has(key)) {
      result.push(cache.get(key))
      continue
    }
    try {
      const meta = await inspectAudio(file)
      const tags = Object.fromEntries(
        Object.entries(meta.tags).filter(
          ([k, v]) => v && (!t[k] || (k === 'title' && t.title === stem(t.path))),
        ),
      )
      // The audio header describes the actual samples. Library exports can
      // still carry values from an older encode with the same filename.
      let changed = false
      for (const field of ['sampleRate', 'bitDepth']) {
        const value = meta.tags[field]
        if (!Number.isFinite(value) || value <= 0) continue
        if (t[field] && t[field] !== value) changed = true
        tags[field] = value
      }
      if (changed) corrections.push(file.name)
      const grid = t.grid?.length ? t.grid : meta.grid
      const updated = normalize({
        ...t,
        ...tags,
        cues: t.cues.length ? t.cues : meta.cues,
        grid,
        bpm: t.bpm || tags.bpm || grid[0]?.bpm,
      })
      result.push(updated)
      cache.set(key, updated)
      audio.set(t.path, file)
      if (t.cues.length || (t.grid?.length && !meta.hasGrid))
        copies.push({ name: file.name, data: taggedCopy(meta, t) })
      else if (meta.legacy) errors.push(file.name + ': Legacy markers may differ from Markers2.')
    } catch (err) {
      if (!cache.has(key)) result.push(t)
      errors.push(file.name + ': ' + err.message)
    }
  }
  return {
    tracks: result,
    audio,
    copies,
    message:
      audio.size +
      ' of ' +
      files.length +
      ' audio files matched.' +
      (dupes.size ? ' Duplicate filenames skipped.' : '') +
      (corrections.length
        ? ' The audio format differed from the playlist for ' +
          corrections[0] +
          (corrections.length > 1 ? ' and ' + (corrections.length - 1) + ' more' : '') +
          '. Using the sample rate and bit depth from the audio files. Check that you matched the right version.'
        : '') +
      (errors.length ? ' ' + errors[0] : '') +
      (errors.length > 1 ? ' There were ' + errors.length + ' audio warnings in total.' : ''),
  }
}
// STORE-only ZIP: audio frames are copied verbatim, without a codec.
const lookup = Uint32Array.from({ length: 256 }, (_, c) => {
  for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0)
  return c >>> 0
})
const u16 = (n) => Uint8Array.of(n, n >>> 8)
const u32 = (n) => Uint8Array.of(n, n >>> 8, n >>> 16, n >>> 24)
export async function archive(files) {
  const local = [],
    central = []
  let offset = 0
  if (files.length >= 65535 || files.reduce((n, f) => n + f.data.size + 1024, 0) >= 0xffffffff)
    throw Error('Choose a smaller batch of audio files (under 4 GB).')
  for (const { name, data } of files) {
    const filename = new TextEncoder().encode(basename(name))
    let crc = -1
    const stream = data.stream().getReader()
    while (true) {
      const { done, value } = await stream.read()
      if (done) break
      for (const b of value) crc = (crc >>> 8) ^ lookup[(crc ^ b) & 255]
    }
    const common = [
      u16(20),
      u16(2048),
      u16(0),
      u16(0),
      u16(33),
      u32(~crc),
      u32(data.size),
      u32(data.size),
      u16(filename.length),
      u16(0),
    ]
    local.push(u32(0x04034b50), ...common, filename, data)
    central.push(u32(0x02014b50), u16(20), ...common, new Uint8Array(10), u32(offset), filename)
    offset += 30 + filename.length + data.size
  }
  const index = new Blob(central)
  return new Blob(
    [
      ...local,
      index,
      u32(0x06054b50),
      u32(0),
      u16(files.length),
      u16(files.length),
      u32(index.size),
      u32(offset),
      u16(0),
    ],
    { type: 'application/zip' },
  )
}
