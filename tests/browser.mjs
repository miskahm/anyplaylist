import { chromium } from 'playwright'
import { strict as assert } from 'node:assert'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const url = process.argv[2] || pathToFileURL('AnyPlaylist.html').toString()
const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {},
)
try {
  for (const width of [320, 390, 768, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(url)
    const click = (name) => page.getByRole('button', { name, exact: true }).click()
    await page.getByText('Drop your playlist here').waitFor()
    const fits = async () =>
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
        'overflow at ' + width,
      )
    await fits()
    await click('Format guide')
    await click('Close guide')
    await click('Use dark theme')
    await click('Use light theme')
    await click('Swap source and destination')
    await page.getByRole('button', { name: 'From Serato DJ' }).waitFor()
    await click('Swap source and destination')
    await click('Try demo')
    await page.getByText('Late Checkout').click()
    await page.getByText(/96000 Hz/).waitFor()
    await fits()
    const [crate] = await Promise.all([page.waitForEvent('download'), click('Export .crate')])
    const bytes = await readFile(await crate.path())
    assert.equal(bytes.subarray(0, 4).toString(), 'vrsn')
    await click('Start over')
    await page
      .locator('input[type=file]')
      .setInputFiles({ name: 'Club.crate', mimeType: 'application/octet-stream', buffer: bytes })
    await page.getByText('8 tracks', { exact: true }).waitFor()
    const [xml] = await Promise.all([page.waitForEvent('download'), click('Export .xml')])
    assert.match(await readFile(await xml.path(), 'utf8'), /<COLLECTION Entries="8">/)
    await fits()
    assert.deepEqual(errors, [])
    await page.close()
    console.log('Passed at ' + width + 'px')
  }
} finally {
  await browser.close()
}
