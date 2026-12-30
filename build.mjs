import { context } from 'esbuild'
import { cpSync, rmSync } from 'node:fs'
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
} else await ctx.dispose()
