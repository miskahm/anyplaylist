import { exportCues } from './cues.js'
import { readCrate, writeCrate } from './serato.js'
import { readDatabase } from './database.js'

export const apps = {
  rb: {
    name: 'rekordbox',
    input: '.xml',
    output: '.xml',
    from: 'In rekordbox, use File → Export Collection in xml format. Include the playlists you want to move.',
    to: 'Choose this XML as the imported library in rekordbox preferences. Open rekordbox xml in the browser, then import the playlist.',
    note: 'XML carries track metadata, cue names, positions, colors, loops and tempo markers.',
  },
  serato: {
    name: 'Serato DJ',
    input: '.crate',
    output: '.crate',
    from: 'Open Music/_Serato_/Subcrates and pick a .crate. Add the matching audio files after loading to read Serato Markers2 cues.',
    to: 'Quit Serato and back up your library. Place the new legacy crate in _Serato_/Subcrates on the music drive. Use a unique filename. Newer SQLite libraries may require migration.',
    note: 'A crate contains paths and order only. Use tagged audio copies for hot cues and loops. Serato reads metadata from your music.',
  },
  traktor: {
    name: 'Traktor',
    input: '.nml',
    output: '.nml',
    from: 'Right-click a playlist and choose Export Playlist. Choose NML, or select collection.nml from your Traktor folder.',
    to: 'Right-click Playlists in Traktor and choose Import Playlist. Select the NML and prefer imported tags when prompted.',
    note: 'NML keeps cue names, positions and loops, with one BPM per track. Custom cue colors can change.',
  },
  vdj: {
    name: 'VirtualDJ',
    input: '.xml, .m3u, .m3u8',
    output: '.xml',
    from: 'Select VirtualDJ/database.xml for cue data. To filter to one playlist, select its M3U alongside the database.',
    to: 'Save the M3U in your Playlists folder. The XML is a database fragment. Use Merge with a VirtualDJ database to add cue data to a backup copy. Never replace a live library with the fragment.',
    note: 'XML includes tags and cue points. Download the matching M3U for playlist order. Loop lengths use beats.',
  },
  engine: {
    name: 'Engine DJ',
    input: '.db, .m3u, .m3u8',
    output: '.xml',
    from: 'Close Engine DJ and select a copy of Engine Library/Database2/m.db, or use an M3U playlist for track paths only.',
    to: 'In Engine DJ Desktop enable the rekordbox library, then open the exported XML in the rekordbox panel. Choose Hot Cues and import the playlist.',
    note: 'Uses the rekordbox XML importer. Engine DJ may ask you to choose between memory and hot cues.',
  },
  mixxx: {
    name: 'Mixxx',
    input: '.sqlite, .m3u, .m3u8',
    output: '.m3u8',
    from: 'Close Mixxx and choose a copy of mixxxdb.sqlite for cues, or right-click a playlist and export as M3U8 for paths and titles.',
    to: 'Right-click Playlists in Mixxx, choose Import Playlist and select the M3U8. For cues, import the tagged audio copies as new tracks.',
    note: 'M3U8 keeps track paths, titles, artists and order. Hot cues require supported audio tags.',
  },
}
const all = (n, k) => Array.from(n?.getElementsByTagName(k) ?? [])
const child = (n, k) => all(n, k)[0]
const attr = (n, k, d = '') => n?.getAttribute(k) ?? d
const num = (v) => (Number.isFinite(+v) ? +v : 0)
const esc = (s) =>
  String(s)
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
    .replaceAll('\n', '&#10;')
    .replaceAll('\r', '&#13;')
const attrs = (o) =>
  Object.entries(o)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => ' ' + k + '="' + esc(v) + '"')
    .join('')
const leaf = (tag, o) => '<' + tag + attrs(o) + '/>'
const xml = '<?xml version="1.0" encoding="UTF-8"?>\n'
const round = (n) => +n.toFixed(6)
export const slash = (p) => p.replaceAll('\\', '/')
export const basename = (p) => slash(p).split('/').pop()
export const stem = (p) => basename(p).replace(/\.[^.]+$/, '')
export const safeName = (n) =>
  n
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
    .trim()
    .slice(0, 120) || 'Playlist'
