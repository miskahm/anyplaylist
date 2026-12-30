import { launch } from './launch.mjs'
import { strict as assert } from 'node:assert'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const url = process.argv[2] || pathToFileURL('AnyPlaylist.html').toString()
const browser = await launch()
const fixture = (name, s, mimeType = 'application/xml') => ({
  name,
  mimeType,
  buffer: Buffer.from(s),
})
const xml = fixture(
  'Studio.xml',
  `<DJ_PLAYLISTS><COLLECTION Entries="2">
<TRACK TrackID="1" Name="Low Tide" Artist="Wave" Genre="House" Location="file://localhost/old/A.wav" AverageBpm="120" TotalTime="2" SampleRate="96000">
<TEMPO Inizio="0.125" Bpm="120" Metro="4/4" Battito="1"/>
<POSITION_MARK Name="Break" Type="0" Num="2" Start="0.25" Red="12" Green="60" Blue="133"/>
<POSITION_MARK Name="Loop" Type="4" Num="4" Start="0.75" End="1.75"/></TRACK>
<TRACK TrackID="2" Name="Osaka" Artist="夜" Location="file://localhost/old/B.aiff"/>
</COLLECTION><PLAYLISTS><NODE Type="0" Name="ROOT">
<NODE Type="1" Name="Set"><TRACK Key="2"/><TRACK Key="1"/></NODE>
<NODE Type="1" Name="Encore"><TRACK Key="1"/></NODE></NODE></PLAYLISTS></DJ_PLAYLISTS>`,
)
function wav() {
  const sampleRate = 96000,
    bytes = sampleRate * 2 * 6
  const b = Buffer.alloc(bytes + 44)
  b.write('RIFF')
  b.writeUInt32LE(bytes + 36, 4)
  b.write('WAVEfmt ', 8)
  b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20)
  b.writeUInt16LE(2, 22)
  b.writeUInt32LE(sampleRate, 24)
  b.writeUInt32LE(sampleRate * 6, 28)
  b.writeUInt16LE(6, 32)
  b.writeUInt16LE(24, 34)
  b.write('data', 36)
  b.writeUInt32LE(bytes, 40)
  for (let i = 44; i < b.length; i += 6) b.writeIntLE(Math.round(1000 * Math.sin(i / 160)), i, 3)
  return fixture('A.wav', b, 'audio/wav')
}
const errors = []
async function setup(width) {
  const page = await browser.newPage({ viewport: { width, height: 850 } })
  page.setDefaultTimeout(7500)
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto(url)
  await page.locator('h1').waitFor()
  await page.evaluate(() => document.fonts.ready)
  page.on('request', (req) => {
    // Chromium may request the favicon again after a Blob download.
    if (req.method() === 'GET' && req.url() === new URL('/mark.svg', url).href) return
    if (/^https?:/.test(req.url())) errors.push('Unexpected request: ' + req.url())
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const open = (files) => page.locator('input[type=file]').first().setInputFiles(files)
  const download = async (action) => {
    const [d] = await Promise.all([page.waitForEvent('download'), action()])
    return { name: d.suggestedFilename(), content: await readFile(await d.path()) }
  }
  const target = async (name) => {
    await page.locator('.picker .choice').last().click()
    await page.locator('.menu button').filter({ hasText: name }).click()
  }
  const check = async () => {
    assert.deepEqual(errors, [])
    assert(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'Unexpected horizontal scroll',
    )
  }
  return { page, button, open, download, target, check }
}
try {
  for (const width of [390, 1280]) {
    const { page, button, open, download, target, check } = await setup(width)
    await open(fixture('Broken.xml', '<NML>'))
    await page.getByRole('alert').waitFor()
    // Firefox logs a parser diagnostic for our deliberately truncated NML.
    if (errors.at(-1)?.includes('XML Parsing Error: no root element found')) errors.pop()
    await open(xml)
    const lists = page.locator('select')
    await lists.selectOption('1')
    await page.getByText('1 track', { exact: true }).waitFor()
    await lists.selectOption('0')
    assert.equal(await page.locator('button.tr b').first().textContent(), 'Osaka')
    await page.getByPlaceholder('Search tracks').fill('Wave')
    assert.equal(await page.locator('button.tr').count(), 1)
    await page.getByText('Replace path prefix').click()
    await page.getByLabel('Find', { exact: true }).fill('/old/')
    await page.getByLabel('Replace with', { exact: true }).fill('D:/Music/')
    await page.getByText('2 paths changed').waitFor()
    await page.getByLabel('Playlist name').fill('Test: 1')
    const backup = await download(() => button('Save full backup').click())
    const json = JSON.parse(backup.content)
    assert.equal(backup.name, 'Test_ 1.json')
    assert.deepEqual(
      json.tracks.map((t) => t.path),
      ['D:/Music/B.aiff', 'D:/Music/A.wav'],
    )
    assert.equal(json.tracks[1].cues[1].end, 1.75)
    await target('Traktor')
    const nml = await download(() => button('Export .nml').click())
    assert.match(nml.content.toString(), /START="750" LEN="1000"/)
    await target('VirtualDJ')
    const m3u = await download(() => button('Download .m3u').click())
    assert.match(m3u.content.toString(), /D:\/Music\/B.aiff[\s\S]+D:\/Music\/A.wav/)
    await page.getByText('Merge with a VirtualDJ database').click()
    const old = fixture(
      'database.xml',
      '<VirtualDJ_Database><Song FilePath="D:/Music/A.wav"><Tags Title="Custom"/><Poi Num="3" Name="Existing" Pos="0.3"/></Song><Song FilePath="Z:/keep.wav"/></VirtualDJ_Database>',
    )
    const merged = await download(() => page.locator('input[accept=".xml"]').setInputFiles(old))
    assert.equal(merged.name, 'database-merged.xml')
    for (const expected of ['Custom', 'Existing', 'Z:/keep.wav', 'Name="Loop"', 'B.aiff'])
      assert(merged.content.includes(expected))
    await check()
    await button('Start over').click()
    await open([
      fixture('database.xml', merged.content),
      fixture('Test.m3u', m3u.content, 'audio/x-mpegurl'),
    ])
    await page.getByText('Custom').waitFor()
    await button('Start over').click()
    await open(fixture('Backup.json', backup.content, 'application/json'))
    await page.getByText('Low Tide').waitFor()
    await target('Engine DJ')
    const engine = await download(() => button('Export .xml').click())
    assert.match(engine.content.toString(), /Name="Loop" Type="4" Start="0.75" End="1.75" Num="4"/)
    await check()
    await page.close()
    console.log(
      'Passed invalid file recovery, list selection, search, path changes, JSON restore, NML, VirtualDJ merge, paired M3U and Engine XML at ' +
        width +
        'px.',
    )
  }
  for (const width of [320, 1280]) {
    const { page, button, open, download, target, check } = await setup(width)
    await open(fixture('Studio.xml', xml.buffer.toString().replace('96000', '44100')))
    await page.getByText('Audio files and cue tags').click()
    const original = wav()
    const match = (file) => page.locator('input[accept*="mp3"]').setInputFiles(file)
    await match(original)
    await page.getByText(/differed from the playlist for A.wav/).waitFor()
    await match({ ...original, name: 'Unrelated.wav' })
    await page.getByText(/1 of 2 audio files matched/).waitFor()
    await page.getByText('Low Tide').click()
    await page.getByText(/96000 Hz · 24-bit/).waitFor()
    const audio = page.locator('audio')
    await button('Play preview').click()
    await page.waitForFunction(() => document.querySelector('audio').currentTime > 0)
    await button('Pause preview').click()
    assert(await audio.evaluate((a) => a.paused))
    const seek = page.getByRole('slider', { name: 'Seek preview' })
    await seek.press('Home')
    await seek.press('ArrowRight')
    await page.waitForFunction(
      () => Math.abs(document.querySelector('audio').currentTime - 0.01) < 0.005,
    )
    await button('Mute preview').click()
    await button('Unmute preview').waitFor()
    assert(await audio.evaluate((a) => a.muted))
    await button('Unmute preview').click()
    const volume = page.getByRole('slider', { name: 'Preview volume' })
    await volume.press('ArrowLeft')
    assert.equal(await volume.inputValue(), '99')
    assert(await page.locator('.listen').evaluate((el) => el.scrollWidth <= el.clientWidth))
    const cue = button('Preview Cue 3 at 0.250s')
    await cue.click()
    await page.waitForFunction(() => {
      const a = document.querySelector('audio')
      return (
        a && !a.paused && a.currentTime >= 0.25 && !a.muted && Math.abs(a.volume - 0.99) < 0.001
      )
    })
    const loop = button('Preview Loop 5 at 0.750s')
    await loop.click()
    await page.waitForFunction(() => document.querySelector('audio').currentTime > 1.3)
    await page.waitForFunction(() => {
      const a = document.querySelector('audio')
      return !a.paused && a.currentTime >= 0.74 && a.currentTime < 1.15
    })
    await loop.click()
    assert(await page.locator('audio').evaluate((a) => a.paused))
    await check()
    const zip = await download(() => button('Download tagged copies (1)').click())
    const b = zip.content,
      offset = 30 + b.readUInt16LE(26),
      tagged = b.subarray(offset, offset + b.readUInt32LE(18))
    assert.deepEqual(tagged.subarray(8, original.buffer.length), original.buffer.subarray(8))
    assert(tagged.includes('Serato Markers2'))
    await button('Clear matches').click()
    await page.getByText(/44100 Hz/).waitFor()
    assert.equal(await page.locator('audio').count(), 0)
    await target('Serato DJ')
    const crate = await download(() => button('Export .crate').click())
    await button('Start over').click()
    await open(fixture('export.crate', crate.content, 'application/octet-stream'))
    await page.getByText('Audio files and cue tags').click()
    await match(fixture('A.wav', tagged, 'audio/wav'))
    await page.getByText(/1 hot cue · 1 loop/).waitFor()
    const restored = await download(() => button('Export .xml').click())
    assert.match(restored.content.toString(), /<TEMPO Inizio="0.125" Bpm="120"/)
    await target('Mixxx')
    const playlist = await download(() => button('Export .m3u8').click())
    assert(playlist.content.includes('old/A.wav'))
    await check()
    await page.close()
    console.log(
      'Passed playback, seek, volume, cue audition, 24-bit / 96 kHz WAV payload verification, tagged ZIP, crate reimport, cue recovery and Mixxx M3U8 at ' +
        width +
        'px.',
    )
  }
} finally {
  await browser.close()
}
