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