function decode(p) {
  try {
    return decodeURIComponent(p)
  } catch {
    return p
  }
}
function pathFromUrl(p) {
  if (!/^file:\/\//i.test(p)) return p
  return decode(p.replace(/^file:\/\/(localhost)?(?=\/)/i, '').replace(/^file:/i, '')).replace(
    /^\/(?=[a-z]:\/)/i,
    '',
  )
}
function url(p) {
  let path = slash(p)
  if (/^[a-z]+:\/\//i.test(path)) return path
  path = path
    .split('/')
    .map((s) => encodeURIComponent(s).replace(/%3A/gi, ':'))
    .join('/')
  return path.startsWith('//')
    ? 'file:' + path
    : 'file://localhost' + (path.startsWith('/') ? '' : '/') + path
}
const folder = (node, tag, key) => {
  let names = []
  for (let p = node; p && p.tagName === tag; p = p.parentNode) {
    let name = attr(p, key)
    if (name && !['ROOT', '$ROOT'].includes(name)) names.unshift(name)
  }
  return names.join(' / ')
}
export function normalize(t) {
  if (typeof t.path !== 'string' || !t.path.trim() || /[\0\n\r]/.test(t.path))
    throw Error('A track has a missing or invalid file path. Check the source file.')
  const track = { path: t.path }
  for (const k of [
    'title',
    'artist',
    'album',
    'genre',
    'key',
    'comments',
    'label',
    'remixer',
    'composer',
    'mix',
    'volume',
    'date',
    'color',
  ])
    track[k] = typeof t[k] === 'string' ? t[k] : ''
  track.title ||= stem(t.path)
  for (const k of [
    'bpm',
    'duration',
    'year',
    'rating',
    'bitrate',
    'sampleRate',
    'bitDepth',
    'size',
    'number',
    'plays',
  ])
    track[k] = num(t[k])
  track.cues = (t.cues || []).map((c) => ({
    name: String(c.name || ''),
    start: num(c.start),
    end: num(c.end) > num(c.start) ? num(c.end) : 0,
    slot: c.slot == null ? -1 : Math.trunc(num(c.slot)),
    type: num(c.type),
    color:
      Array.isArray(c.color) && c.color.length === 3 ? c.color.map((v) => num(v) & 255) : undefined,
  }))
  track.grid = (t.grid || []).map((g) => ({
    start: num(g.start),
    bpm: num(g.bpm) || track.bpm,
    beat: num(g.beat) || 1,
    meter: String(g.meter || '4/4'),
  }))
  return track
}
function rekordbox(root) {
  const tracks = all(child(root, 'COLLECTION'), 'TRACK').map((n) => {
    const a = (k) => attr(n, k)
    return {
      id: a('TrackID'),
      path: pathFromUrl(a('Location')),
      title: a('Name'),
      artist: a('Artist'),
      album: a('Album'),
      genre: a('Genre'),
      key: a('Tonality'),
      bpm: a('AverageBpm'),
      duration: a('TotalTime'),
      year: a('Year'),
      rating: a('Rating'),
      comments: a('Comments'),
      label: a('Label'),
      remixer: a('Remixer'),
      composer: a('Composer'),
      mix: a('Mix'),
      color: a('Colour'),
      date: a('DateAdded'),
      number: a('TrackNumber'),
      plays: a('PlayCount'),
      bitrate: a('BitRate'),
      sampleRate: a('SampleRate'),
      size: a('Size'),
      grid: all(n, 'TEMPO').map((g) => ({
        start: attr(g, 'Inizio'),
        bpm: attr(g, 'Bpm'),
        beat: attr(g, 'Battito'),
        meter: attr(g, 'Metro'),
      })),
      cues: all(n, 'POSITION_MARK').map((c) => ({
        name: attr(c, 'Name'),
        slot: attr(c, 'Num', -1),
        type: attr(c, 'Type'),
        start: attr(c, 'Start'),
        end: attr(c, 'End'),
        color: c.hasAttribute('Red') ? ['Red', 'Green', 'Blue'].map((k) => attr(c, k)) : undefined,
      })),
    }
  })
  const ids = new Map(tracks.map((t) => [t.id, t])),
    paths = new Map(tracks.map((t) => [t.path, t]))
  const lists = all(child(root, 'PLAYLISTS'), 'NODE')
    .filter((n) => attr(n, 'Type') === '1')
    .map((n) => ({
      name: folder(n, 'NODE', 'Name'),
      tracks: all(n, 'TRACK').map(
        (t) => ids.get(attr(t, 'Key')) || paths.get(pathFromUrl(attr(t, 'Key'))),
      ),
    }))
  return { tracks, lists, source: 'rb' }
}
const trKeys = 'C C# D D# E F F# G G# A A# B Cm C#m Dm D#m Em Fm F#m Gm G#m Am A#m Bm'.split(' ')
const trTypes = [0, 1, 2, 3, 4, 0, 0]
function traktor(root) {
  const tracks = all(child(root, 'COLLECTION'), 'ENTRY').map((n) => {
    const loc = child(n, 'LOCATION'),
      dir = attr(loc, 'DIR'),
      vol = attr(loc, 'VOLUME'),
      file = attr(loc, 'FILE'),
      info = child(n, 'INFO'),
      i = (k) => attr(info, k),
      music = child(n, 'MUSICAL_KEY'),
      bpm = attr(child(n, 'TEMPO'), 'BPM')
    let path = dir.replaceAll('/:', '/') + file
    if (/^[A-Za-z]:$/.test(vol)) path = vol + path
    else if (
      vol &&
      !path.startsWith('/Volumes/') &&
      !/^\/(Users|home|Music|media|mnt|var|tmp)\//.test(path) &&
      vol !== 'Macintosh HD'
    )
      path = '/Volumes/' + vol + path
    const cues = [],
      grid = []
    for (const c of all(n, 'CUE_V2')) {
      const kind = num(attr(c, 'TYPE')),
        start = num(attr(c, 'START')) / 1000,
        slot = num(attr(c, 'HOTCUE', -1))
      if (kind === 4) {
        grid.push({ start, bpm })
        if (slot === -1) continue
      }
      cues.push({
        name: attr(c, 'NAME'),
        slot,
        start,
        end: kind === 5 ? start + num(attr(c, 'LEN')) / 1000 : 0,
        type: kind === 5 ? 4 : kind === 4 ? 0 : trTypes[kind],
      })
    }
    return {
      id: vol + dir + file,
      path,
      volume: vol,
      title: attr(n, 'TITLE'),
      artist: attr(n, 'ARTIST'),
      album: attr(child(n, 'ALBUM'), 'TITLE'),
      number: attr(child(n, 'ALBUM'), 'TRACK'),
      genre: i('GENRE'),
      key: i('KEY') || (music ? trKeys[attr(music, 'VALUE')] : ''),
      bpm,
      duration: num(i('PLAYTIME_FLOAT')) || i('PLAYTIME'),
      year: i('RELEASE_DATE').slice(0, 4),
      rating: Math.round(num(i('RANKING')) / 51) * 51,
      comments: i('COMMENT'),
      label: i('LABEL'),
      mix: attr(n, 'MIX'),
      remixer: attr(n, 'REMIXER'),
      plays: i('PLAYCOUNT'),
      bitrate: num(i('BITRATE')) / 1000,
      cues,
      grid,
    }
  })
  const ids = new Map(tracks.map((t) => [t.id, t]))
  const lists = all(child(root, 'PLAYLISTS'), 'PLAYLIST').map((n) => {
    let names = []
    for (let p = n.parentNode; p; p = p.parentNode)
      if (p.tagName === 'NODE' && attr(p, 'NAME') !== '$ROOT') names.unshift(attr(p, 'NAME'))
    return {
      name: names.join(' / '),
      tracks: all(n, 'PRIMARYKEY').map((t) => ids.get(attr(t, 'KEY'))),
    }
  })
  return { tracks, lists, source: 'traktor' }
}
function virtual(root) {
  const tracks = all(root, 'Song').map((n) => {
    const tag = child(n, 'Tags'),
      a = (k) => attr(tag, k),
      scan = child(n, 'Scan'),
      info = child(n, 'Infos'),
      beat = num(attr(scan, 'Bpm')) || num(a('Bpm')),
      bpm = beat ? round(60 / beat) : 0,
      grid = [],
      cues = []
    for (const c of all(n, 'Poi')) {
      let type = attr(c, 'Type').toLowerCase(),
        start = num(attr(c, 'Pos')),
        slot = num(attr(c, 'Num')) - 1
      if (type === 'beatgrid') {
        grid.push({ start, bpm: num(attr(c, 'Bpm')) ? 60 / num(attr(c, 'Bpm')) : bpm })
        continue
      }
      if (type && !['cue', 'loop', 'savedloop'].includes(type)) continue
      const color = num(attr(c, 'Color'))
      cues.push({
        slot,
        name: attr(c, 'Name'),
        start,
        end: start + num(attr(c, 'Size')) * beat,
        color: color ? [(color >> 16) & 255, (color >> 8) & 255, color & 255] : undefined,
      })
    }
    return {
      path: attr(n, 'FilePath'),
      size: attr(n, 'FileSize'),
      title: a('Title'),
      artist: a('Author'),
      album: a('Album'),
      genre: a('Genre'),
      key: a('Key') || attr(scan, 'Key'),
      bpm,
      duration: attr(info, 'SongLength'),
      bitrate: attr(info, 'Bitrate'),
      year: a('Year'),
      rating: num(a('Stars')) * 51,
      comments: a('Comment'),
      label: a('Label'),
      remixer: a('Remixer'),
      number: a('TrackNumber'),
      grid,
      cues,
    }
  })
  return { tracks, lists: [], source: 'vdj' }
}
function m3u(s, source) {
  let info = {},
    tracks = []
  for (let line of s.split(/\r\n?|\n/)) {
    line = line.trim()
    if (line.startsWith('#EXTINF:')) {
      const [duration, ...label] = line.slice(8).split(','),
        parts = label.join(',').split(' - ')
      info = {
        duration: Math.max(0, num(duration)),
        artist: parts.length > 1 ? parts.shift() : '',
        title: parts.join(' - '),
      }
    } else if (line && !line.startsWith('#')) {
      if (!/[\\/]|\.[\w]{2,6}$/.test(line))
        throw Error('This playlist contains invalid track paths.')
      tracks.push({ ...info, path: pathFromUrl(line) })
      info = {}
    }
  }
  return {
    tracks,
    lists: [],
    source: ['vdj', 'engine', 'mixxx'].includes(source) ? source : 'mixxx',
  }
}
export async function readFile(file, preferred) {
  if (!file.size) throw Error('This file is empty. Choose another playlist.')
  if (file.size > 512 * 1024 * 1024)
    throw Error('Choose a file smaller than 512 MB or export a smaller playlist.')
  const bytes = new Uint8Array(await file.arrayBuffer()),
    name = stem(file.name)
  let data
  const head = new TextDecoder().decode(bytes.slice(0, 16))
  if (head.startsWith('vrsn') || /\.crate$/i.test(file.name))
    data = { source: 'serato', tracks: readCrate(bytes), lists: [] }
  else if (head.startsWith('SQLite format 3')) data = await readDatabase(bytes)
  else {
    const s = new TextDecoder(
      bytes[0] === 255 ? 'utf-16le' : bytes[0] === 254 ? 'utf-16be' : 'utf-8',
    )
      .decode(bytes)
      .trim()
    if (s.startsWith('<')) {
      if (/<!DOCTYPE|<!ENTITY/i.test(s))
        throw Error('XML with document type or entity declarations is unsupported.')
      let root
      try {
        root = new DOMParser().parseFromString(s, 'application/xml').documentElement
      } catch {}
      if (!root || root.tagName === 'parsererror' || child(root, 'parsererror'))
        throw Error('Invalid XML. Export the playlist again and retry.')
      if (root.tagName === 'DJ_PLAYLISTS') data = rekordbox(root)
      else if (root.tagName === 'NML') data = traktor(root)
      else if (root.tagName === 'VirtualDJ_Database') data = virtual(root)
    } else if (/\.m3u8?$/i.test(file.name) || s.startsWith('#EXTM3U')) data = m3u(s, preferred)
    else if (/\.json$/i.test(file.name)) {
      let obj
      try {
        obj = JSON.parse(s)
      } catch {}
      if (
        obj?.format === 'AnyPlaylist/1' &&
        Object.hasOwn(apps, obj.source) &&
        Array.isArray(obj.tracks)
      )
        data = { ...obj, lists: [] }
    }
  }
  if (!data)
    throw Error(
      'Unsupported file. Choose a rekordbox XML, Serato crate, Traktor NML, VirtualDJ XML, M3U, library database or AnyPlaylist backup.',
    )
  let { tracks, lists, source } = data
  if (!tracks.length) throw Error('No tracks found. Select a playlist with at least one track.')
  const mapped = new Map(tracks.map((t) => [t, normalize(t)]))
  const options = lists
    .map((l) => ({
      name: l.name || name,
      tracks: l.tracks.map((t) => mapped.get(t)).filter(Boolean),
      missing: l.tracks.filter((t) => !mapped.has(t)).length,
    }))
    .filter((l) => l.tracks.length)
  options.push({
    name: options.length ? 'All tracks' : String(data.name || name),
    tracks: Array.from(mapped.values()),
  })
  return { source, options, warning: data.warning }
}
function collection(tracks) {
  const map = new Map()
  const keys = tracks.map((t) => {
    if (!map.has(t.path)) map.set(t.path, { id: map.size + 1, t })
    return map.get(t.path).id
  })
  return { unique: [...map.values()], keys }
}
function writeRB(name, tracks) {
  const { unique, keys } = collection(tracks)
  return (
    xml +
    '<DJ_PLAYLISTS Version="1.0.0">\n<PRODUCT Name="AnyPlaylist" Version="1.0" Company="AnyPlaylist"/>\n<COLLECTION Entries="' +
    unique.length +
    '">\n' +
    unique
      .map(
        ({ t, id }) =>
          '<TRACK' +
          attrs({
            TrackID: id,
            Name: t.title,
            Artist: t.artist,
            Album: t.album,
            Genre: t.genre,
            AverageBpm: t.bpm,
            TotalTime: Math.round(t.duration),
            Location: url(t.path),
            Tonality: t.key,
            Comments: t.comments,
            Year: t.year,
            Rating: t.rating,
            Label: t.label,
            Remixer: t.remixer,
            Composer: t.composer,
            Mix: t.mix,
            Colour: t.color,
            DateAdded: t.date,
            TrackNumber: t.number,
            PlayCount: t.plays,
            BitRate: t.bitrate,
            SampleRate: t.sampleRate,
            Size: t.size,
          }) +
          '>\n' +
          t.grid
            .map((g) =>
              leaf('TEMPO', { Inizio: g.start, Bpm: g.bpm, Metro: g.meter, Battito: g.beat }),
            )
            .join('') +
          t.cues
            .map((c) =>
              leaf('POSITION_MARK', {
                Name: c.name,
                Type: c.end ? 4 : c.type,
                Start: round(c.start),
                End: c.end ? round(c.end) : undefined,
                Num: c.slot,
                Red: c.color?.[0],
                Green: c.color?.[1],
                Blue: c.color?.[2],
              }),
            )
            .join('') +
          '</TRACK>',
      )
      .join('\n') +
    '\n</COLLECTION>\n<PLAYLISTS><NODE Type="0" Name="ROOT" Count="1"><NODE Type="1" KeyType="0" Name="' +
    esc(name) +
    '" Entries="' +
    tracks.length +
    '">' +
    keys.map((Key) => leaf('TRACK', { Key })).join('') +
    '</NODE></NODE></PLAYLISTS></DJ_PLAYLISTS>'
  )
}
function location(t) {
  const p = slash(t.path),
    drive = p.match(/^[A-Za-z]:/),
    external = p.match(/^\/Volumes\/([^/]+)\//)
  const VOLUME = drive?.[0] || external?.[1] || t.volume || 'Macintosh HD'
  const parts = p
    .slice(drive ? 2 : external ? external[0].length : 0)
    .split('/')
    .filter(Boolean)
  const FILE = parts.pop(),
    DIR = '/:' + parts.map((s) => s + '/:').join('')
  return { DIR, FILE, VOLUME }
}
function writeNML(name, tracks) {
  const { unique, keys } = collection(tracks),
    refs = []
  const entries = unique.map(({ t, id }) => {
    const loc = location(t)
    refs[id] = loc.VOLUME + loc.DIR + loc.FILE
    return (
      '<ENTRY' +
      attrs({ TITLE: t.title, ARTIST: t.artist, MIX: t.mix, REMIXER: t.remixer }) +
      '>' +
      leaf('LOCATION', loc) +
      leaf('ALBUM', { TITLE: t.album, TRACK: t.number || undefined }) +
      leaf('INFO', {
        GENRE: t.genre,
        KEY: t.key,
        LABEL: t.label,
        COMMENT: t.comments,
        RELEASE_DATE: t.year ? t.year + '/1/1' : undefined,
        PLAYTIME: Math.round(t.duration),
        PLAYTIME_FLOAT: t.duration,
        RANKING: t.rating,
        PLAYCOUNT: t.plays,
        BITRATE: t.bitrate * 1000,
      }) +
      (t.bpm ? leaf('TEMPO', { BPM: t.bpm }) : '') +
      (trKeys.includes(t.key) ? leaf('MUSICAL_KEY', { VALUE: trKeys.indexOf(t.key) }) : '') +
      [...t.grid.map((g) => ({ ...g, name: 'Grid', slot: -1, type: 4 })), ...t.cues]
        .map((c) =>
          leaf('CUE_V2', {
            NAME: c.name || 'n.n.',
            DISPL_ORDER: 0,
            TYPE: c.end ? 5 : c.type,
            START: round(c.start * 1000),
            LEN: c.end ? round((c.end - c.start) * 1000) : 0,
            REPEATS: -1,
            HOTCUE: c.slot,
          }),
        )
        .join('') +
      '</ENTRY>'
    )
  })
  return (
    xml +
    '<NML VERSION="19"><HEAD COMPANY="AnyPlaylist" PROGRAM="AnyPlaylist"/><MUSICFOLDERS/><COLLECTION ENTRIES="' +
    unique.length +
    '">\n' +
    entries.join('\n') +
    '</COLLECTION><SETS ENTRIES="0"/><PLAYLISTS><NODE TYPE="FOLDER" NAME="$ROOT"><SUBNODES COUNT="1"><NODE TYPE="PLAYLIST" NAME="' +
    esc(name) +
    '"><PLAYLIST ENTRIES="' +
    tracks.length +
    '" TYPE="LIST" UUID="' +
    crypto.randomUUID().replaceAll('-', '') +
    '">' +
    keys
      .map((k) => '<ENTRY>' + leaf('PRIMARYKEY', { TYPE: 'TRACK', KEY: refs[k] }) + '</ENTRY>')
      .join('') +
    '</PLAYLIST></NODE></SUBNODES></NODE></PLAYLISTS><INDEXING/></NML>'
  )
}
function writeVDJ(tracks) {
  return (
    xml +
    '<VirtualDJ_Database Version="8.5">\n' +
    collection(tracks)
      .unique.map(({ t }) => {
        const beat = t.bpm ? round(60 / t.bpm) : undefined
        return (
          '<Song' +
          attrs({
            FilePath: /^[a-z]:/i.test(t.path) ? slash(t.path).replaceAll('/', '\\') : t.path,
            FileSize: t.size || undefined,
          }) +
          '>' +
          leaf('Tags', {
            Title: t.title,
            Author: t.artist,
            Album: t.album,
            Genre: t.genre,
            Key: t.key,
            Year: t.year || undefined,
            Stars: Math.round(t.rating / 51),
            Comment: t.comments,
            Label: t.label,
            Remixer: t.remixer,
            TrackNumber: t.number || undefined,
          }) +
          leaf('Infos', { SongLength: t.duration, Bitrate: t.bitrate || undefined }) +
          leaf('Scan', { Bpm: beat, Key: t.key }) +
          t.grid
            .map((g) =>
              leaf('Poi', {
                Type: 'beatgrid',
                Pos: g.start,
                Bpm: g.bpm ? round(60 / g.bpm) : beat,
              }),
            )
            .join('') +
          t.cues
            .map((c) =>
              leaf('Poi', {
                Name: c.name,
                Pos: c.start,
                Num: c.slot >= 0 ? c.slot + 1 : undefined,
                Type: c.end ? 'loop' : 'cue',
                Size: c.end && beat ? round(((c.end - c.start) * t.bpm) / 60) : undefined,
                Color: c.color
                  ? 0xff000000 + c.color[0] * 65536 + c.color[1] * 256 + c.color[2]
                  : undefined,
              }),
            )
            .join('') +
          '</Song>'
        )
      })
      .join('\n') +
    '\n</VirtualDJ_Database>'
  )
}
export function writeM3U(tracks) {
  return (
    '#EXTM3U\r\n' +
    tracks
      .map(
        (t) =>
          '#EXTINF:' +
          (Math.round(t.duration) || -1) +
          ',' +
          [t.artist, t.title]
            .filter(Boolean)
            .join(' - ')
            .replace(/[\r\n]/g, ' ') +
          '\r\n' +
          (t.path.startsWith('#') ? './' : '') +
          t.path,
      )
      .join('\r\n') +
    '\r\n'
  )
}
export function convert(target, name, tracks) {
  if (!tracks.length) throw Error('Choose at least one track.')
  if (tracks.some((t) => !t.path.trim() || /[\0\r\n]/.test(t.path)))
    throw Error('A replacement left an invalid path. Check your path settings.')
  if (target === 'serato') return writeCrate(tracks)
  if (target === 'vdj')
    return writeVDJ(tracks.map((t) => ({ ...t, cues: exportCues(t.cues, true) })))
  if (target === 'mixxx') return writeM3U(tracks)
  tracks = tracks.map((t) => ({ ...t, cues: exportCues(t.cues) }))
  if (target === 'traktor') return writeNML(name, tracks)
  return writeRB(name, tracks)
}
