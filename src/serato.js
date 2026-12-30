import { readBeatGrid, writeBeatGrid } from './beatgrid.js'
import { inspectFlac } from './flac.js'
import { exportCues } from './cues.js'
// Crate integers and strings are big-endian. ID3 tag sizes use sync-safe integers.
const enc = new TextEncoder(),
  text = (b) => new TextDecoder().decode(b)
const bytes = (...a) => Uint8Array.of(...a)
const join = (...parts) => {
  const result = new Uint8Array(parts.reduce((n, x) => n + x.length, 0))
  let pos = 0
  for (const part of parts) {
    result.set(part, pos)
    pos += part.length
  }
  return result
}
const be = (n) => bytes(n >>> 24, n >>> 16, n >>> 8, n)
const read = (b, i = 0) => new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(i)
function wide(s) {
  const b = new Uint8Array(s.length * 2)
  for (let i = 0; i < s.length; i++) {
    b[i * 2] = s.charCodeAt(i) >> 8
    b[i * 2 + 1] = s.charCodeAt(i)
  }
  return b
}
const chunk = (id, data) => join(enc.encode(id), be(data.length), data)
function* chunks(b) {
  for (let i = 0; i < b.length;) {
    if (i + 8 > b.length) throw Error('Incomplete Serato record.')
    const key = text(b.subarray(i, i + 4)),
      length = read(b, i + 4)
    i += 8
    if (length > b.length - i) throw Error('Truncated crate. Select a complete .crate file.')
    yield [key, b.subarray(i, i + length)]
    i += length
  }
}
export function readCrate(b) {
  const tracks = []
  if (text(b.subarray(0, 4)) !== 'vrsn') throw Error('Invalid Serato crate header.')
  for (const [key, data] of chunks(b)) {
    if (key !== 'otrk') continue
    for (const [k, d] of chunks(data))
      if (k === 'ptrk') {
        if (d.length % 2) throw Error('Invalid track path encoding.')
        tracks.push({ path: new TextDecoder('utf-16be').decode(d).replace(/\0+$/, '') })
      }
  }
  return tracks
}
export function writeCrate(tracks) {
  const records = [chunk('vrsn', wide('1.0/Serato ScratchLive Crate'))]
  for (const t of tracks) {
    const path = t.path.replaceAll('\\', '/').replace(/^(?:[a-z]:\/|\/Volumes\/[^/]+\/|\/)/i, '')
    records.push(chunk('otrk', chunk('ptrk', wide(path))))
  }
  return new Blob(records, { type: 'application/octet-stream' })
}
const syncSize = (n) => bytes((n >> 21) & 127, (n >> 14) & 127, (n >> 7) & 127, n & 127)
const syncRead = (b, i) => b[i] * 2097152 + b[i + 1] * 16384 + b[i + 2] * 128 + b[i + 3]
const header = bytes(1, 1)
function markers(payload) {
  if (payload[0] !== 1 || payload[1] !== 1) throw Error('Unknown Serato Markers2 version.')
  let s = text(payload.subarray(2)).split('\0')[0].replace(/\s/g, '')
  if (s.length % 4 === 1) s += 'A'
  const data = Uint8Array.from(atob(s), (x) => x.charCodeAt(0)),
    entries = []
  if (data[0] !== 1 || data[1] !== 1) throw Error('Invalid Markers2 data.')
  for (let i = 2; i < data.length && data[i];) {
    const end = data.indexOf(0, i)
    if (end === -1 || end + 5 > data.length) throw Error('Invalid marker record.')
    const key = text(data.subarray(i, end)),
      length = read(data, end + 1)
    if (end + 5 + length > data.length) throw Error('Truncated marker.')
    entries.push({ key, data: data.subarray(end + 5, end + 5 + length) })
    i = end + 5 + length
  }
  return entries
}
function decodeCue({ key, data }) {
  const loop = key === 'LOOP',
    offset = loop ? 20 : 12,
    color = loop ? 15 : 7
  return {
    name: text(data.subarray(offset)).split('\0')[0],
    slot: data[1],
    start: read(data, 2) / 1000,
    end: loop ? read(data, 6) / 1000 : 0,
    color: Array.from(data.subarray(color, color + 3)),
  }
}
function encodeCue(c) {
  const rgb = c.color || [204, 0, 0],
    start = be(Math.round(c.start * 1000))
  let name = ''
  for (const char of c.name) {
    if (enc.encode(name + char).length > 50) break
    name += char
  }
  const label = enc.encode(name + '\0')
  return {
    key: c.end ? 'LOOP' : 'CUE',
    data: join(
      bytes(0, c.slot),
      start,
      c.end ? join(be(Math.round(c.end * 1000)), be(0xffffffff)) : bytes(),
      bytes(0, ...rgb, 0, 0),
      label,
    ),
  }
}
function markerPayload(entries) {
  const data = join(header, ...entries.map((e) => chunk(e.key + '\0', e.data)), bytes(0))
  let s = ''
  for (let i = 0; i < data.length; i += 8192) s += String.fromCharCode(...data.slice(i, i + 8192))
  const base = enc.encode(
    btoa(s)
      .replace(/=+$/, '')
      .match(/.{1,72}/g)
      .join('\n'),
  )
  return join(header, base, new Uint8Array(Math.max(1, 468 - base.length)))
}
const readString = (b, encoding) =>
  new TextDecoder(
    encoding === 1 && b[0] === 254 && b[1] === 255
      ? 'utf-16be'
      : ['windows-1252', 'utf-16le', 'utf-16be', 'utf-8'][encoding] || 'utf-8',
  )
    .decode(b)
    .replace(/\0+$/, '')
