import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import { captureGalleryFixture, captureGalleryMetadata, fixtureUuid, FIXTURE_TIME_MS } from './lib/capture-gallery-fixtures.mjs'

// Execute the real helpers, protected routes, server loader, caches and hooks
// against deterministic boundaries. These do not prove deployed Postgres/RLS,
// actual Storage/CORS, screen-reader behaviour, or physical-device capture.
const require = createRequire(import.meta.url)
const sourceText = (path) => readFileSync(fileURLToPath(new URL(`../${path}`, import.meta.url)), 'utf8')
function loadSource(path, { mocks = {}, globals = {} } = {}) {
  const filename = fileURLToPath(new URL(`../${path}`, import.meta.url))
  const { outputText } = ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    fileName: filename,
  })
  const compiled = { exports: {} }
  runInNewContext(outputText, {
    module: compiled, exports: compiled.exports,
    require: (name) => {
      if (Object.hasOwn(mocks, name)) return mocks[name]
      assert.ok(!name.startsWith('@/') && name !== 'server-only', `Missing isolated dependency: ${name}`)
      return require(name)
    },
    process: { env: {} }, console: { error() {} },
    Error, Date, URL, Request, Response, AbortController, TextDecoder, Uint8Array,
    ...globals,
  }, { filename })
  return compiled.exports
}
const plain = (value) => JSON.parse(JSON.stringify(value))
const capture = loadSource('src/lib/capture-session.ts')
const signaling = loadSource('src/lib/webrtc-signaling.ts')
const shared = loadSource('src/lib/shared-photos.ts')
const capability = loadSource('src/lib/capability.ts')
const roomCode = loadSource('src/lib/room-code.ts')
const presence = loadSource('src/lib/room-presence.ts')
const finalization = loadSource('src/lib/photo-strip-finalization.ts', { mocks: {
  '@/lib/photo-filters': loadSource('src/lib/photo-filters.ts'),
} })
const gallery = loadSource('src/lib/capture-gallery.ts', { mocks: {
  '@/lib/capture-session': capture, '@/lib/shared-photos': shared, '@/lib/webrtc-signaling': signaling,
} })
const client = loadSource('src/lib/capture-gallery-client.ts', { mocks: { '@/lib/capture-gallery': gallery } })
const origin = loadSource('src/lib/webrtc-origin.ts')
const requestSecurity = loadSource('src/lib/room-request-security.ts', { mocks: {
  'server-only': {}, 'next/server': { NextResponse: Response }, '@/lib/webrtc-origin': origin,
} })
const testCapability = 'A'.repeat(43)
const otherCapability = 'B'.repeat(43)
const fixture = captureGalleryFixture()
const options = { roomCode: 'MOON-47', capability: testCapability, access: fixture.access }

let passed = 0
async function check(name, run) {
  await run()
  passed += 1
  console.log(`PASS ${name}`)
}

function database(input = captureGalleryFixture(), config = {}) {
  const calls = { queries: [], rpc: [], signs: [], buckets: [] }
  const rows = {
    rooms: [{ id: input.roomId, code: 'MOON-47', state: input.access.roomState, expires_at: input.access.expiresAt,
      host_participant_id: input.participantId, finalized_photo_set_id: null, finalized_at: null, finalized_render_config: null }],
    participants: input.members.map((member, index) => ({ id: member.participant_id, room_id: input.roomId,
      capability_hash: capability.hashCapability(index === 0 ? testCapability : otherCapability), presence_key: `participant-${index + 1}` })),
    room_capture_sessions: config.noSession ? [] : [input.session], capture_session_members: input.members,
    capture_moments: input.moments, capture_attempts: input.attempts, capture_images: input.images,
  }
  Object.assign(rows, config.rows)
  let clockIndex = 0
  const db = {
    from(table) {
      assert.ok(Object.hasOwn(rows, table), `Unexpected table ${table}`)
      const call = { table, fields: '', filters: [] }
      calls.queries.push(call)
      function result(single = false) {
        if (config.queryError === table) return { data: null, error: { message: 'provider details must stay private' } }
        let data = rows[table].filter((row) => call.filters.every(([kind, key, value]) =>
          kind === 'eq' ? row[key] === value : kind === 'in' ? value.includes(row[key]) : Date.parse(row[key]) > Date.parse(value)))
        if (call.fields) data = data.map((row) => Object.fromEntries(call.fields.split(',').map((key) => [key.trim(), row[key.trim()]])))
        return { data: single ? data[0] ?? null : data, error: single && data.length > 1 ? { message: 'multiple rows' } : null }
      }
      const query = {
        select(fields) { call.fields = fields; return query },
        eq(key, value) { call.filters.push(['eq', key, value]); return query },
        in(key, value) { call.filters.push(['in', key, value]); return query },
        gt(key, value) { call.filters.push(['gt', key, value]); return query },
        limit() { return query },
        maybeSingle: async () => result(true), single: async () => result(true),
        then: (resolve, reject) => Promise.resolve(result()).then(resolve, reject),
        insert() { assert.fail('Gallery reads must not insert') },
        update() { assert.fail('Gallery reads must not update') },
        delete() { assert.fail('Gallery reads must not delete') },
      }
      return query
    },
    async rpc(name, args) {
      calls.rpc.push({ name, args: plain(args) })
      assert.equal(name, 'get_synchronized_capture_server_time')
      assert.equal(args.p_room_code, 'MOON-47')
      assert.equal(args.p_capability_hash, capability.hashCapability(config.rpcCapability ?? testCapability))
      const times = config.times ?? [FIXTURE_TIME_MS]
      const time = times[Math.min(clockIndex++, times.length - 1)]
      return time === 'denied' ? { data: null, error: { message: 'room_access_denied' } }
        : time === 'failed' ? { data: null, error: { message: 'secret provider failure' } }
        : { data: new Date(time).toISOString(), error: null }
    },
    storage: { from(bucket) {
      calls.buckets.push(bucket)
      return { async createSignedUrls(paths, ttl) {
        calls.signs.push({ paths: [...paths], ttl })
        return { error: config.signError ? { message: 'secret Storage error' } : null,
          data: paths.map((path, index) => config.missingPath === path ? { path, error: 'not found' }
            : { path, signedUrl: `https://storage.invalid/object/sign/room-photos/${path}?token=fixture-${index}`, error: null }).reverse() }
      } }
    } },
  }
  return { db, calls, rows }
}

function loadServer(db) {
  return loadSource('src/lib/capture-gallery-server.ts', { mocks: {
    'server-only': {}, '@/lib/capability': capability, '@/lib/capture-gallery': gallery,
    '@/lib/capture-session': capture, '@/lib/shared-photos': shared,
    '@/lib/supabase/admin': { createAdminClient: () => db }, '@/lib/webrtc-signaling': signaling,
  } })
}
const server = loadServer(database().db)
const refs = captureGalleryMetadata().gallery.photos.map((photo) => photo.ref)
const key = gallery.galleryPhotoKey

