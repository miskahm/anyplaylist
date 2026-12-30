// Native FLAC, RFC 9639 section 8. Only the Vorbis comment block is
// rewritten. Audio, seek tables, artwork and other blocks stay in Blob slices.
const text = new TextDecoder()
const encoder = new TextEncoder()
const envelope = (name) => 'application/octet-stream\0\0Serato ' + name + '\0'
const keys = {
  TITLE: 'title',
  ARTIST: 'artist',
  ALBUM: 'album',
  GENRE: 'genre',
  BPM: 'bpm',
  INITIALKEY: 'key',
  DATE: 'year',
  LABEL: 'label',
  COMMENT: 'comments',
  TRACKNUMBER: 'number',
  COMPOSER: 'composer',
}
const le = (n) => Uint8Array.of(n, n >>> 8, n >>> 16, n >>> 24)
const blockHeader = (n, last) => Uint8Array.of(last ? 132 : 4, n >>> 16, n >>> 8, n)

function readField(name, raw) {
  const prefix = envelope(name)
  const binary = atob(text.decode(raw).replace(/\s/g, ''))
  if (!binary.startsWith(prefix)) throw Error('Unrecognized FLAC Serato tag.')
  return Uint8Array.from(binary.slice(prefix.length), (c) => c.charCodeAt(0))
}

function encodeField(name, payload) {
  let binary = envelope(name)
  for (let i = 0; i < payload.length; i += 8192)
    binary += String.fromCharCode(...payload.subarray(i, i + 8192))
  return btoa(binary)
    .replace(/=+$/, '')
    .match(/.{1,72}/g)
    .join('\n')
}

function readComments(data, tags) {
  const view = new DataView(data.buffer)
  let pos = 0
  function uint32() {
    if (pos + 4 > data.length) throw Error('Incomplete FLAC comment length.')
    const n = view.getUint32(pos, true)
    pos += 4
    return n
  }
  function field() {
    const n = uint32()
    if (pos + n > data.length) throw Error('Truncated FLAC comment.')
    const value = data.subarray(pos, pos + n)
    pos += n
    return value
  }
  const vendor = field(),
    count = uint32(),
    fields = []
  if (count > 100000) throw Error('Too many FLAC comments.')
  let marker, markerKey, markerIndex, beatGrid
  for (let i = 0; i < count; i++) {
    const raw = field(),
      sep = raw.indexOf(61)
    if (sep <= 0) throw Error('Invalid FLAC comment.')
    const name = text.decode(raw.subarray(0, sep))
    const key = name.toUpperCase()
    fields.push(raw)
    if (key === 'SERATO_MARKERS_V2') {
      if (marker) throw Error('Multiple Serato marker fields in FLAC.')
      marker = readField('Markers2', raw.subarray(sep + 1))
      markerKey = name
      markerIndex = fields.length - 1
    }
    if (key === 'SERATO_BEATGRID') {
      // An unknown grid must be kept intact, even if it can't be previewed.
      try {
        beatGrid = readField('BeatGrid', raw.subarray(sep + 1))
      } catch {
        beatGrid = new Uint8Array()
      }
    }
    if (!Object.hasOwn(keys, key)) continue
    let value = text.decode(raw.subarray(sep + 1))
    if (key === 'DATE') value = value.slice(0, 4)
    if (key === 'TRACKNUMBER') value = value.split('/')[0]
    const prop = keys[key]
    if (key === 'ARTIST' && tags.artist) tags.artist += ' / ' + value
    else tags[prop] ??= value
  }
  if (pos !== data.length) throw Error('Unexpected trailing FLAC comment data.')
  return { vendor, fields, marker, markerKey, markerIndex, beatGrid }
}

export async function inspectFlac(file) {
  const bytes = async (offset, n) =>
    new Uint8Array(await file.slice(offset, offset + n).arrayBuffer())
  const first = await bytes(0, 42)
  if (first.length !== 42 || text.decode(first.subarray(0, 4)) !== 'fLaC')
    throw Error('Requires native FLAC with an fLaC header.')
  const stream = new DataView(first.buffer, 8)
  const format = stream.getUint32(10)
  const sampleRate = format >>> 12,
    bitDepth = ((format >>> 4) & 31) + 1
  const samples = (format & 15) * 2 ** 32 + stream.getUint32(14)
  if (!sampleRate || bitDepth < 4) throw Error('Invalid FLAC audio format.')
  const tags = { sampleRate, bitDepth, duration: samples / sampleRate }
  let pos = 4,
    lastStart,
    lastType,
    comments
  for (let count = 0; ; count++) {
    if (count > 10000 || pos + 4 > file.size) throw Error('Incomplete FLAC metadata.')
    const h = await bytes(pos, 4)
    const type = h[0] & 127,
      last = !!(h[0] & 128)
    const length = h[1] * 65536 + h[2] * 256 + h[3],
      end = pos + 4 + length
    if (end > file.size || type === 127 || (pos === 4 ? type !== 0 || length !== 34 : type === 0))
      throw Error('Invalid FLAC metadata block.')
    if (type === 4) {
      if (comments) throw Error('Multiple FLAC comment blocks.')
      const content = readComments(await bytes(pos + 4, length), tags)
      comments = { ...content, start: pos, end, last }
    }
    lastStart = pos
    lastType = type
    pos = end
    if (last) break
  }
  const audio = await bytes(pos, 2)
  if (audio[0] !== 255 || (audio[1] & 254) !== 248) throw Error('Missing FLAC audio frames.')
  function withSeratoTags(payload, grid, track) {
    const vendor = comments?.vendor ?? encoder.encode('AnyPlaylist')
    const fields = [...(comments?.fields ?? [])]
    for (const [key, prop] of Object.entries(keys)) {
      if (Object.hasOwn(tags, prop) || !track[prop]) continue
      fields.push(encoder.encode(key + '=' + track[prop]))
    }
    if (payload) {
      const field =
        (comments?.markerKey ?? 'serato_markers_v2') + '=' + encodeField('Markers2', payload)
      fields[comments?.markerIndex ?? fields.length] = encoder.encode(field)
    }
    if (grid) fields.push(encoder.encode('serato_beatgrid=' + encodeField('BeatGrid', grid)))
    const parts = [le(vendor.length), vendor, le(fields.length)]
    for (const field of fields) parts.push(le(field.length), field)
    const data = new Blob(parts)
    if (data.size > 0xffffff) throw Error('Tagged FLAC comment would exceed the format limit.')
    // For streams with no comments, clear the former last-block flag and
    // append one terminal comment block immediately before the first frame.
    const prefix = comments
      ? [file.slice(0, comments.start)]
      : [file.slice(0, lastStart), Uint8Array.of(lastType), file.slice(lastStart + 1, pos)]
    return new Blob(
      [
        ...prefix,
        blockHeader(data.size, comments?.last ?? true),
        data,
        file.slice(comments?.end ?? pos),
      ],
      { type: 'audio/flac' },
    )
  }
  return { tags, marker: comments?.marker, beatGrid: comments?.beatGrid, withSeratoTags }
}
