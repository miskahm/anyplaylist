import { build, context } from 'esbuild'
import { cpSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import React from 'react'
import { renderToString } from 'react-dom/server'

const dev = process.argv.includes('--serve')
rmSync('dist', { recursive: true, force: true })
cpSync('public', 'dist', { recursive: true })
const ctx = await context({
  entryPoints: ['src/app.jsx'],
  bundle: true,
  outdir: 'dist',
  loader: { '.woff2': 'file' },
  minify: !dev,
  define: { 'process.env.NODE_ENV': '"production"' },
  target: 'es2022',
})
await ctx.rebuild()
if (dev) {
  await ctx.watch()
  const { port } = await ctx.serve({ servedir: 'dist', host: '0.0.0.0', port: 5173 })
  console.log('http://localhost:' + port)
} else {
  await ctx.dispose()
  // Render the same converter for crawlers and visitors before JavaScript loads.
  const outfile = 'dist/render.cjs'
  try {
    await build({
      entryPoints: ['src/Converter.jsx'],
      bundle: true,
      platform: 'node',
      external: ['react'],
      outfile,
    })
    const App = createRequire(import.meta.url)('./' + outfile).default
    const markup = renderToString(React.createElement(App))
    const template = readFileSync('public/index.html', 'utf8')
    writeFileSync(
      'dist/index.html',
      template.replace('<div id="root"></div>', () => '<div id="root">' + markup + '</div>'),
    )
  } finally {
    rmSync(outfile, { force: true })
  }
}
