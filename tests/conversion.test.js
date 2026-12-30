import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DOMParser } from '@xmldom/xmldom'
import { apps, readFile, convert, normalize } from '../src/formats.js'
import { readCrate } from '../src/serato.js'
import { load } from '../src/files.js'
globalThis.DOMParser = DOMParser

const sample = `<?xml version="1.0" encoding="UTF-8"?>
<DJ_PLAYLISTS Version="1.0.0"><COLLECTION Entries="2">
<TRACK TrackID="42" Name="Dance &amp; Soul" Artist="Björk" Album="A" AverageBpm="128.25" TotalTime="334" Rating="204" Location="file://localhost/C:/Music/a%20song%23%25.wav" Tonality="Gm" SampleRate="96000" Comments="a&quot;b">
<TEMPO Inizio="0.123" Bpm="128.25" Metro="4/4" Battito="1"/>
<POSITION_MARK Name="Drop" Type="0" Start="32.456" Num="2" Red="20" Green="40" Blue="190"/>
<POSITION_MARK Name="Vamp" Type="4" Start="64.25" End="68.125" Num="5"/>
<POSITION_MARK Name="Mix" Type="0" Start="104.55" Num="-1"/>
</TRACK>
<TRACK TrackID="7" Name="Night" Artist="DJ" Location="file://localhost/Users/dj/Music/Night.mp3"/>
</COLLECTION><PLAYLISTS><NODE Type="0" Name="ROOT"><NODE Type="0" Name="Main"><NODE Name="Club" Type="1" Entries="3" KeyType="0"><TRACK Key="7"/><TRACK Key="42"/><TRACK Key="7"/></NODE></NODE></NODE></PLAYLISTS></DJ_PLAYLISTS>`
const file = (s, n = 'Export.xml') => new File([s], n)
const library = await readFile(file(sample))
const tracks = library.options[0].tracks
test('rekordbox handles nested playlists, repetition, file URL escapes and metadata', () => {
  assert.equal(library.options[0].name, 'Main / Club')
  assert.deepEqual(
    tracks.map((t) => t.title),
    ['Night', 'Dance & Soul', 'Night'],
  )
  const t = tracks[1]
  assert.equal(t.sampleRate, 96000)
  assert.equal(t.path, 'C:/Music/a song#%.wav')
  assert.deepEqual(
    t.cues.map((c) => c.slot),
    [2, 5, -1],
  )
  assert.equal(t.comments, 'a"b')
  assert.equal(t.grid[0].start, 0.123)
})
for (const target of Object.keys(apps))
  test('export and re-read ' + target, async () => {
    const exported = convert(target, 'Ä & <Party>', tracks)
    const library = await readFile(file(exported, 'test' + apps[target].output), target)
    const list = library.options[0],
      t = list.tracks[1]
    assert.equal(list.tracks.length, target === 'vdj' ? 2 : 3)
    if (['serato', 'mixxx'].includes(target)) {
      assert.equal(t.path, target === 'serato' ? 'Music/a song#%.wav' : tracks[1].path)
      assert.equal(t.cues.length, 0)
      return
    }
    if (target !== 'vdj') assert.equal(list.name, 'Ä & <Party>')
    assert.equal(t.title, 'Dance & Soul')
    assert.equal(t.artist, 'Björk')
    assert.equal(t.comments, 'a"b')
    assert.equal(t.key, 'Gm')
    assert.ok(Math.abs(t.bpm - 128.25) < 0.001)
    assert.equal(t.rating, 204)
    assert.equal(t.cues[0].slot, 2)
    assert.equal(t.cues[0].start, 32.456)
    assert.ok(Math.abs(t.cues[1].end - 68.125) < 0.00001)
    assert.equal(t.cues[2].slot, -1)
    assert.equal(t.grid[0].start, 0.123)
    if (target !== 'traktor') assert.deepEqual(t.cues[0].color, [20, 40, 190])
    if (['rb', 'engine'].includes(target)) assert.equal(t.sampleRate, 96000)
  })