await check('Canonical resolver orders six A/B pairs independently of database row order', () => {
  const input = captureGalleryFixture()
  input.members.reverse(); input.moments.reverse(); input.attempts.reverse(); input.images.reverse()
  const resolved = server.resolveCaptureGallerySources(input)
  assert.equal(resolved.participantPosition, 'A')
  assert.deepEqual(plain(resolved.sources.map((item) => [item.photo.captureIndex, item.photo.ref.position])),
    Array.from({ length: 6 }, (_, index) => [[index + 1, 'A'], [index + 1, 'B']]).flat())
  for (const source of resolved.sources) {
    const attempt = input.attempts.find((item) => item.opaque_id === source.photo.ref.attemptId)
    const member = input.members.find((item) => item.position === source.photo.ref.position)
    assert.equal(source.storagePath, input.images.find((image) => image.attempt_id === attempt.id && image.participant_id === member.participant_id).storage_path)
  }
  input.participantId = input.partnerId
  assert.equal(server.resolveCaptureGallerySources(input).participantPosition, 'B')
})

await check('Incomplete, ambiguous, foreign, duplicate, and unverified source sets fail closed', () => {
  const mutations = [
    (input) => { input.members.pop() }, (input) => { input.moments.pop() }, (input) => { input.images.pop() },
    (input) => { input.session.phase = 'capturing' }, (input) => { input.session.is_current = false },
    (input) => { input.roomId = fixtureUuid(999) }, (input) => { input.participantId = fixtureUuid(999) },
    (input) => { input.members[1].position = 'A' }, (input) => { input.members[1].participant_id = input.participantId },
    (input) => { input.moments[1].capture_index = 1 }, (input) => { input.moments[0].session_id = fixtureUuid(999) },
    (input) => { input.attempts.push({ ...input.attempts[0], id: fixtureUuid(998), opaque_id: fixtureUuid(999) }) },
    (input) => { input.attempts[1].moment_id = input.attempts[0].moment_id },
    (input) => { input.attempts[0].session_id = fixtureUuid(999) }, (input) => { input.attempts[0].result_state = 'partial' },
    (input) => { input.images[0].session_id = fixtureUuid(999) }, (input) => { input.images[0].participant_id = input.partnerId },
    (input) => { input.images[0].upload_status = 'uploaded' }, (input) => { input.images[0].width_px = 0 },
    (input) => { input.images[0].height_px = null }, (input) => { input.images[0].file_size_bytes = '10485761' },
    (input) => { input.images[0].captured_at = 'invalid' }, (input) => { input.images[0].storage_path = '../foreign.jpg' },
    (input) => { input.images[0].storage_path = input.images[1].storage_path },
    (input) => { input.images.push({ ...input.images[0] }) },
  ]
  for (const [index, mutate] of mutations.entries()) {
    const input = captureGalleryFixture(); mutate(input)
    assert.equal(server.resolveCaptureGallerySources(input), null, `Unsafe source mutation ${index}`)
  }
})

await check('Cancelled/partial history never replaces the canonical verified pair', () => {
  const input = captureGalleryFixture()
  const attempt = { ...input.attempts[0], id: fixtureUuid(998), opaque_id: fixtureUuid(999), result_state: 'cancelled' }
  input.attempts.push(attempt)
  input.images.push({ ...input.images[0], attempt_id: attempt.id, storage_path: 'excluded-history.jpg' })
  assert.equal(server.resolveCaptureGallerySources(input).sources.length, 12)
})

await check('Preview request contracts reject actor/path/URL overrides, duplicate refs, and oversized batches', () => {
  const body = { sessionId: fixture.session.opaque_id, photoRefs: refs }
  assert.deepEqual(plain(gallery.parseGalleryPreviewRequest(body)), body)
  for (const invalid of [null, {}, { ...body, participantId: fixture.participantId }, { ...body, actorPosition: 'B' },
    { ...body, storagePath: fixture.images[0].storage_path }, { ...body, url: 'https://example.com' },
    { ...body, photoRefs: [] }, { ...body, photoRefs: [...refs, refs[0]] }, { ...body, photoRefs: [refs[0], refs[0]] },
    { ...body, sessionId: 'invalid' }, { ...body, photoRefs: [{ ...refs[0], imageId: fixtureUuid(1) }] },
    { ...body, photoRefs: [{ ...refs[0], position: 'C' }] }]) {
    assert.equal(gallery.parseGalleryPreviewRequest(invalid), null)
  }
})

await check('Browser snapshot validation rejects reordered, mismatched, or duplicate moment pairs', () => {
  const snapshot = captureGalleryMetadata()
  assert.equal(gallery.isCaptureGalleryResponse(snapshot), true)
  for (const mutate of [
    (value) => value.gallery.photos.reverse(), (value) => value.gallery.photos.pop(),
    (value) => { value.gallery.photos[1].ref.attemptId = fixtureUuid(999) },
    (value) => { value.gallery.photos[2].captureIndex = 1 },
    (value) => { value.gallery.participantPosition = 'C' },
    (value) => { value.gallery.photos[0].fileSizeBytes = 0 },
  ]) {
    const value = structuredClone(snapshot); mutate(value)
    assert.equal(gallery.isCaptureGalleryResponse(value), false)
  }
})

await check('Completion handoff requires all six authoritative verified A/B moments', () => {
  const state = { phase: 'completed', completedMomentCount: 6, moments: Array.from({ length: 6 }, (_, index) => ({
    captureIndex: index + 1, status: 'complete', attempt: { resultState: 'complete', photos: [{ position: 'A', status: 'verified' }, { position: 'B', status: 'verified' }] },
  })) }
  assert.equal(gallery.canOpenCaptureGallery(state), true)
  for (const mutate of [
    (value) => { value.phase = 'capturing' }, (value) => { value.completedMomentCount = 5 },
    (value) => value.moments.pop(), (value) => { value.moments[0].attempt.photos[0].status = 'uploading' },
    (value) => { value.moments[0].attempt.photos[0].position = 'B' },
  ]) {
    const value = structuredClone(state); mutate(value)
    assert.equal(gallery.canOpenCaptureGallery(value), false)
  }
  assert.equal(gallery.canOpenCaptureGallery(null), false)
  assert.match(sourceText('src/components/camera/synchronized-capture-view.tsx'), /canOpenCaptureGallery\(captureState\) \|\| isUploading \|\| hasPendingCapture/)
})