const tagNames = {
  TIT2: 'title',
  TPE1: 'artist',
  TALB: 'album',
  TCON: 'genre',
  TKEY: 'key',
  TBPM: 'bpm',
  TPUB: 'label',
  TYER: 'year',
}
async function inspectID3(file, container = false) {
  const h = new Uint8Array(await file.slice(0, 10).arrayBuffer())
  const tagged = text(h.subarray(0, 3)) === 'ID3',
    version = tagged ? h[3] : 3,
    length = tagged ? syncRead(h, 6) : 0
  if (!tagged && !container && !(h[0] === 255 && (h[1] & 224) === 224))
    throw Error('Missing MP3 header.')
  if (![3, 4].includes(version) || (tagged && h[5])) throw Error('Requires plain ID3v2.3 or v2.4.')
  if (length > 32 * 1024 * 1024 || (tagged && length + 10 > file.size))
    throw Error('Invalid ID3 length.')
  const b = new Uint8Array(await file.slice(10, length + 10).arrayBuffer())
  let frames = [],
    tags = {},
    entries = [],
    beatGrid,
    markerFrame,
    legacy = false
  for (let i = 0; i < b.length && b[i];) {
    const id = text(b.subarray(i, i + 4)),
      size = version === 4 ? syncRead(b, i + 4) : read(b, i + 4)
    if (!/^[A-Z0-9]{4}$/.test(id) || i + 10 + size > b.length || b[i + 9])
      throw Error('Unsupported ID3 frame.')
    const d = b.subarray(i + 10, i + 10 + size)
    if (tagNames[id]) tags[tagNames[id]] = readString(d.subarray(1), d[0])
    let replace = false
    if (id === 'GEOB') {
      const mime = d.indexOf(0, 1)
      let pos = mime + 1
      const string = () => {
        const start = pos,
          step = [1, 2].includes(d[0]) ? 2 : 1
        while (pos < d.length && (d[pos] || (step === 2 && d[pos + 1]))) pos += step
        const s = readString(d.subarray(start, pos), d[0])
        pos += step
        return s
      }
      string()
      const description = string()
      if (description === 'Serato BeatGrid') beatGrid = d.subarray(pos)
      if (description === 'Serato Markers2') {
        if (markerFrame) throw Error('Multiple Serato marker frames. Copy skipped.')
        markerFrame = b.subarray(i, i + 10 + size)
        entries = markers(d.subarray(pos))
        replace = true
      }
      if (description === 'Serato Markers_') legacy = true
    }
    if (!replace) frames.push(b.subarray(i, i + 10 + size))
    i += 10 + size
  }
  const cues = entries.filter((e) => ['CUE', 'LOOP'].includes(e.key)).map(decodeCue)
  return {
    tags,
    cues,
    legacy,
    grid: readBeatGrid(beatGrid),
    hasGrid: !!beatGrid,
    markerFrame,
    frames,
    version,
    entries,
    audio: file.slice(tagged ? length + 10 : 0),
  }
}
export function taggedCopy(meta, track) {
  const slots = new Set(),
    usable = []
  for (const cue of exportCues(track.cues, true)) {
    if (cue.start < 0 || cue.slot < 0 || cue.slot > 7 || slots.has([!!cue.end, cue.slot].join()))
      continue
    slots.add([!!cue.end, cue.slot].join())
    usable.push(encodeCue(cue))
  }
  if (meta.legacy && usable.length)
    throw Error('Legacy Markers_ would override the new cues. This copy was skipped.')
  const grid = meta.hasGrid ? undefined : writeBeatGrid(track.grid)
  if (!usable.length && !grid)
    throw Error('No numbered cues in slots 1–8 or transferable beatgrid.')
  const markers = usable.length
    ? markerPayload([...meta.entries.filter((e) => !['CUE', 'LOOP'].includes(e.key)), ...usable])
    : undefined
  if (meta.withSeratoTags) return meta.withSeratoTags(markers, grid, track)
  const frames = [...meta.frames]
  function addTag(name, data) {
    const payload = join(enc.encode('\0application/octet-stream\0\0Serato ' + name + '\0'), data)
    frames.push(
      join(
        enc.encode('GEOB'),
        meta.version === 4 ? syncSize(payload.length) : be(payload.length),
        bytes(0, 0),
        payload,
      ),
    )
  }
  if (markers) addTag('Markers2', markers)
  else if (meta.markerFrame) frames.push(meta.markerFrame)
  if (grid) addTag('BeatGrid', grid)
  // Preserve existing text frames, adding only absent tags to the copy.
  for (const [id, key] of Object.entries(tagNames)) {
    if (
      !track[key] ||
      Object.hasOwn(meta.tags, key) ||
      track[key] === String(meta.filename || '').replace(/\.[^.]*$/, '')
    )
      continue
    const s = String(track[key])
    const data =
      meta.version === 4 ? join(bytes(3), enc.encode(s)) : join(bytes(1, 254, 255), wide(s))
    frames.push(
      join(
        enc.encode(id),
        meta.version === 4 ? syncSize(data.length) : be(data.length),
        bytes(0, 0),
        data,
      ),
    )
  }
  const length = frames.reduce((n, f) => n + f.length, 0)
  const id3 = new Blob([enc.encode('ID3'), bytes(meta.version, 0, 0), syncSize(length), ...frames])
  if (meta.wrap) return meta.wrap(id3)
  return new Blob([id3, meta.audio], { type: 'audio/mpeg' })
}