test('NML path, millisecond conversion, loop length and grid position', async () => {
  const raw =
    '<NML VERSION="19"><COLLECTION><ENTRY TITLE="Song"><LOCATION DIR="/:Music/:Sub/:" FILE="a.wav" VOLUME="D:"/><TEMPO BPM="127"/><CUE_V2 NAME="Loop" TYPE="5" START="1234.5" LEN="500" HOTCUE="3"/><CUE_V2 TYPE="4" START="53.25" HOTCUE="-1"/></ENTRY></COLLECTION><PLAYLISTS><NODE NAME="$ROOT"><SUBNODES><NODE NAME="Set"><PLAYLIST><ENTRY><PRIMARYKEY TYPE="TRACK" KEY="D:/:Music/:Sub/:a.wav"/></ENTRY></PLAYLIST></NODE></SUBNODES></NODE></PLAYLISTS></NML>'
  const list = (await readFile(file(raw, 'a.nml'))).options[0],
    t = list.tracks[0]
  assert.equal(list.name, 'Set')
  assert.equal(t.path, 'D:/Music/Sub/a.wav')
  assert.equal(t.cues[0].end, 1.7345)
  assert.equal(t.grid[0].start, 0.05325)
})
test('VirtualDJ matches database cues to M3U order', async () => {
  const raw =
    '<VirtualDJ_Database><Song FilePath="C:\\Music\\Song.wav"><Tags Author="Artist"/><Scan Bpm="0.5"/><Poi Name="Cue 2" Pos="17.436327" Num="2"/></Song></VirtualDJ_Database>'
  const list = await load(
    [file(raw), file('#EXTM3U\nC:/Music/Song.wav\nC:/Music/Other.wav', 'set.m3u')],
    'vdj',
  )
  assert.equal(list.options[0].tracks[0].bpm, 120)
  assert.equal(list.options[0].tracks[0].cues[0].slot, 1)
  assert.match(list.warning, /1 paths/)
})
test('binary Serato record matches fixed big endian fixture', async () => {
  const b = Buffer.from(
    '7672736e0000000200316f74726b000000127074726b0000000a0061002e006d00700033',
    'hex',
  )
  assert.deepEqual(readCrate(b), [{ path: 'a.mp3' }])
  const out = Buffer.from(
    await convert('serato', 'Set', [normalize({ path: 'D:/a.mp3' })]).arrayBuffer(),
  )
  assert.deepEqual(out.subarray(-26), b.subarray(10))
  assert.equal(out.readUInt32BE(4), '1.0/Serato ScratchLive Crate'.length * 2)
})
test('backup preserves normalized fields', async () => {
  const bak = JSON.stringify({ name: 'Club', format: 'AnyPlaylist/1', source: 'rb', tracks })
  const restored = await readFile(file(bak, 'Club.json'))
  assert.deepEqual(restored.options[0].tracks, tracks)
})
test('rejects invalid input and unsafe path newlines', async () => {
  for (const bad of [
    file(''),
    file('not a playlist'),
    file('vrsn...', 'bad.crate'),
    file('<!DOCTYPE a><NML/>'),
    file('{"format":"no"}', 'a.json'),
    file('bogus', 'a.m3u'),
  ])
    await assert.rejects(readFile(bad))
  assert.throws(() => normalize({ path: '/home/test\n#EXTINF:3' }))
})
test('VirtualDJ merge keeps unrelated songs, custom data and existing hot cues', async () => {
  const { XMLSerializer } = await import('@xmldom/xmldom')
  globalThis.XMLSerializer = XMLSerializer
  const { mergeVirtual } = await import('../src/virtual.js')
  const existing =
    '<VirtualDJ_Database Version="8.5"><Song FilePath="C:/Music/a song#%.wav"><Tags Title="Custom"/><Poi Num="3" Name="Mine" Pos="12"/><Other A="1"/></Song><Song FilePath="D:/test.mp3"/></VirtualDJ_Database>'
  const merged = await mergeVirtual(file(existing), tracks)
  assert.equal(merged.matched, 1)
  assert.equal(merged.added, 1)
  assert.equal(merged.conflicts, 1)
  assert.match(merged.xml, /Custom/)
  assert.match(merged.xml, /Name="Mine"/)
  assert.match(merged.xml, /Other A="1"/)
  assert.match(merged.xml, /D:\/test.mp3/)
  assert.match(merged.xml, /Name="Vamp"/)
})

test('Mixxx second-bank loops map back to their original pads without mutating the library', async () => {
  const source = normalize({
    path: '/Test.wav',
    cues: [
      { slot: 2, start: 0.125 },
      { slot: 12, start: 0.25, end: 0.75 },
    ],
  })
  for (const target of ['rb', 'traktor', 'engine', 'vdj']) {
    const converted = await readFile(file(convert(target, 'Precision', [source])))
    assert.deepEqual(
      converted.options[0].tracks[0].cues.map((c) => c.slot),
      [2, 4],
    )
  }
  assert.equal(source.cues[1].slot, 12)
})
test('overlapping Serato cue and loop indices use different pads on shared banks', async () => {
  const source = normalize({
    path: '/Test.wav',
    bpm: 120,
    cues: [
      { slot: 0, start: 0.25, end: 0.75 },
      { slot: 0, start: 0.125 },
      { slot: 1, start: 1 },
    ],
  })
  const converted = await readFile(file(convert('rb', 'Precision', [source])))
  assert.deepEqual(
    converted.options[0].tracks[0].cues.map((c) => c.slot),
    [2, 0, 1],
  )
})