await check('Metadata reads query each existing source table once without signing or creating records', async () => {
  const mock = database()
  const loaded = await loadServer(mock.db).loadCaptureGallery(options)
  assert.equal(gallery.isCaptureGalleryResponse(loaded.response), true)
  assert.deepEqual(mock.calls.queries.map((item) => item.table).sort(),
    ['room_capture_sessions', 'capture_session_members', 'capture_moments', 'capture_attempts', 'capture_images'].sort())
  assert.equal(mock.calls.signs.length, 0)
  assert.equal(mock.calls.rpc.length, 1)
  assert.equal(mock.calls.rpc[0].name, 'get_synchronized_capture_server_time')
  const metadata = JSON.stringify(loaded.response)
  for (const privateValue of [testCapability, fixture.roomId, fixture.participantId, fixture.partnerId, fixture.session.id,
    fixture.attempts[0].id, fixture.images[0].storage_path, 'signedUrl', 'storage_path']) assert.equal(metadata.includes(privateValue), false)
})

await check('Ready gallery exposes the authorized host flag independently of capture position', async () => {
  const hostInB = captureGalleryFixture()
  hostInB.members[0].position = 'B'
  hostInB.members[1].position = 'A'
  const host = await loadServer(database(hostInB).db).loadCaptureGallery({ ...options, access: hostInB.access })
  const guestAccess = { ...hostInB.access, participantId: hostInB.partnerId, isHost: false }
  const guestServer = loadServer(database(hostInB, { rpcCapability: otherCapability }).db)
  const guest = await guestServer.loadCaptureGallery({ ...options, capability: otherCapability, access: guestAccess })
  for (const [result, position, isHost] of [[host, 'B', true], [guest, 'A', false]]) {
    const snapshot = result.response
    assert.equal(gallery.isCaptureGalleryResponse(snapshot), true)
    assert.equal(snapshot.gallery.isHost, isHost)
    assert.equal(snapshot.gallery.participantPosition, position)
    for (const badFlag of [undefined, 'true', 1, null]) {
      assert.equal(gallery.isCaptureGalleryResponse({ ...snapshot, gallery: { ...snapshot.gallery, isHost: badFlag } }), false)
    }
  }
})

await check('Absent/incomplete sessions are safe states; ended valid captures remain read-only', async () => {
  const absent = database(fixture, { noSession: true })
  assert.equal((await loadServer(absent.db).loadCaptureGallery(options)).response.status, 'empty')
  assert.equal(absent.calls.queries.length, 1)
  const input = captureGalleryFixture(); input.session.phase = 'capturing'
  const incomplete = database(input)
  assert.equal((await loadServer(incomplete.db).loadCaptureGallery({ ...options, access: input.access })).response.status, 'not_ready')
  assert.equal(incomplete.calls.queries.length, 1)
  const ended = captureGalleryFixture(); ended.access.roomState = 'ended'
  assert.equal((await loadServer(database(ended).db).loadCaptureGallery({ ...options, access: ended.access })).response.gallery.roomState, 'ended')
})

await check('Source integrity, foreign membership/session, and expired database clock deny delivery', async () => {
  const invalid = captureGalleryFixture(); invalid.images.pop()
  await assert.rejects(loadServer(database(invalid).db).loadCaptureGallery(options), { status: 409, code: 'gallery_integrity_error' })
  await assert.rejects(server.loadCaptureGallery({ ...options, access: { ...fixture.access, participantId: fixtureUuid(999) } }), { status: 401, code: 'room_access_denied' })
  await assert.rejects(server.loadCaptureGallery({ ...options, expectedSessionId: fixtureUuid(999) }), { status: 409, code: 'session_changed' })
  await assert.rejects(loadServer(database(fixture, { times: ['denied'] }).db).loadCaptureGallery(options), { status: 401 })
  await assert.rejects(loadServer(database(fixture, { times: [Date.parse(fixture.access.expiresAt)] }).db).loadCaptureGallery(options), { status: 401 })
  await assert.rejects(loadServer(database(fixture, { queryError: 'capture_images' }).db).loadCaptureGallery(options), { status: 503 })
})

await check('One private signing batch maps paths to the requested refs and isolates missing objects', async () => {
  const mock = database(fixture, { missingPath: fixture.images[1].storage_path })
  const previews = await loadServer(mock.db).createCaptureGalleryPreviews({ ...options, expectedSessionId: fixture.session.opaque_id, photoRefs: [refs[1], refs[0]] })
  assert.equal(mock.calls.signs.length, 1)
  assert.deepEqual(mock.calls.buckets, ['room-photos'])
  assert.deepEqual(mock.calls.signs[0].paths, [fixture.images[1].storage_path, fixture.images[0].storage_path])
  assert.equal(previews.previews[0].status, 'unavailable')
  assert.equal(previews.previews[1].status, 'ready')
  assert.ok(previews.previews[1].url.includes(fixture.images[0].storage_path))
  assert.equal(gallery.isCaptureGalleryPreviewResponse(previews), true)
  assert.equal(mock.calls.rpc.length, 2)
})

await check('Foreign ref batches never sign; top-level Storage errors remain safe transient failures', async () => {
  const mock = database()
  await assert.rejects(loadServer(mock.db).createCaptureGalleryPreviews({ ...options, expectedSessionId: fixture.session.opaque_id,
    photoRefs: [refs[0], { attemptId: fixtureUuid(999), position: 'A' }] }), { status: 401, code: 'room_access_denied' })
  assert.equal(mock.calls.signs.length, 0)
  await assert.rejects(loadServer(database(fixture, { signError: true }).db).createCaptureGalleryPreviews({ ...options,
    expectedSessionId: fixture.session.opaque_id, photoRefs: [refs[0]] }), { status: 503, code: 'gallery_previews_failed' })
})

