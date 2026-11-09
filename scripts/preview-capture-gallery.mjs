import { createServer } from 'node:http'
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { captureGalleryMetadata, FIXTURE_TIME_MS } from './lib/capture-gallery-fixtures.mjs'

// Isolated UI fixture, never an application route or authorization bypass.
// It imports only real client components/hooks and uses installed build tools.
// No .env, Supabase, credentials, cameras, WebRTC, or external image requests.
const require = createRequire(import.meta.url)
const root = fileURLToPath(new URL('../', import.meta.url))
const scratch = mkdtempSync(join(tmpdir(), 'opencode', 'capture-gallery-preview-'))
const port = Number(process.argv[2] ?? 3111)
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Use a port between 1024 and 65535')
const origin = `http://127.0.0.1:${port}`
const webpack = require('next/dist/compiled/webpack/webpack').webpack
const sharp = require('sharp')
const metadata = captureGalleryMetadata()
const photoKey = (ref) => `${ref.attemptId}:${ref.position}`
const photos = new Map()
await Promise.all(metadata.gallery.photos.map(async (photo) => {
  const { widthPx: width, heightPx: height, captureIndex: moment, ref } = photo
  const colors = ref.position === 'A' ? ['#efc9c0', '#984b5e', '#302c40'] : ['#c8dcdf', '#486d76', '#303847']
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 800 800">
    <rect width="800" height="800" fill="${colors[0]}"/>
    <rect x="40" y="40" width="720" height="720" rx="16" fill="#faf8f3" opacity=".3"/>
    <path d="M120 800Q140 490 400 490T680 800" fill="${colors[1]}"/>
    <ellipse cx="400" cy="335" rx="138" ry="180" fill="#dba98b"/>
    <path d="M250 330Q230 100 410 115Q595 115 550 350L520 235Q360 260 278 210Z" fill="${colors[2]}"/>
    <circle cx="352" cy="335" r="9" fill="${colors[2]}"/><circle cx="450" cy="335" r="9" fill="${colors[2]}"/>
    <path d="M360 408Q400 ${445 + moment * 2} 445 402" fill="none" stroke="${colors[1]}" stroke-width="9" stroke-linecap="round"/>
    <text x="400" y="65" text-anchor="middle" font-family="sans-serif" font-size="20" fill="#382b30">SYNTHETIC PHOTO · MOMENT ${moment} · ${ref.position}</text>
  </svg>`
  photos.set(photoKey(ref), await sharp(Buffer.from(svg)).jpeg({ quality: 86 }).toBuffer())
}))

writeFileSync(join(scratch, 'typescript-loader.cjs'), `const ts = require(${JSON.stringify(require.resolve('typescript'))});
module.exports = function(source) { return ts.transpileModule(source, { fileName: this.resourcePath,
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText; };`)
writeFileSync(join(scratch, 'css-loader.cjs'), `module.exports = function(source) {
  const names = [...source.matchAll(/\\.([A-Za-z][A-Za-z0-9_-]*)/g)].map(match => match[1]);
  return 'export default ' + JSON.stringify(Object.fromEntries(names.map(name => [name, name]))); };`)
writeFileSync(join(scratch, 'link.mjs'), `import { createElement } from 'react';
export default function FixtureLink({ href, children, prefetch, ...props }) {
  return createElement('a', { ...props, href }, children); }`)
writeFileSync(join(scratch, 'entry.mjs'), `import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { CaptureGalleryClient } from '@/components/gallery/capture-gallery-client';
const initial = JSON.parse(document.getElementById('fixture-data').textContent);
createRoot(document.getElementById('fixture-root')).render(createElement(CaptureGalleryClient, { code: 'MOON-47', ...initial }));`)
await new Promise((resolve, reject) => {
  const compiler = webpack({ mode: 'development', target: 'web', devtool: false, context: root,
    entry: join(scratch, 'entry.mjs'), output: { path: scratch, filename: 'bundle.js' },
    resolve: { extensions: ['.tsx', '.ts', '.mjs', '.js'], modules: [join(root, 'node_modules')],
      alias: { '@': join(root, 'src'), 'next/link$': join(scratch, 'link.mjs') } },
    module: { rules: [
      { test: /\.tsx?$/, use: join(scratch, 'typescript-loader.cjs') },
      { test: /\.module\.css$/, use: join(scratch, 'css-loader.cjs') },
    ] },
  })
  compiler.run((error, stats) => compiler.close(() => {
    if (error || stats?.hasErrors()) reject(error ?? new Error(stats.toString({ all: false, errors: true })))
    else resolve()
  }))
})
// Use the built app's actual Tailwind reset/tokens plus unmodified gallery CSS.
const stylesDirectory = join(root, '.next', 'static', 'chunks')
const styles = readdirSync(stylesDirectory).filter((name) => name.endsWith('.css'))
  .map((name) => readFileSync(join(stylesDirectory, name), 'utf8')).join('\n') + '\n' +
  readFileSync(join(root, 'src', 'components', 'gallery', 'capture-gallery.module.css'), 'utf8') + `
html { height: 100%; } body { min-height: 100%; margin: 0; display: flex; flex-direction: column; }
#fixture-root { flex: 1; display: flex; flex-direction: column; }
.fixture-banner { padding: 8px 16px; background: #fff0bd; color: #382b30; font: 13px/1.5 system-ui; }`
const bundle = readFileSync(join(scratch, 'bundle.js'))
let scenario = 'ready'
let participant = 'A'
let startedAt = Date.now()
let denied = false
let offline = false
let missing = new Set()
let broken = new Set()
const generations = new Map()
let requests = []
function snapshot() {
  const result = structuredClone(metadata)
  result.gallery.serverTimeMs = Date.now()
  result.gallery.expiresAt = new Date(startedAt + (scenario === 'expiring' ? 50_000 : 25 * 60_000)).toISOString()
  result.gallery.roomState = scenario === 'ended' ? 'ended' : 'active'
  result.gallery.participantPosition = participant
  for (const photo of result.gallery.photos) photo.capturedAt = new Date(Date.parse(photo.capturedAt) + startedAt - FIXTURE_TIME_MS).toISOString()
  if (scenario === 'empty' || scenario === 'not_ready') {
    return { status: scenario, sessionId: scenario === 'empty' ? null : result.gallery.sessionId,
      roomState: result.gallery.roomState, expiresAt: result.gallery.expiresAt, serverTimeMs: result.gallery.serverTimeMs }
  }
  return result
}
function send(response, status, body, contentType = 'application/json') {
  response.writeHead(status, { 'Content-Type': contentType, 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' })
  response.end(contentType === 'application/json' ? JSON.stringify(body) : body)
}
const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, origin)
    if (url.pathname === '/bundle.js') return send(response, 200, bundle, 'text/javascript')
    if (url.pathname === '/styles.css') return send(response, 200, styles, 'text/css')
    if (url.pathname === '/_fixture/requests') return send(response, 200, requests)
    if (url.pathname === '/_fixture/control' && request.method === 'POST') {
      const chunks = []
      for await (const chunk of request) chunks.push(chunk)
      const control = JSON.parse(Buffer.concat(chunks).toString())
      if (typeof control.denied === 'boolean') denied = control.denied
      if (typeof control.offline === 'boolean') offline = control.offline
      if (Array.isArray(control.missing)) missing = new Set(control.missing)
      if (Array.isArray(control.broken)) broken = new Set(control.broken)
      return send(response, 200, { fixtureOnly: true })
    }
    if (url.pathname.startsWith('/photos/')) {
      const [, , attemptId, positionFile] = url.pathname.split('/')
      const key = photoKey({ attemptId, position: positionFile.replace('.jpg', '') })
      requests.push({ kind: 'image', key })
      return photos.has(key) && !broken.has(key) ? send(response, 200, photos.get(key), 'image/jpeg') : send(response, 404, { fixtureOnly: true })
    }
    if (url.pathname.startsWith('/api/rooms/MOON-47/capture-session/gallery')) {
      const isPreview = url.pathname.endsWith('/previews')
      if (denied) { requests.push({ kind: isPreview ? 'previews-denied' : 'metadata-denied' }); return send(response, 401, { code: 'room_access_denied', error: 'Room access is unavailable.' }) }
      if (offline) return send(response, 503, { code: 'gallery_load_failed', error: 'Synthetic connection failure.' })
      if (!isPreview) { requests.push({ kind: 'metadata' }); return send(response, 200, snapshot()) }
      const chunks = []
      for await (const chunk of request) chunks.push(chunk)
      const body = JSON.parse(Buffer.concat(chunks).toString())
      requests.push({ kind: 'previews', refs: body.photoRefs })
      return send(response, 200, { sessionId: metadata.gallery.sessionId, serverTimeMs: Date.now(),
        previews: body.photoRefs.map((ref) => {
          const key = photoKey(ref)
          if (missing.has(key)) return { ref, status: 'unavailable' }
          const generation = (generations.get(key) ?? 0) + 1
          generations.set(key, generation)
          return { ref, status: 'ready', url: `${origin}/photos/${ref.attemptId}/${ref.position}.jpg?generation=${generation}`,
            expiresAt: new Date(Math.min(Date.parse(snapshot().gallery.expiresAt), Date.now() + 300_000)).toISOString(), mimeType: 'image/jpeg' }
        }) })
    }
    if (url.pathname === '/favicon.ico') return send(response, 204, '', 'image/x-icon')
    if (url.pathname !== '/') return send(response, 404, 'Synthetic gallery fixture only.', 'text/plain')
    scenario = url.searchParams.get('state') ?? 'ready'
    participant = url.searchParams.get('participant') === 'B' ? 'B' : 'A'
    startedAt = Date.now(); denied = scenario === 'denied'; offline = scenario === 'error'
    missing = new Set(scenario === 'missing' ? [photoKey(metadata.gallery.photos[1].ref)] : [])
    broken = new Set(scenario === 'broken' ? [photoKey(metadata.gallery.photos[0].ref)] : [])
    requests = []; generations.clear()
    const initial = {
      initialResult: ['loading', 'error', 'denied'].includes(scenario) ? null : snapshot(),
      initialFailure: denied ? { code: 'room_access_denied', error: 'Room access is unavailable.' }
        : offline ? { code: 'gallery_load_failed', error: 'Synthetic connection failure.' } : null,
    }
    return send(response, 200, `<!doctype html><html lang="en" class="h-full antialiased"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/>
      <title>Synthetic gallery · UI test only</title><link rel="stylesheet" href="/styles.css"/></head><body class="min-h-full flex flex-col">
      <aside class="fixture-banner">SYNTHETIC GALLERY · UI TEST ONLY · No Supabase, camera, or WebRTC</aside><div id="fixture-root"></div>
      <script id="fixture-data" type="application/json">${JSON.stringify(initial).replaceAll('<', '\\u003c')}</script><script src="/bundle.js"></script></body></html>`, 'text/html')
  } catch {
    send(response, 500, { fixtureOnly: true, error: 'Invalid fixture request' })
  }
})
server.listen(port, '127.0.0.1', () => {
  console.log(`Synthetic gallery fixture: ${origin}`)
  console.log('States: ?state=ready|loading|empty|not_ready|missing|broken|error|denied|ended|expiring; &participant=B')
  console.log(`Temporary bundle: ${scratch}`)
  console.log('UI evidence only; not a test of production authorization, Postgres, private Storage, or physical devices. Ctrl+C to stop.')
})
process.on('SIGINT', () => server.close())
process.on('SIGTERM', () => server.close())
