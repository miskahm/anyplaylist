import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { launch } from './launch.mjs'

// Independent end-to-end check using FFmpeg-generated audio and the browser's real download.
// Never read the samples with the converter's own tag parser to verify the output.
const url = process.argv[2] || pathToFileURL('AnyPlaylist.html').toString()
const formats = [
  ['Studio.wav', 96000, 'pcm_s24le'],
  ['Float.wav', 192000, 'pcm_f32le'],
  ['Master.aiff', 48000, 'pcm_s24be'],
  ['Radio.mp3', 48000, 'libmp3lame'],
  ['Lossless.flac', 96000, 'flac'],
]
function ffmpeg(...args) {
  return execFileSync('ffmpeg', ['-nostdin', '-loglevel', 'error', ...args], { encoding: 'utf8' })
}
function info(path) {
  const format = execFileSync('ffprobe', [
    '-loglevel',
    'error',
    '-select_streams',
    'a:0',
    '-show_entries',
    'stream=codec_name,sample_rate,channels,bits_per_sample,bits_per_raw_sample',
    '-of',
    'json',
    path,
  ])
  const stream = JSON.parse(format).streams[0]
  const hash = ffmpeg(
    '-i',
    path,
    '-map',
    '0:a:0',
    '-codec:a',
    'copy',
    '-f',
    'hash',
    '-hash',
    'sha256',
    '-',
  ).trim()
  assert.match(hash, /^SHA256=[a-f0-9]{64}$/)
  return { ...stream, hash }
}

const browser = await launch()
const dir = mkdtempSync(join(tmpdir(), 'anyplaylist-audio-'))
try {
  const files = formats.map(([name, rate, codec]) => {
    const path = join(dir, name)
    ffmpeg(
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=997:sample_rate=' + rate + ':duration=1',
      '-ac',
      '2',
      '-codec:a',
      codec,
      ...(codec === 'flac' ? ['-sample_fmt', 's32'] : []),
      path,
    )
    return path
  })
  const xml =
    '<DJ_PLAYLISTS><COLLECTION>' +
    formats
      .map(
        ([name], i) =>
          '<TRACK TrackID="' +
          (i + 1) +
          '" Name="' +
          name +
          '" Location="file://localhost/Music/' +
          name +
          '" SampleRate="44100">' +
          '<TEMPO Inizio="0.125" Bpm="120" Metro="4/4" Battito="1"/>' +
          '<POSITION_MARK Name="Break" Start="0.125" Type="0" Num="2"/>' +
          '<POSITION_MARK Name="Tail" Start="0.5" End="1" Type="4" Num="4"/></TRACK>',
      )
      .join('') +
    '</COLLECTION></DJ_PLAYLISTS>'
  const page = await browser.newPage()
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(url)
  await page.getByText('Drop your playlist here').waitFor()
  await page.evaluate(() => document.fonts.ready)
  page.on('request', (req) => {
    if (/^https?:/.test(req.url()) && req.url() !== new URL('/mark.svg', url).href)
      errors.push(req.method() + ' ' + req.url())
  })
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'Fidelity.xml', mimeType: 'application/xml', buffer: Buffer.from(xml) })
  await page.getByText('Audio files and cue tags').click()
  const fileInput = page.locator('input[accept*="mp3"]')
  await fileInput.setInputFiles(files.slice(0, 2))
  await page.getByText(/2 of 2 audio files matched/).waitFor()
  await fileInput.setInputFiles(files.slice(2))
  await page.getByText(/5 of 5 audio files matched/).waitFor()
  await page.getByText('Studio.wav', { exact: true }).click()
  await page.getByText(/96000 Hz · 24-bit/).waitFor()
  const loop = page.getByRole('button', { name: 'Preview Loop 5 at 0.500s' })
  await loop.click()
  await page.waitForFunction(() => document.querySelector('audio').currentTime > 0.8)
  await page.waitForFunction(() => {
    const a = document.querySelector('audio')
    return !a.paused && a.currentTime >= 0.49 && a.currentTime < 0.75
  })
  await loop.click()
  const [zip] = await Promise.all([
    page.waitForEvent('download'),
    page.getByText('Download tagged copies (5)').click(),
  ])
  const archive = await zip.path()
  for (const [i, [name, rate]] of formats.entries()) {
    const tagged = execFileSync('unzip', ['-p', archive, name], { maxBuffer: 4 * 1024 * 1024 })
    assert(tagged.includes(name.endsWith('.flac') ? 'serato_markers_v2=' : 'Serato Markers2'))
    assert(tagged.includes(name.endsWith('.flac') ? 'serato_beatgrid=' : 'Serato BeatGrid'))
    const path = join(dir, 'tagged-' + name)
    writeFileSync(path, tagged)
    const source = info(files[i])
    assert.equal(Number(source.sample_rate), rate)
    if (source.codec_name === 'flac') assert.equal(Number(source.bits_per_raw_sample), 24)
    assert.deepEqual(info(path), source)
    console.log(name, source.codec_name, rate, 'Hz, identical audio stream')
  }
  assert.deepEqual(errors, [])
  console.log(
    'Passed two batches of matches, looping at the final sample and audio integrity checks.',
  )
} finally {
  await browser.close()
  rmSync(dir, { recursive: true, force: true })
}