await check('URL TTL never renews room lifetime and access is rechecked after signing', async () => {
  assert.equal(gallery.getGalleryPreviewTtlSeconds(fixture.access.expiresAt, FIXTURE_TIME_MS), 300)
  assert.equal(gallery.getGalleryPreviewTtlSeconds(new Date(FIXTURE_TIME_MS + 12_500).toISOString(), FIXTURE_TIME_MS), 10)
  assert.equal(gallery.getGalleryPreviewTtlSeconds(new Date(FIXTURE_TIME_MS + 2_999).toISOString(), FIXTURE_TIME_MS), 0)
  assert.equal(gallery.getGalleryPreviewTtlSeconds('invalid', FIXTURE_TIME_MS), 0)
  const input = captureGalleryFixture(); input.access.expiresAt = new Date(FIXTURE_TIME_MS + 12_500).toISOString()
  const mock = database(input, { times: [FIXTURE_TIME_MS, FIXTURE_TIME_MS + 200] })
  const result = await loadServer(mock.db).createCaptureGalleryPreviews({ ...options, access: input.access, expectedSessionId: input.session.opaque_id, photoRefs: [refs[0]] })
  assert.equal(mock.calls.signs[0].ttl, 10)
  assert.equal(Date.parse(result.previews[0].expiresAt), FIXTURE_TIME_MS + 10_000)
  const expired = database(input, { times: [FIXTURE_TIME_MS, FIXTURE_TIME_MS + 12_500] })
  await assert.rejects(loadServer(expired.db).createCaptureGalleryPreviews({ ...options, access: input.access,
    expectedSessionId: input.session.opaque_id, photoRefs: [refs[0]] }), { status: 401 })
  assert.equal(expired.calls.signs.length, 1)
  const tooLate = database(input, { times: [FIXTURE_TIME_MS, FIXTURE_TIME_MS + 9_500] })
  await assert.rejects(loadServer(tooLate.db).createCaptureGalleryPreviews({ ...options, access: input.access,
    expectedSessionId: input.session.opaque_id, photoRefs: [refs[0]] }), { status: 503 })
})

function protectedRoutes(config = {}) {
  const input = config.fixture ?? captureGalleryFixture()
  const mock = database(input, config)
  class FixedDate extends Date { constructor(...args) { super(...(args.length ? args : [FIXTURE_TIME_MS])) } }
  const validation = loadSource('src/lib/room-validation.ts', { mocks: {
    '@/lib/supabase/admin': { createAdminClient: () => mock.db }, '@/lib/capability': capability,
    '@/lib/room-code': roomCode, '@/lib/room-presence': presence, '@/lib/photo-strip-finalization': finalization,
    '@/lib/room-request-security': requestSecurity,
  }, globals: { Date: FixedDate } })
  const api = loadSource('src/lib/capture-gallery-api.ts', { mocks: {
    'server-only': {}, 'next/headers': { cookies: async () => ({ get: (name) => {
      assert.equal(name, 'session_capability')
      const value = config.cookie === undefined ? testCapability : config.cookie
      return value ? { value } : undefined
    } }) },
    'next/server': { NextResponse: { json: (body, init) => Response.json(body, init) } },
    '@/lib/capture-gallery': gallery, '@/lib/room-validation': validation,
    '@/lib/room-request-security': requestSecurity,
  } })
  const server = loadServer(mock.db)
  const common = { '@/lib/capture-gallery-api': api, '@/lib/capture-gallery': gallery, '@/lib/capture-gallery-server': server }
  return {
    ...mock, validation, api,
    metadata: loadSource('src/app/api/rooms/[code]/capture-session/gallery/route.ts', { mocks: { ...common, '@/lib/webrtc-signaling': signaling } }),
    previews: loadSource('src/app/api/rooms/[code]/capture-session/gallery/previews/route.ts', { mocks: common }),
  }
}
const context = { params: Promise.resolve({ code: 'MOON-47' }) }
const endpoint = 'https://photobooth.example/api/rooms/MOON-47/capture-session/gallery'
const previewRequest = (body = { sessionId: fixture.session.opaque_id, photoRefs: [refs[0]] }, headers = {}) => new Request(`${endpoint}/previews`, {
  method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://photobooth.example', ...headers },
  body: typeof body === 'string' ? body : JSON.stringify(body),
})

await check('Real cookie authorization derives both A/B identities and excludes missing/foreign credentials', async () => {
  for (const cookie of [null, 'invalid', 'C'.repeat(43)]) {
    const routes = protectedRoutes({ cookie })
    const response = await routes.metadata.GET(new Request(endpoint), context)
    assert.equal(response.status, 401)
    assert.equal((await response.json()).code, 'room_access_denied')
    assert.equal(routes.calls.signs.length, 0)
    assert.equal(routes.calls.queries.some((query) => query.table === 'room_capture_sessions'), false)
  }
  for (const [cookie, position] of [[testCapability, 'A'], [otherCapability, 'B']]) {
    const routes = protectedRoutes({ cookie, rpcCapability: cookie })
    const response = await routes.metadata.GET(new Request(endpoint), context)
    assert.equal(response.status, 200)
    assert.equal((await response.json()).gallery.participantPosition, position)
    assert.equal(routes.calls.queries.filter((query) => query.table === 'rooms').length, 1)
    assert.equal(routes.calls.queries.filter((query) => query.table === 'participants').length, 1)
  }
})

await check('Protected routes enforce origin, JSON, streamed byte bounds, and unknown-field/query rejection', async () => {
  const invalid = [
    [previewRequest(undefined, { Origin: 'https://foreign.example' }), 403],
    [previewRequest('{}', { 'Content-Type': 'text/plain' }), 415],
    [previewRequest('{'), 400], [previewRequest({ sessionId: fixture.session.opaque_id, photoRefs: [refs[0]], participantId: fixture.participantId }), 400],
    [previewRequest('x'.repeat(16 * 1024 + 1)), 413], [previewRequest('{}', { 'Content-Length': String(16 * 1024 + 1) }), 413],
  ]
  for (const [request, status] of invalid) {
    const routes = protectedRoutes()
    assert.equal((await routes.previews.POST(request, context)).status, status)
    assert.equal(routes.calls.signs.length, 0)
  }
  for (const query of ['?participantId=forged', '?sessionId=invalid', `?sessionId=${fixture.session.opaque_id}&sessionId=${fixture.session.opaque_id}`]) {
    const routes = protectedRoutes()
    assert.equal((await routes.metadata.GET(new Request(endpoint + query), context)).status, 400)
    assert.equal(routes.calls.queries.some((item) => item.table === 'room_capture_sessions'), false)
  }
})

await check('All API responses stay private/no-store and never leak provider errors or relational IDs', async () => {
  for (const routes of [protectedRoutes(), protectedRoutes({ cookie: null }), protectedRoutes({ signError: true })]) {
    const responses = [await routes.metadata.GET(new Request(endpoint), context), await routes.previews.POST(previewRequest(), context)]
    for (const response of responses) {
      assert.equal(response.headers.get('cache-control'), 'private, no-store, max-age=0')
      assert.equal(response.headers.get('vary'), 'Cookie')
      assert.equal(response.headers.get('referrer-policy'), 'no-referrer')
      assert.equal(response.headers.get('x-content-type-options'), 'nosniff')
      const body = await response.text()
      assert.equal(body.includes('secret'), false)
      assert.equal(body.includes(fixture.roomId), false)
      assert.equal(body.includes(fixture.participantId), false)
    }
  }
})

