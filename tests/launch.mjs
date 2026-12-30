import { chromium, firefox, webkit } from 'playwright'
export function launch() {
  const engine = { chromium, firefox, webkit }[process.env.BROWSER || 'chromium']
  if (!engine) throw Error('Use BROWSER=chromium, firefox or webkit')
  return engine.launch(
    engine === chromium && process.env.CHROME_PATH
      ? { executablePath: process.env.CHROME_PATH }
      : {},
  )
}
