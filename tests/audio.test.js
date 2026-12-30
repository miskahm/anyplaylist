import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inspectAudio, taggedCopy } from '../src/serato.js'
import { archive, attach } from '../src/files.js'
import { convert, normalize } from '../src/formats.js'

const track = {
  path: 'C:/music/音.wav',
  title: 'Äänet',
  artist: '夜',
  bpm: 123,
  cues: [
    { slot: 0, name: 'Tést', start: 1.234, end: 0, color: [5, 16, 33] },
    { slot: 1, start: 32.75, end: 39.25, name: 'Loop', color: [55, 100, 202] },
  ],
}
const u32 = (n) => {
  const b = Buffer.alloc(4)
  b.writeUInt32LE(n)
  return b
}
function makeWav(rate, bits, encoding) {
  const fmt = Buffer.alloc(16)
  fmt.writeUInt16LE(encoding)
  fmt.writeUInt16LE(2, 2)
  fmt.writeUInt32LE(rate, 4)
  fmt.writeUInt32LE((rate * bits) / 4, 8)
  fmt.writeUInt16LE(bits / 4, 12)
  fmt.writeUInt16LE(bits, 14)
  const pcm = Buffer.from(Array.from({ length: bits * 257 }, (_, i) => (i * 31) % 256))
  const body = Buffer.concat([
    Buffer.from('WAVEfmt '),
    u32(16),
    fmt,
    Buffer.from('JUNK'),
    u32(3),
    Buffer.from('abc\0data'),
    u32(pcm.length),
    pcm,
  ])
  return Buffer.concat([Buffer.from('RIFF'), u32(body.length), body])
}
for (const [rate, bits, encoding] of [
  [48000, 24, 1],
  [96000, 24, 1],
  [192000, 32, 1],
  [96000, 32, 3],
  [44100, 16, 1],
])
  test('WAV byte preservation ' + rate + ' Hz ' + bits + ' bits format ' + encoding, async () => {
    const original = makeWav(rate, bits, encoding),
      file = new File([original], '音.wav')
    const meta = await inspectAudio(file)
    assert.equal(meta.tags.sampleRate, rate)
    assert.equal(meta.tags.bitDepth, bits)
    const tagged = taggedCopy(meta, track),
      bytes = Buffer.from(await tagged.arrayBuffer())
    assert.deepEqual(bytes.subarray(8, original.length), original.subarray(8))
    assert.equal(bytes.readUInt32LE(4), bytes.length - 8)
    assert.equal(bytes.toString('ascii', original.length, original.length + 4), 'id3 ')
    const reread = await inspectAudio(new File([tagged], '音.wav'))
    assert.deepEqual(reread.cues, track.cues)
    assert.equal(reread.tags.title, 'Äänet')
    assert.equal(reread.tags.artist, '夜')
    const replacement = taggedCopy(reread, { ...track, cues: [track.cues[1]] })
    const final = await inspectAudio(new File([replacement], '音.wav'))
    assert.deepEqual(final.cues, [track.cues[1]])
    assert.deepEqual(
      Buffer.from(await replacement.arrayBuffer()).subarray(8, original.length),
      original.subarray(8),
    )
    assert.deepEqual(Buffer.from(await file.arrayBuffer()), original)
  })
test('real WAV format replaces stale library values without altering audio or DJ tags', async () => {
  const original = makeWav(96000, 24, 1)
  const source = normalize({ ...track, sampleRate: 44100, bitDepth: 16 })
  const file = new File([original], '音.wav')
  const { tracks, message, copies } = await attach([file], [source])
  assert.match(message, /differed from the playlist for 音.wav/)
  assert.equal(tracks[0].sampleRate, 96000)
  assert.equal(tracks[0].bitDepth, 24)
  assert.deepEqual(tracks[0].cues, source.cues)
  assert.equal(tracks[0].title, source.title)
  assert.equal(source.sampleRate, 44100)
  assert.equal(source.bitDepth, 16)
  assert.match(convert('rb', 'Test', tracks), /SampleRate="96000"/)
  assert.deepEqual(
    Buffer.from(await copies[0].data.arrayBuffer()).subarray(8, original.length),
    original.subarray(8),
  )
})
test('MP3 frame payload exactly preserved on writing and updating', async () => {
  const frames = Buffer.concat([Buffer.from([255, 251, 144, 0]), Buffer.alloc(4096, 22)])
  const meta = await inspectAudio(new File([frames], 'song.mp3'))
  const tagged = taggedCopy(meta, track)
  const parsed = await inspectAudio(new File([tagged], 'song.mp3'))
  assert.deepEqual(parsed.cues, track.cues)
  assert.deepEqual(Buffer.from(await parsed.audio.arrayBuffer()), frames)
})
test('ambiguous file matches are skipped', async () => {
  const file = new File([makeWav(96000, 24, 1)], '音.wav')
  const result = await attach([file], [track, { ...track, path: 'D:/music/音.wav' }])
  assert.equal(result.copies.length, 0)
  assert.match(result.message, /Duplicate/)
})
test('ZIP stores exact bytes and Unicode filenames', async () => {
  const file = new File([makeWav(96000, 24, 1)], '音.wav')
  const { copies } = await attach([file], [track])
  assert.equal(copies.length, 1)
  const zip = Buffer.from(await (await archive(copies)).arrayBuffer())
  assert.equal(zip.readUInt32LE(), 0x04034b50)
  assert.equal(zip.readUInt16LE(8), 0)
  const start = 30 + zip.readUInt16LE(26)
  assert.equal(zip.toString('utf8', 30, start), file.name)
  assert.deepEqual(
    zip.subarray(start, start + copies[0].data.size),
    Buffer.from(await copies[0].data.arrayBuffer()),
  )
})
test('bad RIFF lengths are rejected', async () => {
  await assert.rejects(
    inspectAudio(new File([makeWav(48000, 24, 1).slice(0, -1)], 'x.wav')),
    /size/,
  )
})