function scheduler() {
  let now = FIXTURE_TIME_MS
  let id = 0
  const timers = new Map()
  const set = (callback, delay, interval = false) => {
    const next = ++id; timers.set(next, { callback, due: now + delay, delay, interval }); return next
  }
  return {
    timers, now: () => now,
    setTimeout: (callback, delay) => set(callback, delay), setInterval: (callback, delay) => set(callback, delay, true),
    clearTimeout: (id) => timers.delete(id), clearInterval: (id) => timers.delete(id),
    async advance(ms, settle = async () => {}) {
      const end = now + ms
      let ticks = 0
      while (true) {
        const next = [...timers.entries()].filter(([, timer]) => timer.due <= end).sort((a, b) => a[1].due - b[1].due)[0]
        if (!next) break
        assert.ok(++ticks < 1000, 'Unbounded timer/retry loop')
        const [timerId, timer] = next; now = timer.due
        if (timer.interval) timer.due += timer.delay
        else timers.delete(timerId)
        timer.callback()
        for (let index = 0; index < 20; index += 1) await Promise.resolve()
        await settle()
      }
      now = end
      for (let index = 0; index < 20; index += 1) await Promise.resolve()
      await settle()
    },
  }
}
function previewResponse(requested, clock, config = {}) {
  return { sessionId: config.sessionId ?? fixture.session.opaque_id, serverTimeMs: clock.now(),
    previews: requested.map((ref) => config.missing === key(ref) ? { ref, status: 'unavailable' } : {
      ref, status: 'ready', url: `https://storage.invalid/${ref.attemptId}/${ref.position}.jpg?generation=${config.generation ?? 1}`,
      expiresAt: new Date(clock.now() + (config.ttl ?? 300_000)).toISOString(), mimeType: 'image/jpeg',
    }) }
}
function cacheDriver(fetcher = (requested, clock) => previewResponse(requested, clock)) {
  const clock = scheduler()
  let entries = {}
  const calls = []
  let lost = 0
  let invalidated = 0
  const { CaptureGalleryPreviewCache } = loadSource('src/lib/capture-gallery-preview-cache.ts', {
    mocks: { '@/lib/capture-gallery': gallery }, globals: { setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout },
  })
  const cache = new CaptureGalleryPreviewCache({ sessionId: fixture.session.opaque_id, photoRefs: refs, now: clock.now,
    fetchPreviews: (requested, signal) => { calls.push({ refs: plain(requested), signal }); return fetcher(requested, clock, calls.length, signal) },
    onChange: (next) => { entries = next }, onAccessLost: () => { lost += 1 }, onMetadataInvalidated: () => { invalidated += 1 },
  })
  return { cache, clock, calls, get entries() { return entries }, get lost() { return lost }, get invalidated() { return invalidated } }
}

await check('Visible/selected preview demand batches and deduplicates; hidden moments are not signed', async () => {
  const driver = cacheDriver()
  driver.cache.setVisible(refs.slice(0, 2), true)
  driver.cache.setVisible(refs.slice(0, 2), true)
  driver.cache.select(refs[0])
  await driver.clock.advance(32)
  assert.equal(driver.calls.length, 1)
  assert.deepEqual(driver.calls[0].refs, refs.slice(0, 2))
  driver.cache.refreshVisible(); driver.cache.select(refs[0])
  await driver.clock.advance(5_000)
  assert.equal(driver.calls.length, 1)
  driver.cache.setVisible(refs.slice(2, 4), true)
  await driver.clock.advance(32)
  assert.deepEqual(driver.calls[1].refs, refs.slice(2, 4))
  driver.cache.select({ attemptId: fixtureUuid(999), position: 'A' })
  driver.cache.refreshVisible()
  driver.cache.dispose()
  assert.equal(driver.clock.timers.size, 0)
})

await check('Image errors renew only the failed photo once; stale events and rapid retries cannot loop', async () => {
  const driver = cacheDriver((requested, clock, generation) => previewResponse(requested, clock, { generation }))
  driver.cache.setVisible(refs.slice(0, 2), true)
  await driver.clock.advance(32)
  const oldUrl = driver.entries[key(refs[0])].url
  driver.cache.reportImageError(refs[0], oldUrl)
  driver.cache.reportImageError(refs[0], oldUrl)
  await driver.clock.advance(2_000)
  assert.equal(driver.calls.length, 2)
  assert.deepEqual(driver.calls[1].refs, [refs[0]])
  const nextUrl = driver.entries[key(refs[0])].url
  driver.cache.reportImageError(refs[0], oldUrl)
  assert.equal(driver.entries[key(refs[0])].url, nextUrl)
  driver.cache.reportImageError(refs[0], nextUrl)
  assert.equal(driver.entries[key(refs[0])].status, 'unavailable')
  driver.cache.refreshVisible(true)
  await driver.clock.advance(5_000)
  assert.equal(driver.calls.length, 2)
  driver.cache.retry(refs[0]); driver.cache.retry(refs[0])
  await driver.clock.advance(32)
  assert.equal(driver.calls.length, 3)
  assert.equal(driver.entries[key(refs[1])].status, 'ready')
  driver.cache.dispose()
})

await check('Near-expiry renewal signs only current demand and uses a shorter margin for short-lived URLs', async () => {
  assert.equal(gallery.galleryPreviewNeedsRefresh(300_000, 0, 269_999), false)
  assert.equal(gallery.galleryPreviewNeedsRefresh(300_000, 0, 270_000), true)
  assert.equal(gallery.galleryPreviewNeedsRefresh(10_000, 0, 7_999), false)
  assert.equal(gallery.galleryPreviewNeedsRefresh(10_000, 0, 8_000), true)
  const driver = cacheDriver()
  driver.cache.setVisible(refs.slice(0, 4), true)
  await driver.clock.advance(32)
  driver.cache.setVisible(refs.slice(0, 2), false)
  await driver.clock.advance(270_000)
  driver.cache.refreshVisible()
  await driver.clock.advance(32)
  assert.equal(driver.calls.length, 2)
  assert.deepEqual(driver.calls[1].refs, refs.slice(2, 4))
  driver.cache.dispose()
})

await check('Failed proactive renewal retains a usable image but has no automatic retry storm', async () => {
  const driver = cacheDriver((requested, clock, count) => {
    if (count > 1) throw new Error('offline')
    return previewResponse(requested, clock, { ttl: 10_000 })
  })
  driver.cache.setVisible([refs[0]], true)
  await driver.clock.advance(8_032)
  driver.cache.refreshVisible()
  await driver.clock.advance(32)
  assert.equal(driver.calls.length, 2)
  assert.equal(driver.entries[key(refs[0])].status, 'ready')
  for (let tick = 0; tick < 10; tick += 1) { driver.cache.refreshVisible(); await driver.clock.advance(1_000) }
  assert.equal(driver.calls.length, 2)
  assert.equal(driver.entries[key(refs[0])].status, 'unavailable')
  assert.equal(driver.entries[key(refs[0])].url, undefined)
  driver.cache.refreshVisible(true)
  await driver.clock.advance(32)
  assert.equal(driver.calls.length, 3)
  driver.cache.refreshVisible(true)
  await driver.clock.advance(3_000)
  assert.equal(driver.calls.length, 3)
  driver.cache.dispose()
})

