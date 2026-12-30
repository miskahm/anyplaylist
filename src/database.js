// Read-only SQLite table b-trees. Never execute SQL from an uploaded database.
const utf8 = new TextDecoder()
const view = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength)
const bad = () => {
  throw Error(
    'Incomplete or unsupported SQLite library. Close the DJ app, then choose a fresh database copy.',
  )
}
function variable(b, i) {
  let n = 0
  for (let k = 0; k < 9; k++) {
    if (i >= b.length) bad()
    const c = b[i++]
    if (k === 8) return [n * 256 + c, i]
    n = n * 128 + (c & 127)
    if (c < 128) return [n, i]
  }
}
function record(bytes, decoder) {
  let [start, i] = variable(bytes, 0),
    pos = start
  const row = [],
    data = view(bytes)
  if (start > bytes.length) bad()
  while (i < start) {
    let type
    ;[type, i] = variable(bytes, i)
    const length =
      type < 12 ? [0, 1, 2, 3, 4, 6, 8, 8, 0, 0, 0, 0][type] : Math.floor((type - 12) / 2)
    if (pos + length > bytes.length) bad()
    let value = null
    if (type > 11) {
      const b = bytes.subarray(pos, pos + length)
      value = type % 2 ? decoder.decode(b) : b
    } else if (type === 7) value = data.getFloat64(pos)
    else if (type === 8 || type === 9) value = type - 8
    else if (type > 0 && type < 7) {
      value = data.getInt8(pos)
      for (let j = 1; j < length; j++) value = value * 256 + bytes[pos + j]
    }
    row.push(value)
    pos += length
  }
  return row
}
function tables(b) {
  if (b.length < 100) bad()
  const v = view(b),
    size = v.getUint16(16) === 1 ? 65536 : v.getUint16(16),
    usable = size - b[20]
  if (usable < 480 || size & (size - 1) || b.length % size) bad()
  const decoder = new TextDecoder(['utf-8', 'utf-8', 'utf-16le', 'utf-16be'][v.getUint32(56)])
  function* rows(first) {
    const queue = [first],
      seen = new Set()
    function offset(p) {
      if (!p || p * size > b.length || seen.has(p)) bad()
      seen.add(p)
      return (p - 1) * size
    }
    while (queue.length) {
      const p = queue.pop(),
        base = offset(p),
        h = base + (p === 1 ? 100 : 0),
        branch = b[h] === 5,
        count = v.getUint16(h + 3)
      if ((!branch && b[h] !== 13) || count > usable / 2) bad()
      if (branch) queue.push(v.getUint32(h + 8))
      for (let i = 0; i < count; i++) {
        const cell = base + v.getUint16(h + (branch ? 12 : 8) + 2 * (branch ? count - i - 1 : i))
        if (branch) {
          queue.push(v.getUint32(cell))
          continue
        }
        const [length, k] = variable(b, cell),
          [id, start] = variable(b, k)
        if (length > b.length || length > 128 * 1024 * 1024) bad()
        let payload
        if (length <= usable - 35) payload = b.subarray(start, start + length)
        else {
          const min = Math.floor(((usable - 12) * 32) / 255) - 23,
            calc = min + ((length - min) % (usable - 4))
          let local = calc <= usable - 35 ? calc : min,
            next = v.getUint32(start + local)
          payload = new Uint8Array(length)
          payload.set(b.subarray(start, start + local))
          while (local < length) {
            const page = offset(next),
              amount = Math.min(usable - 4, length - local)
            payload.set(b.subarray(page + 4, page + 4 + amount), local)
            local += amount
            next = v.getUint32(page)
          }
        }
        yield [id, record(payload, decoder)]
      }
    }
  }
  const schema = new Map()
  for (const [, r] of rows(1)) {
    if (r[0] !== 'table' || typeof r[4] !== 'string') continue
    let sql = r[4],
      cols = [],
      depth = 0,
      quote = '',
      start = sql.indexOf('(') + 1
    for (let j = start; j < sql.length; j++) {
      const c = sql[j]
      if (quote) {
        if (c === quote) quote = ''
        continue
      }
      if ('"\'`['.includes(c)) {
        quote = c === '[' ? ']' : c
        continue
      }
      if (c === '(') depth++
      if ((c === ',' || c === ')') && depth === 0) {
        const field = sql
          .slice(start, j)
          .trim()
          .split(/\s/)[0]
          .replace(/["\[\]`']/g, '')
          .toLowerCase()
        if (!['constraint', 'unique', 'foreign', 'primary', 'check'].includes(field))
          cols.push(field)
        start = j + 1
        if (c === ')') break
      }
      if (c === ')') depth--
    }
    schema.set(r[1].toLowerCase(), { cols, page: r[3] })
  }
  return function* table(key) {
    if (!schema.has(key)) return
    const { cols, page } = schema.get(key)
    for (const [id, row] of rows(page)) {
      const obj = Object.create(null)
      cols.forEach((c, i) => (obj[c] = row[i]))
      obj.id ??= id
      yield obj
    }
  }
}
const rgb = (n) => (n == null ? undefined : [(n >> 16) & 255, (n >> 8) & 255, n & 255])
function mixxx(table) {
  const paths = new Map(),
    byId = new Map(),
    lists = new Map()
  for (const r of table('track_locations')) paths.set(r.id, r.location)
  for (const r of table('library')) {
    if (r.mixxx_deleted || !paths.get(r.location)) continue
    byId.set(r.id, {
      ...r,
      path: paths.get(r.location),
      comments: r.comment,
      key: r.key || r.key_text,
      sampleRate: r.samplerate,
      number: r.tracknumber,
      rating: r.rating * 51,
      plays: r.timesplayed,
      cues: [],
    })
  }
  let skipped = 0
  for (const c of table('cues')) {
    const t = byId.get(c.track_id)
    if (!t || c.position < 0 || ![1, 2, 4].includes(c.type)) continue
    if (!t.sampleRate) {
      skipped++
      continue
    }
    const rate = 2 * t.sampleRate
    t.cues.push({
      name: c.label,
      slot: c.hotcue,
      start: c.position / rate,
      end: c.length > 0 ? (c.position + c.length) / rate : 0,
      color: rgb(c.color),
    })
  }
  for (const r of table('playlists')) if (!r.hidden) lists.set(r.id, { name: r.name, items: [] })
  for (const r of table('playlisttracks')) lists.get(r.playlist_id)?.items.push(r)
  return {
    source: 'mixxx',
    tracks: [...byId.values()],
    lists: [...lists.values()].map((l) => ({
      name: l.name,
      tracks: l.items.sort((a, b) => a.position - b.position).map((r) => byId.get(r.track_id)),
    })),
    warning: skipped ? skipped + ' cues lacked sample rates and were skipped.' : '',
  }
}
async function unpack(b) {
  if (!b?.length) return
  const size = view(b).getUint32(0)
  if (size > 4 * 1024 * 1024) bad()
  const reader = new Blob([b.subarray(4)])
    .stream()
    .pipeThrough(new DecompressionStream('deflate'))
    .getReader()
  const result = new Uint8Array(size)
  let i = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    if (i + value.length > size) {
      await reader.cancel()
      bad()
    }
    result.set(value, i)
    i += value.length
  }
  if (i !== size) bad()
  return view(result)
}
function engineMarkers(v, rate, loop) {
  if (!v || !rate) return []
  const cues = [],
    count = Number(v.getBigInt64(0, loop))
  if (count < 0 || count > 64) bad()
  let i = 8
  for (let slot = 0; slot < count; slot++) {
    const len = v.getUint8(i++),
      name = utf8.decode(new Uint8Array(v.buffer, v.byteOffset + i, len))
    i += len
    const start = v.getFloat64(i, loop) / rate
    i += 8
    const end = loop ? v.getFloat64(i, true) / rate : 0
    const enabled = loop ? v.getUint8(i + 8) && v.getUint8(i + 9) : start >= 0
    if (loop) i += 10
    const color = rgb(v.getUint32(i))
    i += 4
    if (enabled && start >= 0) cues.push({ name, slot, start, end, color })
  }
  return cues
}
// Engine DJ stores alternating major/minor keys in circle-of-fifths order.
const engineKeys = 'C Am G Em D Bm A F#m E C#m B G#m F# D#m Db Bbm Ab Fm Eb Cm Bb Gm F Dm'.split(
  ' ',
)
async function engine(table) {
  const byId = new Map(),
    lists = new Map()
  let skipped = 0
  // Database2 stores performance blobs either in Track or in a related
  // PerformanceData table. Stream both to avoid retaining overview waveforms.
  async function performance(r, t) {
    if (!t) return

    try {
      const track = await unpack(r.trackdata)
      const beat = await unpack(r.beatdata)
      const rate = track?.getFloat64(0) || r.samplerate || beat?.getFloat64(0)
      if (!rate) {
        if (r.quickcues || r.loops) skipped++
        return
      }
      t.sampleRate = rate
      if (track) t.duration = Number(track.getBigInt64(8)) / rate || t.duration
      t.cues = engineMarkers(await unpack(r.quickcues), rate, false)
      const loops = engineMarkers(r.loops?.length ? view(r.loops) : null, rate, true)
      t.cues.push(...loops)
      if (beat) {
        let i = 17
        for (let grid = 0; grid < 2 && i + 8 <= beat.byteLength; grid++) {
          const count = Number(beat.getBigInt64(i))
          i += 8
          if (count < 0 || count > 100000 || i + 24 * count > beat.byteLength) break
          const points = []
          for (let j = 0; j < count; j++, i += 24) {
            const start = beat.getFloat64(i, true) / rate,
              beats = beat.getInt32(i + 16, true)
            const bpm =
              j + 1 < count && beats > 0
                ? (60 * beats) / (beat.getFloat64(i + 24, true) / rate - start)
                : t.bpm
            if (bpm > 0 && Number.isFinite(bpm)) points.push({ start, bpm })
          }
          if (points.length) t.grid = points
        }
      }
    } catch {
      skipped++
    }
  }
  for (const r of table('track')) {
    if (!r.path) continue
    const t = {
      path: r.path,
      title: r.title,
      artist: r.artist,
      album: r.album,
      genre: r.genre,
      bpm: r.bpmanalyzed || r.bpm,
      key: engineKeys[r.key] || (typeof r.key === 'string' ? r.key : ''),
      composer: r.composer,
      remixer: r.remixer,
      number: r.playorder,
      size: r.filebytes,
      rating: r.rating > 0 ? Math.min(5, Math.round(r.rating / 20)) * 51 : 0,
      comments: r.comment,
      year: r.year,
      label: r.label,
      duration: r.length,
      bitrate: r.bitrate,
      cues: [],
      grid: [],
    }
    byId.set(r.id, t)
    if (r.trackdata || r.quickcues || r.loops || r.beatdata) await performance(r, t)
  }
  for (const r of table('performancedata')) {
    // SQLite returns NULL in the record for INTEGER PRIMARY KEY aliases.
    await performance(r, byId.get(r.trackid ?? r.id))
  }
  for (const r of table('playlist')) lists.set(r.id, { name: r.title || r.name, items: new Map() })
  for (const r of table('playlistentity')) lists.get(r.listid)?.items.set(r.id, r)
  const options = []
  for (const l of lists.values()) {
    const targets = new Set(Array.from(l.items.values(), (r) => r.nextentityid)),
      tracks = []
    for (const start of [...l.items.keys()].sort(
      (a, b) => Number(targets.has(a)) - Number(targets.has(b)),
    )) {
      let id = start
      while (l.items.has(id)) {
        const r = l.items.get(id)
        l.items.delete(id)
        tracks.push(byId.get(r.trackid))
        id = r.nextentityid
      }
    }
    options.push({ name: l.name, tracks })
  }
  return {
    source: 'engine',
    tracks: [...byId.values()],
    lists: options,
    warning: skipped
      ? skipped + ' tracks had unreadable performance data. Check cues before export.'
      : '',
  }
}
export async function readDatabase(bytes) {
  const table = tables(bytes)
  if (!table('library').next().done) return mixxx(table)
  if (!table('track').next().done) return engine(table)
  throw Error('Choose a populated Mixxx mixxxdb.sqlite or Engine DJ Database2/m.db.')
}
