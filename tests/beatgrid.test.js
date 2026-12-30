import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readBeatGrid, writeBeatGrid } from '../src/beatgrid.js'
import { inspectAudio, taggedCopy } from '../src/serato.js'
import { normalize, convert } from '../src/formats.js'
import { attach } from '../src/files.js'

const grid = [
  { start: 0.125, bpm: 120, beat: 1, meter: '4/4' },
  { start: 2.125, bpm: 127.5, beat: 1, meter: '4/4' },
]

test('Serato BeatGrid count and terminal tempo use different binary encodings', () => {
  const bytes = Buffer.from('0100000000023e000000000000044008000042ff000000', 'hex')
  assert.deepEqual(readBeatGrid(bytes), grid)
  assert.deepEqual(Buffer.from(writeBeatGrid(grid)), bytes)
  assert.deepEqual(readBeatGrid(bytes.subarray(0, -2)), [])
  assert.deepEqual(readBeatGrid(Buffer.from('01000000000037', 'hex')), [])
  assert.equal(writeBeatGrid([{ ...grid[0], meter: '3/4' }]), undefined)
  assert.equal(writeBeatGrid([grid[0], { ...grid[1], start: 2.36 }]), undefined)
  assert.equal(writeBeatGrid([grid[0], { ...grid[1], start: 0.1 }]), undefined)
})

test('grid-only tagged copies keep existing cue data and re-export the grid to XML', async () => {
  const mp3 = new File([Uint8Array.of(255, 251, 144, 0), new Uint8Array(512)], 'Song.mp3')
  const cues = [{ name: 'Drop', start: 0.25, slot: 2, color: [0, 68, 204] }]
  const tagged = taggedCopy(await inspectAudio(mp3), normalize({ path: mp3.name, cues }))
  const original = new File([tagged], mp3.name)
  const { copies } = await attach([original], [normalize({ path: mp3.name, grid })])
  assert.equal(copies.length, 1)
  const gridded = new File([copies[0].data], mp3.name)
  const { tracks } = await attach([gridded], [normalize({ path: mp3.name })])
  assert.deepEqual(tracks[0].grid, grid)
  assert.equal(tracks[0].bpm, 120)
  assert.equal(tracks[0].cues[0].name, 'Drop')
  assert.match(convert('rb', 'Set', tracks), /Inizio="0.125" Bpm="120".*Inizio="2.125" Bpm="127.5"/)
  const replace = taggedCopy(
    await inspectAudio(gridded),
    normalize({
      path: mp3.name,
      grid: [{ start: 0, bpm: 99 }],
      cues: [{ ...cues[0], name: 'New drop' }],
    }),
  )
  const result = await inspectAudio(new File([replace], mp3.name))
  assert.equal(result.cues[0].name, 'New drop')
  assert.deepEqual(result.grid, grid)
  assert.deepEqual(
    Buffer.from(await result.audio.arrayBuffer()),
    Buffer.from(await mp3.arrayBuffer()),
  )
})