await check('Unavailable Storage previews remain per-photo and reconnect/manual recovery is bounded', async () => {
  const driver = cacheDriver((requested, clock) => previewResponse(requested, clock, { missing: key(refs[0]) }))
  driver.cache.setVisible(refs.slice(0, 2), true)
  await driver.clock.advance(32)
  assert.equal(driver.entries[key(refs[0])].status, 'unavailable')
  assert.equal(driver.entries[key(refs[1])].status, 'ready')
  driver.cache.refreshVisible(true); driver.cache.refreshVisible(true)
  await driver.clock.advance(2_000)
  assert.equal(driver.calls.length, 2)
  assert.deepEqual(driver.calls[1].refs, [refs[0]])
  driver.cache.refreshVisible(true)
  await driver.clock.advance(10_000)
  assert.equal(driver.calls.length, 2)
  driver.cache.retry(refs[0])
  await driver.clock.advance(32)
  assert.equal(driver.calls.length, 3)
  driver.cache.dispose()
})

await check('Disposed, aborted, foreign-session, and expired preview responses cannot restore stale URLs', async () => {
  let resolve
  const driver = cacheDriver(() => new Promise((done) => { resolve = done }))
  driver.cache.setVisible([refs[0]], true)
  await driver.clock.advance(32)
  driver.cache.dispose()
  assert.equal(driver.calls[0].signal.aborted, true)
  assert.equal(driver.clock.timers.size, 0)
  resolve(previewResponse([refs[0]], driver.clock))
  await driver.clock.advance(0)
  assert.deepEqual(plain(driver.entries), {})
  driver.cache.retry(refs[0]); driver.cache.refreshVisible(true)
  await driver.clock.advance(5_000)
  assert.equal(driver.calls.length, 1)
  for (const response of [
    (requested, clock) => previewResponse(requested, clock, { sessionId: fixtureUuid(999) }),
    (requested, clock) => previewResponse(requested, clock, { ttl: -1 }),
    (requested, clock) => previewResponse([refs[1]], clock),
  ]) {
    const unsafe = cacheDriver(response); unsafe.cache.setVisible([refs[0]], true)
    await unsafe.clock.advance(32)
    assert.equal(unsafe.entries[key(refs[0])].status, 'unavailable')
    assert.equal(unsafe.entries[key(refs[0])].url, undefined)
    unsafe.cache.dispose()
  }
})

await check('Access loss is terminal; source conflict/BFCache pause clears previews until fresh metadata', async () => {
  const denied = cacheDriver(() => { throw new gallery.CaptureGalleryRequestError('Denied', 401, 'room_access_denied') })
  denied.cache.setVisible([refs[0]], true); await denied.clock.advance(32)
  assert.equal(denied.lost, 1); assert.deepEqual(plain(denied.entries), {}); assert.equal(denied.clock.timers.size, 0)
  denied.cache.retry(refs[0]); denied.cache.refreshVisible(true); await denied.clock.advance(10_000)
  assert.equal(denied.calls.length, 1)
  const conflict = cacheDriver((requested, clock, count) => {
    if (count === 1) throw new gallery.CaptureGalleryRequestError('Changed', 409, 'session_changed')
    return previewResponse(requested, clock)
  })
  conflict.cache.setVisible([refs[0]], true); await conflict.clock.advance(32)
  assert.equal(conflict.invalidated, 1); assert.deepEqual(plain(conflict.entries), {})
  conflict.cache.refreshVisible(true); await conflict.clock.advance(5_000)
  assert.equal(conflict.calls.length, 1)
  conflict.cache.resume(); await conflict.clock.advance(32)
  assert.equal(conflict.calls.length, 2)
  conflict.cache.pause(); assert.deepEqual(plain(conflict.entries), {}); assert.equal(conflict.clock.timers.size, 0)
  conflict.cache.dispose()
})

function hookDriver(initial = captureGalleryMetadata(), initialFailure = null) {
  const clock = scheduler()
  const slots = []
  let cursor = 0
  let dirty = false
  let effects = []
  let current
  let mounted = true
  const calls = []
  const listeners = new Map()
  let fetcher = () => captureGalleryMetadata()
  const depsChanged = (previous, next) => !previous || previous.length !== next.length || next.some((value, index) => value !== previous[index])
  const react = {
    useState(initial) {
      const index = cursor++
      slots[index] ??= { value: typeof initial === 'function' ? initial() : initial }
      return [slots[index].value, (next) => {
        const value = typeof next === 'function' ? next(slots[index].value) : next
        if (value !== slots[index].value) { slots[index].value = value; dirty = true }
      }]
    },
    useRef(initial) { const index = cursor++; slots[index] ??= { value: { current: initial } }; return slots[index].value },
    useCallback(callback, deps) {
      const index = cursor++
      if (depsChanged(slots[index]?.deps, deps)) slots[index] = { deps, value: callback }
      return slots[index].value
    },
    useEffect(effect, deps) {
      const index = cursor++
      if (!depsChanged(slots[index]?.deps, deps)) return
      const previous = slots[index]; slots[index] = { deps }
      effects.push(() => { previous?.cleanup?.(); slots[index].cleanup = effect() })
    },
  }
  const browser = { ...clock, visibilityState: 'visible',
    addEventListener: (name, listener) => listeners.set(name, [...(listeners.get(name) ?? []), listener]),
    removeEventListener: (name, listener) => listeners.set(name, (listeners.get(name) ?? []).filter((value) => value !== listener)),
  }
  const { useCaptureGallery } = loadSource('src/hooks/use-capture-gallery.ts', { mocks: {
    react, '@/lib/capture-gallery': gallery, '@/lib/capture-gallery-client': client,
  }, globals: {
    window: browser, document: browser, performance: { now: () => clock.now() - FIXTURE_TIME_MS },
    fetch: async (url, init) => {
      calls.push({ url, ...init })
      const result = await fetcher(url, init)
      return result instanceof Response ? result : Response.json(result)
    },
  } })
  function HookHarness() {
    assert.ok(mounted)
    cursor = 0; dirty = false; effects = []
    current = useCaptureGallery('MOON-47', initial, initialFailure)
    effects.forEach((effect) => effect())
  }
  async function settle() {
    for (let tick = 0; tick < 40; tick += 1) { await Promise.resolve(); if (dirty && mounted) HookHarness() }
  }
  HookHarness()
  return { clock, calls, browser, settle, get current() { return current },
    fetchWith: (next) => { fetcher = next },
    dispatch: (name, event = {}) => { (listeners.get(name) ?? []).forEach((listener) => listener(event)) },
    listenerCount: () => [...listeners.values()].reduce((total, values) => total + values.length, 0),
    unmount: () => { mounted = false; slots.forEach((slot) => slot.cleanup?.()) },
  }
}