function flacBlock(type, data) {
  const block = Buffer.alloc(4)
  block.writeUInt8(type)
  block.writeUIntBE(data.length, 1, 3)
  return Buffer.concat([block, data])
}
const flacInfo = Buffer.alloc(34)
flacInfo.writeBigUInt64BE((96000n << 44n) | (1n << 41n) | (23n << 36n) | 192000n, 10)
const flacFrames = Buffer.from([255, 248, 1, 2, 3, 4, 5])
const flacFile = (...blocks) =>
  new File(['fLaC', flacBlock(blocks.length ? 0 : 128, flacInfo), ...blocks, flacFrames], '音.flac')
function flacComments(...fields) {
  const field = (s) => Buffer.concat([u32(Buffer.byteLength(s)), Buffer.from(s)])
  return flacBlock(4, Buffer.concat([field('test'), u32(fields.length), ...fields.map(field)]))
}

test('FLAC adds a terminal comment to a bare stream, preserves STREAMINFO and audio frames', async () => {
  const file = flacFile()
  const meta = await inspectAudio(file)
  assert.equal(meta.tags.sampleRate, 96000)
  assert.equal(meta.tags.bitDepth, 24)
  assert.equal(meta.tags.duration, 2)
  const grid = [{ start: 0.125, bpm: 122, beat: 1, meter: '4/4' }]
  const copy = taggedCopy(meta, { ...track, grid })
  const b = Buffer.from(await copy.arrayBuffer())
  assert.equal(b[4], 0)
  assert.deepEqual(b.subarray(8, 42), flacInfo)
  assert.equal(b[42], 132)
  assert.deepEqual(b.subarray(46 + b.readUIntBE(43, 3)), flacFrames)
  const roundtrip = await inspectAudio(new File([copy], '音.flac'))
  assert.deepEqual(roundtrip.cues, track.cues)
  assert.deepEqual(roundtrip.grid, grid)
  assert.equal(roundtrip.tags.title, track.title)
  assert.equal(roundtrip.tags.artist, track.artist)
})
test('FLAC keeps other comments, artwork and application blocks across cue replacements', async () => {
  const existing = [
    'Title=Do not overwrite',
    'ARTIST=One',
    'artist=Two',
    'COMMENT=A=B',
    'DATE=2024-10-24',
    'SERATO_BEATGRID=keep',
  ]
  const artwork = flacBlock(6, Buffer.from('cover image'))
  const application = flacBlock(130, Buffer.from('other data'))
  const original = flacFile(flacComments(...existing), artwork, application)
  const first = taggedCopy(await inspectAudio(original), track)
  const reread = await inspectAudio(new File([first], 'music.flac'))
  assert.equal(reread.tags.title, 'Do not overwrite')
  assert.equal(reread.tags.artist, 'One / Two')
  assert.equal(reread.tags.comments, 'A=B')
  assert.equal(reread.tags.year, '2024')
  const second = taggedCopy(reread, { ...track, cues: [track.cues[1]] })
  const bytes = Buffer.from(await second.arrayBuffer())
  for (const field of existing) assert(bytes.includes(field))
  const rest = Buffer.concat([artwork, application, flacFrames])
  assert.deepEqual(bytes.subarray(-rest.length), rest)
  assert.equal(bytes.toString('latin1').match(/SERATO_MARKERS_V2=/gi).length, 1)
  const again = await inspectAudio(new File([second], 'music.flac'))
  assert.deepEqual(again.cues, [track.cues[1]])
})
test('ambiguous and malformed FLAC comments are rejected before writing', async () => {
  const last = flacBlock(129, Buffer.alloc(10))
  await assert.rejects(
    inspectAudio(flacFile(flacComments('TITLE=one'), flacComments('TITLE=two'), last)),
    /Multiple FLAC/,
  )
  await assert.rejects(inspectAudio(flacFile(flacBlock(4, u32(5000)), last)), /Truncated FLAC/)
  await assert.rejects(
    inspectAudio(flacFile(flacComments('SERATO_MARKERS_V2=YWJjZA=='), last)),
    /Unrecognized FLAC/,
  )
})

test('matching handles decomposed and precomposed filenames without changing paths', async () => {
  const song = normalize({ ...track, path: '/Music/Björk.wav' })
  const file = new File([makeWav(96000, 24, 1)], 'BJÖRK.WAV'.normalize('NFD'))
  const result = await attach([file], [song])
  assert.equal(result.audio.get(song.path), file)
  assert.equal(result.tracks[0].path, song.path)
  assert.equal(result.copies[0].name, file.name)
  const ambiguous = await attach([file, new File([file], 'Björk.wav')], [song])
  assert.equal(ambiguous.audio.size, 0)
})