// RIFF/WAVE and FORM/AIFF store ID3 inside a sized, even-aligned chunk.
// Copy every other byte range by Blob.slice. Never decode or rebuild PCM.
async function inspectContainer(file) {
  const get = async (start, len) =>
    new Uint8Array(await file.slice(start, start + len).arrayBuffer())
  const h = await get(0, 12),
    magic = text(h.slice(0, 4)),
    kind = text(h.slice(8))
  const wav = magic === 'RIFF' && kind === 'WAVE'
  if (!wav && !(magic === 'FORM' && ['AIFF', 'AIFC'].includes(kind)))
    throw Error('Requires standard RIFF WAV or FORM AIFF.')
  const size = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(4, wav)
  const pack = (n) => (wav ? be(n).reverse() : be(n))
  if (size(h) + 8 !== file.size) throw Error('Inconsistent container size. Audio left untouched.')
  let before = file.size,
    after = file.size,
    chunkID = wav ? 'id3 ' : 'ID3 ',
    id3 = new Blob(),
    audio = false,
    format = false
  let sampleRate = 0,
    bitDepth = 0
  for (let i = 12, count = 0; i < file.size;) {
    if (++count > 10000 || i + 8 > file.size) throw Error('Invalid audio chunk table.')
    const chunk = await get(i, 8),
      id = text(chunk.slice(0, 4)),
      length = size(chunk),
      next = i + 8 + length + (length % 2)
    if (next > file.size) throw Error('Incomplete audio chunk.')
    if (id.toLowerCase() === 'id3 ') {
      if (before !== file.size) throw Error('Multiple ID3 chunks. Copy skipped.')
      before = i
      after = next
      chunkID = id
      id3 = file.slice(i + 8, i + 8 + length)
      if (text(await get(i + 8, 3)) !== 'ID3') throw Error('Unrecognized ID3 chunk.')
    } else if (id === (wav ? 'data' : 'SSND')) audio = length > 0
    else if (id === (wav ? 'fmt ' : 'COMM') && length >= (wav ? 16 : 18)) {
      format = true
      const info = new DataView((await get(i + 8, Math.min(length, 40))).buffer)
      if (wav) {
        sampleRate = info.getUint32(4, true)
        bitDepth = info.getUint16(14, true)
        if (info.getUint16(0, true) === 65534 && length >= 40)
          bitDepth = info.getUint16(18, true) || bitDepth
      } else {
        bitDepth = info.getUint16(6)
        sampleRate = Number(info.getBigUint64(10)) * 2 ** (info.getUint16(8) - 16383 - 63)
      }
    }
    i = next
  }
  if (!audio || !format) throw Error('Missing audio data or format chunk.')
  const model = await inspectID3(id3, true)
  model.tags.sampleRate = sampleRate
  model.tags.bitDepth = bitDepth
  model.wrap = (tag) => {
    const chunk = new Blob([enc.encode(chunkID), pack(tag.size), tag, new Uint8Array(tag.size % 2)])
    const length = file.size - 8 - (after - before) + chunk.size
    if (length > 0xffffffff) throw Error('Tagged copy would exceed the 32-bit chunk limit.')
    return new Blob(
      [h.slice(0, 4), pack(length), file.slice(8, before), chunk, file.slice(after)],
      { type: wav ? 'audio/wav' : 'audio/aiff' },
    )
  }
  return model
}
export async function inspectAudio(file) {
  if (/\.flac$/i.test(file.name)) {
    const { tags, marker, beatGrid, withSeratoTags } = await inspectFlac(file)
    const entries = marker ? markers(marker) : []
    const cues = entries.filter((e) => ['CUE', 'LOOP'].includes(e.key)).map(decodeCue)
    return {
      tags,
      cues,
      entries,
      grid: readBeatGrid(beatGrid),
      hasGrid: !!beatGrid,
      withSeratoTags,
      filename: file.name,
    }
  }
  const meta = /\.(wav|aiff?|aifc)$/i.test(file.name)
    ? await inspectContainer(file)
    : await inspectID3(file)
  meta.filename = file.name
  return meta
}