await check('Camera-free refresh reuses hydration metadata and restores via cookie HTTP polling/focus/online', async () => {
  const driver = hookDriver()
  await driver.settle(); assert.equal(driver.calls.length, 0)
  await driver.clock.advance(10_000, driver.settle)
  assert.equal(driver.calls.length, 1)
  assert.ok(driver.calls[0].url.includes(`sessionId=${fixture.session.opaque_id}`))
  assert.equal(driver.calls[0].credentials, 'same-origin'); assert.equal(driver.calls[0].cache, 'no-store')
  driver.browser.visibilityState = 'hidden'
  await driver.clock.advance(20_000, driver.settle); assert.equal(driver.calls.length, 1)
  driver.browser.visibilityState = 'visible'; driver.dispatch('visibilitychange'); driver.dispatch('focus'); driver.dispatch('online')
  await driver.settle(); assert.equal(driver.calls.length, 2); assert.equal(driver.current.status, 'ready')
  driver.unmount(); assert.equal(driver.clock.timers.size, 0); assert.equal(driver.listenerCount(), 0)
})

await check('Metadata-only capture revisions/room-end recovery do not replace the source preview cache', async () => {
  const initial = captureGalleryMetadata()
  const driver = hookDriver(initial)
  driver.fetchWith(() => {
    const result = captureGalleryMetadata(); result.gallery.captureRevision += 1; result.gallery.roomState = 'ended'
    result.gallery.serverTimeMs = driver.clock.now(); return result
  })
  await driver.clock.advance(10_000, driver.settle)
  assert.equal(driver.current.gallery.photos, initial.gallery.photos)
  assert.equal(driver.current.gallery.participants, initial.gallery.participants)
  assert.equal(driver.current.gallery.roomState, 'ended')
  assert.equal(driver.current.gallery.captureRevision, initial.gallery.captureRevision + 1)
  assert.equal(driver.current.isRefreshing, false)
  driver.unmount()
})

await check('One in-flight metadata request, cooldown/backoff, stale revisions, and explicit session reopening', async () => {
  const driver = hookDriver()
  let resolve
  driver.fetchWith(() => new Promise((done) => { resolve = done }))
  await driver.clock.advance(2_000, driver.settle)
  const first = driver.current.retry(); const second = driver.current.retry()
  assert.equal(first, second); assert.equal(driver.calls.length, 1)
  const stale = captureGalleryMetadata(); stale.gallery.captureRevision -= 1
  resolve(stale); await driver.settle()
  assert.equal(driver.current.gallery.captureRevision, fixture.session.revision)
  assert.equal(driver.current.isRefreshing, false)
  await driver.current.retry(); assert.equal(driver.calls.length, 1)
  driver.fetchWith(() => Response.json({ error: 'Changed', code: 'session_changed' }, { status: 409 }))
  await driver.clock.advance(2_000, driver.settle)
  await driver.current.retry(); await driver.settle()
  assert.equal(driver.current.status, 'unavailable'); assert.equal(driver.current.gallery, null)
  const count = driver.calls.length
  await driver.clock.advance(20_000, driver.settle); assert.equal(driver.calls.length, count)
  driver.fetchWith(() => captureGalleryMetadata())
  await driver.current.retry(); await driver.settle()
  assert.equal(driver.calls.at(-1).url.includes('?sessionId='), false)
  assert.equal(driver.current.status, 'ready')
  driver.fetchWith(() => { throw new Error('offline') })
  await driver.clock.advance(2_000, driver.settle); await driver.current.retry(); await driver.settle()
  const offlineCount = driver.calls.length
  driver.dispatch('focus'); driver.dispatch('online'); await driver.settle()
  assert.equal(driver.calls.length, offlineCount); assert.equal(driver.current.gallery !== null, true)
  driver.unmount()
})

await check('Local absolute expiry/cookie denial clears metadata and stops requests, timers, and retries', async () => {
  const initial = captureGalleryMetadata(); initial.gallery.expiresAt = new Date(FIXTURE_TIME_MS + 3_000).toISOString()
  const driver = hookDriver(initial)
  await driver.clock.advance(3_000, driver.settle)
  assert.equal(driver.current.status, 'unavailable'); assert.equal(driver.current.gallery, null)
  assert.equal(driver.clock.timers.size, 0); assert.equal(driver.listenerCount(), 0)
  await driver.current.retry(); driver.dispatch('online'); await driver.settle(); assert.equal(driver.calls.length, 0)
  driver.unmount()
  const denied = hookDriver()
  denied.fetchWith(() => Response.json({ error: 'Denied', code: 'room_access_denied' }, { status: 401 }))
  await denied.clock.advance(10_000, denied.settle)
  assert.equal(denied.current.gallery, null); assert.equal(denied.clock.timers.size, 0)
  await denied.current.retry(); denied.dispatch('focus'); await denied.settle(); assert.equal(denied.calls.length, 1)
  denied.unmount()
  const initiallyDenied = hookDriver(null, { error: 'Denied', code: 'room_access_denied' })
  assert.equal(initiallyDenied.clock.timers.size, 0); assert.equal(initiallyDenied.listenerCount(), 0)
  initiallyDenied.unmount()
})

await check('Unmount/BFCache suppresses late metadata and resumes only through fresh authorization', async () => {
  const driver = hookDriver()
  let resolve
  driver.fetchWith(() => new Promise((done) => { resolve = done }))
  await driver.clock.advance(2_000, driver.settle)
  void driver.current.retry(); await driver.settle()
  driver.dispatch('pagehide'); await driver.settle()
  assert.equal(driver.current.gallery, null); assert.equal(driver.calls[0].signal.aborted, true)
  resolve(captureGalleryMetadata()); await driver.settle(); assert.equal(driver.current.gallery, null)
  driver.fetchWith(() => captureGalleryMetadata())
  await driver.clock.advance(2_000, driver.settle)
  driver.dispatch('pageshow', { persisted: true }); await driver.settle()
  assert.equal(driver.current.status, 'ready'); assert.equal(driver.calls.length, 2)
  driver.unmount(); assert.equal(driver.clock.timers.size, 0)
})

await check('Room bootstrap restores completion before camera mounting and classic selection remounts its own context', async () => {
  const jsx = { jsx: (type, props, key) => ({ type, props, key }), jsxs: (type, props, key) => ({ type, props, key }) }
  const RoomClient = () => assert.fail('Server bootstrap must not execute camera client')
  const Resume = () => {}
  const GalleryClient = () => {}
  function pageModule(response, failure = null) {
    let loads = 0
    const compiledPage = loadSource('src/app/room/[code]/page.tsx', { mocks: {
      'react/jsx-runtime': jsx, 'next/link': () => {}, 'next/headers': { cookies: async () => ({ get: () => ({ value: testCapability }) }) },
      '@/lib/room-validation': { authorizeRoomCapability: async () => fixture.access },
      '@/components/room/room-client': { RoomClient }, '@/components/gallery/capture-gallery-resume': { CaptureGalleryResume: Resume },
      '@/components/gallery/capture-gallery-client': { CaptureGalleryClient: GalleryClient },
      '@/lib/capture-gallery-api': { galleryFailure: () => ({ failure: { code: 'gallery_load_failed', error: 'Retry' } }) },
      '@/lib/capture-gallery-server': { loadCaptureGallery: async () => { loads += 1; if (failure) throw failure; return { response } } },
    } })
    return { page: compiledPage.default, get loads() { return loads } }
  }
  function find(node, type) {
    if (!node || typeof node !== 'object') return null
    if (node.type === type) return node
    const children = node.props?.children
    for (const child of Array.isArray(children) ? children : [children]) { const found = find(child, type); if (found) return found }
    return null
  }
  const props = { params: Promise.resolve({ code: 'MOON-47' }), searchParams: Promise.resolve({}) }
  const complete = pageModule(captureGalleryMetadata())
  assert.ok(find(await complete.page(props), Resume)); assert.equal(complete.loads, 1)
  const classic = await complete.page({ ...props, searchParams: Promise.resolve({ experience: 'classic' }) })
  assert.equal(find(classic, RoomClient).key, 'classic')
  assert.equal(find(classic, RoomClient).props.initialCaptureExperience, 'classic')
  assert.equal(complete.loads, 1)
  const unavailable = pageModule(null, new Error('offline'))
  assert.ok(find(await unavailable.page(props), GalleryClient))
  const incomplete = pageModule({ status: 'not_ready', sessionId: fixture.session.opaque_id, ...fixture.access, serverTimeMs: FIXTURE_TIME_MS })
  assert.equal(find(await incomplete.page(props), RoomClient).key, 'synchronized')
})

await check('Photo dialog cycles boundary Tab/Shift+Tab focus through enabled actions', () => {
  const jsx = { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) }
  const document = { activeElement: null }
  const controls = Array.from({ length: 3 }, () => ({ focus() { document.activeElement = this } }))
  const { CaptureGallery } = loadSource('src/components/gallery/capture-gallery.tsx', {
    mocks: {
      'react/jsx-runtime': jsx, 'next/link': () => {}, './capture-gallery.module.css': {},
      '@/lib/capture-gallery': gallery,
      react: {
        useState: (value) => [value, () => {}], useRef: (value) => ({ current: value }),
        useEffect: () => {}, useMemo: (calculate) => calculate(),
      },
    },
    globals: { document },
  })
  const tree = CaptureGallery({ gallery: captureGalleryMetadata().gallery, entries: {}, nowMs: FIXTURE_TIME_MS })
  const dialog = tree.props.children.find((child) => child?.type === 'dialog')
  function pressTab(active, shiftKey) {
    document.activeElement = active
    let prevented = false
    dialog.props.onKeyDown({ key: 'Tab', shiftKey, preventDefault: () => { prevented = true },
      currentTarget: { querySelectorAll: (selector) => {
        assert.equal(selector, 'button:not(:disabled)')
        return controls
      } },
    })
    return prevented
  }
  assert.equal(pressTab(controls[0], true), true)
  assert.equal(document.activeElement, controls[2])
  assert.equal(pressTab(controls[2], false), true)
  assert.equal(document.activeElement, controls[0])
  assert.equal(pressTab(controls[1], false), false)
  assert.equal(document.activeElement, controls[1])
})

await check('Private Storage/browser-role boundaries and classic capture/editor contracts are preserved', () => {
  const migration002 = sourceText('supabase/migrations/002_shared_photo_strips.sql')
  const migration005 = sourceText('supabase/migrations/005_authoritative_capture_sessions.sql')
  assert.match(migration002, /false[\s\S]*10485760[\s\S]*image\/jpeg/i)
  assert.match(migration005, /ALTER TABLE capture_images ENABLE ROW LEVEL SECURITY/)
  assert.match(migration005, /REVOKE ALL ON TABLE capture_images FROM PUBLIC, anon, authenticated/)
  assert.doesNotMatch(sourceText('src/lib/capture-gallery-server.ts'), /getPublicUrl|\.insert\(|\.update\(|\.delete\(/)
  for (const path of ['src/components/gallery/capture-gallery-client.tsx', 'src/hooks/use-capture-gallery.ts', 'src/hooks/use-capture-gallery-previews.ts', 'src/app/room/[code]/gallery/page.tsx']) {
    const source = ts.createSourceFile(path, sourceText(path), ts.ScriptTarget.ES2022, true)
    function checkDependency(node) {
      if (ts.isImportDeclaration(node)) {
        assert.doesNotMatch(node.moduleSpecifier.text, /use-camera|use-room-webrtc|photo-strip-context|use-room-realtime/, path)
      }
      if (ts.isIdentifier(node)) {
        assert.doesNotMatch(node.text, /^(useCamera|useRoomWebRtc|PhotoStripProvider|useRoomRealtime|getUserMedia|RTCPeerConnection)$/, path)
      }
      ts.forEachChild(node, checkDependency)
    }
    checkDependency(source)
  }
  const room = sourceText('src/components/room/room-client.tsx')
  assert.match(room, /setCompletedCaptureId\(sessionId\)[\s\S]*stopRoomCamera\(\)/)
  assert.match(room, /roomActive:.*!completedCaptureId/)
  assert.match(room, /enabled:.*!completedCaptureId/)
  assert.ok(room.indexOf('if (completedCaptureId') < room.indexOf('if (isEnded) {\n    return'))
  assert.match(room, /contextPhotos\.length === 4/)
  assert.match(sourceText('src/lib/shared-photos.ts'), /SHARED_PHOTO_COUNT = 4/)
  assert.match(sourceText('src/components/editor/photo-strip-editor.tsx'), /photos\.length !== 4/)
})

console.log(`\n${passed} read-only capture-gallery test groups passed. Live database/Storage and physical devices remain manual.`)
