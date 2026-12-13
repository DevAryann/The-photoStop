import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'

// Real request helpers and all 12 mutation handlers with isolated boundaries.
// No .env, Supabase client, network, database, Storage, or browser is opened.
// Synthetic JPEG headers/RPC fixtures do not prove image decoding or live SQL.
const require = createRequire(import.meta.url)
const compiledSources = new Map()
const sourceText = (path) => readFileSync(fileURLToPath(new URL(`../${path}`, import.meta.url)), 'utf8')
function loadSource(path, { mocks = {}, env = {}, globals = {} } = {}) {
  const filename = fileURLToPath(new URL(`../${path}`, import.meta.url))
  if (!compiledSources.has(path)) {
    compiledSources.set(path, ts.transpileModule(sourceText(path), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
      fileName: filename,
    }).outputText)
  }
  const compiled = { exports: {} }
  runInNewContext(compiledSources.get(path), {
    module: compiled, exports: compiled.exports,
    require: (name) => {
      if (Object.hasOwn(mocks, name)) return mocks[name]
      assert.ok(!name.startsWith('@/') && name !== 'server-only' && !name.startsWith('next/'), `Missing isolated dependency: ${name}`)
      return require(name)
    },
    process: { env }, console, Error, Date, URL, Headers, Request, Response,
    AbortController, DOMException, ReadableStream, TextEncoder, TextDecoder, Uint8Array, performance,
    ...globals,
  }, { filename })
  return compiled.exports
}
const plain = (value) => JSON.parse(JSON.stringify(value))
const capabilities = loadSource('src/lib/capability.ts')
const codes = loadSource('src/lib/room-code.ts')
const signaling = loadSource('src/lib/webrtc-signaling.ts')
const capture = loadSource('src/lib/capture-session.ts')
const shared = loadSource('src/lib/shared-photos.ts')
const finalization = loadSource('src/lib/photo-strip-finalization.ts', { mocks: {
  '@/lib/photo-filters': loadSource('src/lib/photo-filters.ts'),
} })
const jpeg = loadSource('src/lib/jpeg.ts')
const gallery = loadSource('src/lib/capture-gallery.ts', { mocks: {
  '@/lib/capture-session': capture, '@/lib/shared-photos': shared, '@/lib/webrtc-signaling': signaling,
} })
const uuid = (index) => `${index.toString(16).padStart(8, '0')}-0000-4000-8000-${index.toString(16).padStart(12, '0')}`
const origin = 'https://photobooth.example'
const roomCode = 'MOON-47'
const capability = 'A'.repeat(43)
const roomId = uuid(1)
const participantId = uuid(2)
const sessionRowId = uuid(3)
const attemptRowId = uuid(4)
const imageRowId = uuid(5)
const sessionId = uuid(20)
const attemptId = uuid(21)
const clientId = uuid(22)
const publicationId = uuid(23)
const negotiationId = uuid(24)
const messageId = uuid(25)
const fixedTime = Date.parse('2026-11-15T10:00:00.000Z')
const timestamp = new Date(fixedTime).toISOString()
const expiresAt = new Date(fixedTime + 1800_000).toISOString()
const storagePath = `capture-sessions/${sessionId}/${uuid(26)}.jpg`
const uploadToken = 'synthetic-narrow-upload-token'
const previewUrl = `https://storage.invalid/object/sign/${storagePath}?token=synthetic-preview-token`
const privateProviderText = ['private provider details', capability, capabilities.hashCapability(capability),
  roomId, participantId, storagePath, uploadToken, previewUrl, '192.0.2.123', 'private-user-agent'].join(' ')
const providerError = { code: '08006', message: privateProviderText, details: privateProviderText, hint: privateProviderText }
const denied = { code: 'P0001', message: 'room_access_denied' }
const renderConfig = {
  backgroundColor: '#faf8f3', stripStyle: 'polaroid', photoFilter: 'vintage',
  stickers: [{ id: uuid(27), emoji: '❤️', slot: 0 }, { id: uuid(28), emoji: '✨', slot: 7 }], caption: 'Together 🌸',
}
const baseImage = { attemptId, clientId, generation: 1 }
const signalBody = { action: 'signal', clientId, generation: 1, sequence: 1, negotiationId, type: 'offer', payload: { sdp: 'v=0\r\n' } }
const candidate = { candidate: 'candidate:1 1 udp 1 192.0.2.123 5000 typ host', sdpMid: '0', sdpMLineIndex: 0 }
const validJpegHeader = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 7, 8, 0x01, 0xe0, 0x02, 0x80])
const definitions = [
  { key: 'create', path: 'src/app/api/rooms/route.ts', url: '/api/rooms', method: 'POST', status: 201, rpc: 'create_room' },
  { key: 'join', path: 'src/app/api/rooms/join/route.ts', url: '/api/rooms/join', method: 'POST', budget: 2048, status: 200,
    body: { roomCode: ' moon-47 ' }, rpc: 'join_room' },
  { key: 'end', path: 'src/app/api/rooms/[code]/end/route.ts', url: `/api/rooms/${roomCode}/end`, method: 'POST', status: 200, rpc: 'end_room' },
  { key: 'finalize', path: 'src/app/api/rooms/[code]/finalize/route.ts', url: `/api/rooms/${roomCode}/finalize`, method: 'POST', budget: 16384, status: 200,
    body: { photoSetId: publicationId, renderConfig }, rpc: 'finalize_photo_strip' },
  { key: 'photosPost', path: 'src/app/api/rooms/[code]/photos/route.ts', url: `/api/rooms/${roomCode}/photos`, method: 'POST', budget: 4096, status: 200,
    body: { publicationId, files: Array.from({ length: 4 }, () => ({ size: 80_000, mimeType: 'image/jpeg' })) } },
  { key: 'photosPatch', path: 'src/app/api/rooms/[code]/photos/route.ts', url: `/api/rooms/${roomCode}/photos`, method: 'PATCH', budget: 4096, status: 200,
    body: { publicationId } },
  { key: 'capturePost', path: 'src/app/api/rooms/[code]/capture-session/route.ts', url: `/api/rooms/${roomCode}/capture-session`, method: 'POST', status: 201,
    rpc: 'get_or_create_room_capture_session' },
  { key: 'capturePatch', path: 'src/app/api/rooms/[code]/capture-session/route.ts', url: `/api/rooms/${roomCode}/capture-session`, method: 'PATCH', budget: 2048, status: 200,
    body: { action: 'ready', clientId, generation: 1 }, rpc: 'set_synchronized_capture_readiness' },
  { key: 'imagePost', path: 'src/app/api/rooms/[code]/capture-session/image/route.ts', url: `/api/rooms/${roomCode}/capture-session/image`, method: 'POST', budget: 16384, status: 200,
    body: { ...baseImage, size: 80_000, mimeType: 'image/jpeg' } },
  { key: 'imagePatch', path: 'src/app/api/rooms/[code]/capture-session/image/route.ts', url: `/api/rooms/${roomCode}/capture-session/image`, method: 'PATCH', budget: 16384, status: 200,
    body: { ...baseImage, capturedAt: timestamp, timing: { scheduledDeltaMs: -1.234, monotonicLatenessMs: 1.234, clockOffsetMs: 2.345,
      clockRoundTripMs: 32, captureDurationMs: 4, jpegEncodingMs: 5, recovery: true, uploadCompletedAt: timestamp } }, rpc: 'complete_synchronized_capture_upload' },
  { key: 'signaling', path: 'src/app/api/rooms/[code]/webrtc/signaling/route.ts', url: `/api/rooms/${roomCode}/webrtc/signaling`, method: 'POST', budget: 112640, status: 201,
    body: signalBody, rpc: 'enqueue_webrtc_signal' },
  { key: 'previews', path: 'src/app/api/rooms/[code]/capture-session/gallery/previews/route.ts', url: `/api/rooms/${roomCode}/capture-session/gallery/previews`, method: 'POST', budget: 16384, status: 200,
    body: { sessionId, photoRefs: [{ attemptId, position: 'A' }, { attemptId, position: 'B' }] } },
]
const definition = (key) => definitions.find((item) => item.key === key)
const context = { params: Promise.resolve({ code: roomCode }) }
const encoder = new TextEncoder()

function securityModule(nodeEnv = 'production', logger = console, globals = {}) {
  return loadSource('src/lib/room-request-security.ts', {
    env: { NODE_ENV: nodeEnv }, globals: { console: logger, ...globals },
    mocks: { 'server-only': {}, 'next/server': { NextResponse: Response },
      '@/lib/webrtc-origin': loadSource('src/lib/webrtc-origin.ts', { env: { NODE_ENV: nodeEnv } }) },
  })
}
const security = securityModule()
function requestFor(item, overrides = {}) {
  const body = Object.hasOwn(overrides, 'body') ? overrides.body : item.body === undefined ? undefined : JSON.stringify(item.body)
  const headers = new Headers(overrides.headers)
  if (overrides.origin !== null) headers.set('Origin', overrides.origin ?? origin)
  if (item.body !== undefined && overrides.contentType !== null) headers.set('Content-Type', overrides.contentType ?? 'application/json')
  return new Request(overrides.url ?? `${origin}${item.url}`, {
    method: item.method, headers, body, signal: overrides.signal,
    ...(body instanceof ReadableStream ? { duplex: 'half' } : {}),
  })
}
const helperRequest = (body, options = {}) => requestFor(definition('join'), { body, ...options })
function streamChunks(chunks, cancel = () => {}) {
  let index = 0
  return new ReadableStream({
    pull(controller) { if (index < chunks.length) controller.enqueue(chunks[index++]); else controller.close() },
    cancel,
  }, { highWaterMark: 0 })
}
async function boundedCompletion(work) {
  let timer
  try {
    return await Promise.race([work, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Bounded rejection hung')), 1000) })])
  } finally { clearTimeout(timer) }
}
function privateResponse(response) {
  assert.equal(response.headers.get('cache-control'), 'private, no-store, max-age=0')
  assert.equal(response.headers.get('vary'), 'Cookie')
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer')
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff')
  assert.equal(response.headers.get('access-control-allow-origin'), null)
}

function harness(item, config = {}) {
  const calls = { cookies: 0, auth: [], generated: [], writes: [], dbClients: 0, rpc: [], queries: [], mutations: [], storage: [],
    member: [], captureLoads: [], captureBroadcasts: [], previews: [], broadcasts: [], logs: [] }
  const logger = Object.fromEntries(['error', 'warn', 'info'].map((level) => [level, (...args) => calls.logs.push([level, ...args])]))
  const requestSecurity = securityModule(config.nodeEnv ?? 'production', logger)
  const access = { roomId, participantId, roomState: config.roomState ?? 'active', expiresAt,
    participant: { key: 'participant-1', displayName: 'Participant 1' }, hostKey: 'participant-1', isHost: true, finalization: config.finalized ? { photoSetId: publicationId } : null }
  const member = { sessionId: sessionRowId, participantId, position: 'A' }
  const state = { sessionId, phase: 'capturing', revision: 1, participantPosition: 'A', serverTimeMs: fixedTime,
    members: ['A', 'B'].map((position) => ({ position, ready: true, connected: true })),
    moments: Array.from({ length: 6 }, (_, index) => ({ captureIndex: index + 1, status: 'pending', attempt: null })),
    currentMoment: 1, currentAttempt: null, completedMomentCount: 0 }
  let currentCookie = Object.hasOwn(config, 'cookie') ? config.cookie : capability
  const trackedCapabilities = { ...capabilities, generateCapability() {
    const value = capabilities.generateCapability(); calls.generated.push(value); return value
  } }
  const photoSet = { room_id: roomId, participant_id: participantId, status: config.photoSetReady ? 'ready' : 'uploading',
    storage_paths: shared.getSharedPhotoPaths(publicationId), ready_at: config.photoSetReady ? timestamp : null }
  const db = {
    async rpc(name, args) {
      calls.rpc.push({ name, args: plain(args) })
      if (config.throwProvider) throw new Error(privateProviderText)
      if (config.rpcError) return { data: null, error: config.rpcError }
      if (config.rpc) return config.rpc(name, args)
      const data = {
        create_room: [{ room_id: roomId, participant_id: participantId }],
        join_room: [{ room_id: roomId, participant_id: participantId, room_code: args.p_room_code, room_state: 'active' }],
        end_room: [{ room_state: 'ended', room_ended_at: timestamp }],
        finalize_photo_strip: [{ finalized_photo_set_id: args.p_photo_set_id, room_finalized_at: timestamp, render_config: args.p_render_config }],
        get_or_create_room_capture_session: [{ capture_session_id: sessionRowId, opaque_session_id: sessionId,
          capture_phase: 'camera_setup', capture_revision: 1, capture_created_at: timestamp, capture_updated_at: timestamp,
          participant_position: 'A', was_created: true }],
        set_synchronized_capture_readiness: null, restart_synchronized_capture_attempt: null,
        complete_synchronized_capture_upload: 'complete',
        claim_webrtc_client: [{ client_generation: '1', last_signal_sequence: '0', client_lease_expires_at: expiresAt, participant_position: 'A' }],
        renew_webrtc_client: [{ client_lease_expires_at: expiresAt }], release_webrtc_client: null, acknowledge_webrtc_signals: null,
        enqueue_webrtc_signal: [{ message_opaque_id: messageId, recipient_inbox_revision: '7', message_expires_at: expiresAt, was_deduplicated: config.deduplicated === true }],
      }
      if (name === 'get_synchronized_capture_server_time') return config.resume ? { data: timestamp, error: null } : { data: null, error: denied }
      assert.ok(Object.hasOwn(data, name), `Unexpected isolated RPC ${name}`)
      return { data: data[name], error: null }
    },
    from(table) {
      const call = { table, filters: [], operation: 'select' }; calls.queries.push(call)
      function result(single = false) {
        if (config.throwProvider) throw new Error(privateProviderText)
        if (config.queryError === table && (!config.queryOperation || config.queryOperation === call.operation)) return { data: null, error: providerError }
        let data
        if (table === 'capture_moments') data = Array.from({ length: 6 }, (_, index) => ({ capture_index: index + 1 }))
        else if (table === 'capture_attempts') data = { id: attemptRowId, result_state: 'pending' }
        else if (table === 'capture_images') data = { id: imageRowId, storage_path: storagePath, upload_status: config.imageVerified ? 'verified' : 'reserved' }
        else if (table === 'room_photo_sets') data = call.operation === 'update' ? { ready_at: timestamp }
          : call.filters.some(([kind]) => kind === 'neq') ? [] : item.key === 'photosPost' && !config.photoSetReady ? null : photoSet
        else assert.fail(`Unexpected isolated table ${table}`)
        return { data: single ? data : Array.isArray(data) ? data : data ? [data] : [], error: null }
      }
      const query = {
        select(fields) { call.fields = fields; return query },
        eq(key, value) { call.filters.push(['eq', key, value]); return query },
        in(key, value) { call.filters.push(['in', key, value]); return query },
        neq(key, value) { call.filters.push(['neq', key, value]); return query },
        lt(key, value) { call.filters.push(['lt', key, value]); return query },
        order() { return query },
        insert(value) { call.operation = 'insert'; calls.mutations.push({ table, operation: 'insert', value: plain(value) }); return query },
        update(value) { call.operation = 'update'; calls.mutations.push({ table, operation: 'update', value: plain(value) }); return query },
        delete() { call.operation = 'delete'; calls.mutations.push({ table, operation: 'delete' }); return query },
        maybeSingle: async () => result(true),
        then: (resolve, reject) => Promise.resolve().then(() => result()).then(resolve, reject),
      }
      return query
    },
    storage: { from(bucket) {
      assert.equal(bucket, shared.SHARED_PHOTO_BUCKET)
      const record = (operation, args) => calls.storage.push({ bucket, operation, args: plain(args) })
      return {
        async createSignedUploadUrl(path, options) {
          record('upload', { path, options })
          return config.storageError ? { data: null, error: providerError } : { data: { token: uploadToken }, error: null }
        },
        async list(prefix, options) {
          record('list', { prefix, options })
          return config.storageError ? { data: null, error: providerError }
            : { data: item.key === 'photosPost' ? [] : Array.from({ length: 4 }, (_, index) => ({ name: `${index + 1}.jpg` })), error: null }
        },
        async download(path) {
          record('download', { path })
          return config.storageError ? { data: null, error: providerError } : { data: new Blob([validJpegHeader]), error: null }
        },
        async remove(paths) { record('remove', { paths }); return { error: null } },
      }
    } },
    channel(name) { return { async send(message) {
      calls.broadcasts.push({ name, message: plain(message) })
      if (config.broadcastError) throw new Error(privateProviderText)
    } } },
    async removeChannel() {},
  }
  const admission = loadSource('src/lib/room-admission.ts', { mocks: {
    'server-only': {}, '@/lib/capability': trackedCapabilities, '@/lib/room-code': { ...codes, generateRoomCode: () => roomCode }, '@/lib/webrtc-signaling': signaling,
  } })
  const common = {
    'server-only': {}, 'next/server': { NextResponse: Response },
    'next/headers': { cookies: async () => {
      calls.cookies += 1
      return { get: (name) => { assert.equal(name, 'session_capability'); return currentCookie ? { value: currentCookie } : undefined },
        set: (name, value, options) => { calls.writes.push({ name, value, options: plain(options) }); currentCookie = value } }
    } },
    '@/lib/capability': trackedCapabilities, '@/lib/room-code': codes, '@/lib/room-admission': admission,
    '@/lib/room-request-security': requestSecurity, '@/lib/shared-photos': shared, '@/lib/photo-strip-finalization': finalization,
    '@/lib/capture-session': capture, '@/lib/webrtc-signaling': signaling, '@/lib/jpeg': jpeg, '@/lib/capture-gallery': gallery,
    '@/lib/supabase/admin': { createAdminClient: () => { calls.dbClients += 1; return db } },
    '@/lib/room-validation': { authorizeRoomCapability: async (code, value) => {
      calls.auth.push([code, value]); return config.authorized === false || !codes.isValidRoomCodeFormat(code) || !capabilities.isValidCapabilityFormat(value) ? null : access
    } },
    '@/lib/webrtc-server': { getActiveWebRtcMember: async (...args) => { calls.member.push(plain(args)); return config.leaseLost ? null : member } },
    '@/lib/capture-session-server': {
      loadSynchronizedCaptureState: async (options) => { calls.captureLoads.push(plain(options)); return state },
      broadcastCaptureState: async (...args) => { calls.captureBroadcasts.push(plain(args)); if (config.broadcastError) throw new Error(privateProviderText) },
    },
    '@/lib/capture-gallery-server': { createCaptureGalleryPreviews: async (options) => {
      calls.previews.push(plain(options))
      if (config.throwProvider || config.storageError) throw new Error(privateProviderText)
      return { sessionId, serverTimeMs: fixedTime, previews: options.photoRefs.map((ref) => ({ ref, status: 'ready', url: previewUrl, expiresAt, mimeType: 'image/jpeg' })) }
    } },
  }
  common['@/lib/capture-gallery-api'] = loadSource('src/lib/capture-gallery-api.ts', { mocks: common })
  class FixedDate extends Date { constructor(...args) { super(...(args.length ? args : [fixedTime])) } static now() { return fixedTime } }
  const route = loadSource(item.path, { mocks: common, env: { NODE_ENV: config.nodeEnv ?? 'production' }, globals: { console: logger, Date: FixedDate } })
  return { calls, get cookie() { return currentCookie }, handle: (request, routeContext = context) => route[item.method](request, routeContext) }
}
function noDatabaseOrCredentials(calls) {
  for (const name of ['rpc', 'queries', 'mutations', 'storage', 'generated', 'writes', 'broadcasts', 'captureBroadcasts', 'previews']) assert.equal(calls[name].length, 0, name)
}
function rejectedBeforeAuthorization(test) {
  noDatabaseOrCredentials(test.calls)
  assert.equal(test.calls.cookies, 0); assert.equal(test.calls.dbClients, 0); assert.equal(test.calls.auth.length, 0)
  assert.equal(test.calls.member.length, 0); assert.equal(test.cookie, capability)
}
async function noPrivateFailureDisclosure(response, calls) {
  privateResponse(response)
  const text = await response.clone().text() + JSON.stringify(calls.logs)
  for (const value of ['private provider details', capability, capabilities.hashCapability(capability), roomId, participantId,
    sessionRowId, attemptRowId, imageRowId, storagePath, uploadToken, previewUrl, '192.0.2.123', 'private-user-agent',
    ...calls.generated, ...calls.generated.map(capabilities.hashCapability)]) assert.equal(text.includes(value), false, `Private failure disclosed ${value.slice(0, 12)}`)
  for (const [, label, fields] of calls.logs) {
    assert.equal(label, '[Room Security]')
    assert.deepEqual(Object.keys(fields).sort(), ['category', 'endpoint'])
    assert.equal(typeof fields.category, 'string'); assert.equal(typeof fields.endpoint, 'string')
  }
}
let passed = 0
async function check(name, run) { await run(); passed += 1; console.log(`PASS ${name}`) }

await check('Request budgets and private response headers retain exact approved values', () => {
  assert.deepEqual(plain(security.ROOM_REQUEST_BYTE_LIMITS), { join: 2048, readiness: 2048, classicPhotos: 4096,
    finalize: 16384, captureImage: 16384, signaling: 112640, galleryPreviews: 16384, composition: 16384 })
  privateResponse(security.roomJsonNoStore({ ok: true }))
  const response = security.roomJsonNoStore({ error: 'backpressure' }, { status: 429, headers: { 'Retry-After': '2' } })
  privateResponse(response); assert.equal(response.headers.get('retry-after'), '2')
})

await check('Origin is checked before media type, byte length, JSON, or reading the stream', async () => {
  for (const value of [null, '', 'null', 'https://foreign.example', `${origin}/`, `${origin}:443`, `${origin}, https://foreign.example`]) {
    let reads = 0
    const body = new ReadableStream({ pull() { reads += 1; assert.fail('Rejected origin must not read the body') } }, { highWaterMark: 0 })
    await assert.rejects(security.readRoomMutationJson(helperRequest(body, { origin: value, contentType: 'text/plain', headers: { 'Content-Length': '999999' } }), 2048), { code: 'origin_not_allowed', status: 403 })
    assert.equal(reads, 0)
  }
})

await check('JSON media types are explicit and object-only parsing fails closed', async () => {
  for (const contentType of [null, '', 'text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data', 'application/problem+json']) {
    await assert.rejects(security.readRoomMutationJson(helperRequest('{}', { contentType }), 2048), { code: 'json_required', status: 415 })
  }
  for (const contentType of ['application/json', 'Application/JSON', 'application/json; charset=utf-8']) {
    assert.deepEqual(plain(await security.readRoomMutationJson(helperRequest('{}', { contentType }), 2048)), {})
  }
  for (const body of ['', 'null', '[]', '[{}]', 'true', '1', '"text"', '{', '{} {}', '{"a":1,}']) {
    await assert.rejects(security.readRoomMutationJson(helperRequest(body), 2048), { code: 'invalid_request', status: 400 })
  }
})

await check('Top-level allowlists reject all enumerable unknown fields and non-object values', async () => {
  for (const value of [null, [], 'text', 1, false]) assert.equal(security.hasOnlyRoomRequestFields(value, []), false)
  assert.equal(security.hasOnlyRoomRequestFields({}, []), true)
  for (const field of ['capability', 'capabilityHash', 'participantId', 'roomId', 'host', 'storagePath', 'url', '__proto__', 'constructor']) {
    const body = `{"roomCode":"MOON-47",${JSON.stringify(field)}:"private"}`
    await assert.rejects(security.readRoomMutationJson(helperRequest(body), 2048, ['roomCode']), { status: 400, code: 'invalid_request' })
  }
})

await check('Streamed bytes enforce exact bounds despite missing, misleading, or invalid Content-Length', async () => {
  const text = '{"value":"é🌸"}'
  const bytes = encoder.encode(text)
  assert.ok(bytes.length > text.length)
  for (const length of [undefined, '0', '1', String(bytes.length), 'garbage', '-1', '1.5', '1, 2']) {
    const headers = length === undefined ? {} : { 'Content-Length': length }
    const chunks = [...bytes].map((value) => new Uint8Array([value]))
    assert.deepEqual(plain(await security.readRoomMutationJson(helperRequest(streamChunks(chunks), { headers }), bytes.length, ['value'])), { value: 'é🌸' })
    let cancelled = 0
    await assert.rejects(security.readRoomMutationJson(helperRequest(streamChunks(chunks, () => { cancelled += 1 }), { headers }), bytes.length - 1), { status: 413, code: 'payload_too_large' })
    assert.equal(cancelled, 1)
  }
})

await check('Oversized declared or streamed bodies cancel without reading past the limit or retaining tiny chunks', async () => {
  let pulls = 0; let cancelled = 0
  const early = new ReadableStream({ pull() { pulls += 1 }, cancel() { cancelled += 1 } }, { highWaterMark: 0 })
  await assert.rejects(security.readRoomMutationJson(helperRequest(early, { headers: { 'Content-Length': '9'.repeat(100) } }), 64), { status: 413 })
  assert.equal(pulls, 0); assert.equal(cancelled, 1)
  const streamed = new ReadableStream({ pull(controller) { pulls += 1; controller.enqueue(new Uint8Array([32])) }, cancel() { cancelled += 1 } }, { highWaterMark: 0 })
  await assert.rejects(security.readRoomMutationJson(helperRequest(streamed), 64), { status: 413 })
  assert.equal(pulls, 65); assert.equal(cancelled, 2)
  let allocations = 0
  class TrackedBytes extends Uint8Array { constructor(...args) { super(...args); if (args.length === 1 && typeof args[0] === 'number') allocations += 1 } }
  const boundedSecurity = securityModule('production', console, { Uint8Array: TrackedBytes })
  const bytes = encoder.encode(`{${' '.repeat(2000)}}`)
  assert.deepEqual(plain(await boundedSecurity.readRoomMutationJson(helperRequest(streamChunks([...bytes].map((value) => new Uint8Array([value])))), 2048)), {})
  assert.equal(allocations, 1)
})

await check('Fatal UTF-8 decoding rejects malformed and truncated sequences rather than replacement text', async () => {
  for (const invalid of [[0xc3], [0xc3, 0x28], [0xc0, 0xaf], [0xed, 0xa0, 0x80], [0xf4, 0x90, 0x80, 0x80]]) {
    const bytes = new Uint8Array([...encoder.encode('{"value":"'), ...invalid, ...encoder.encode('"}')])
    await assert.rejects(security.readRoomMutationJson(helperRequest(streamChunks([bytes])), 2048), { code: 'invalid_request', status: 400 })
  }
})

await check('Aborted, locked, and failing body streams become bounded safe request errors', async () => {
  const alreadyAborted = new AbortController(); alreadyAborted.abort()
  let cancelled = 0
  await assert.rejects(security.readRoomMutationJson(helperRequest(streamChunks([], () => { cancelled += 1 }), { signal: alreadyAborted.signal }), 2048), { status: 400 })
  assert.equal(cancelled, 1)
  const duringRead = new AbortController()
  const blocked = new ReadableStream({ pull() { duringRead.abort() }, cancel() { cancelled += 1 } }, { highWaterMark: 0 })
  await assert.rejects(boundedCompletion(security.readRoomMutationJson(helperRequest(blocked, { signal: duringRead.signal }), 2048)), { code: 'invalid_request', status: 400 })
  assert.equal(cancelled, 2)
  const failing = new ReadableStream({ pull(controller) { controller.error(new Error(privateProviderText)) } }, { highWaterMark: 0 })
  await assert.rejects(security.readRoomMutationJson(helperRequest(failing), 2048), { code: 'invalid_request', status: 400 })
  const request = helperRequest(streamChunks([])); const reader = request.body.getReader()
  try { await assert.rejects(security.readRoomMutationJson(request, 2048), { code: 'invalid_request', status: 400 }) } finally { reader.releaseLock() }
})

await check('Rejecting, synchronous-throwing, or hanging cancellation never masks or delays a rejection', async () => {
  const unhandled = []
  const onUnhandled = (error) => unhandled.push(error)
  process.on('unhandledRejection', onUnhandled)
  try {
    for (const cancel of [() => Promise.reject(new Error(privateProviderText)), () => { throw new Error(privateProviderText) }, () => new Promise(() => {})]) {
      for (const declared of [false, true]) {
        const body = streamChunks([new Uint8Array(65)], cancel)
        await assert.rejects(boundedCompletion(security.readRoomMutationJson(helperRequest(body, { headers: declared ? { 'Content-Length': '65' } : {} }), 64)), { code: 'payload_too_large', status: 413 })
      }
    }
    await new Promise((resolve) => setImmediate(resolve))
    assert.deepEqual(unhandled, [])
  } finally { process.off('unhandledRejection', onUnhandled) }
})

await check('Bodyless mutations allow empty bodies without requiring JSON but reject even one byte', async () => {
  for (const body of [undefined, '', streamChunks([new Uint8Array(0)])]) {
    await security.requireEmptyRoomMutation(helperRequest(body, { contentType: 'text/plain' }))
  }
  for (const body of [' ', '{}', 'null', '[]', 'é']) {
    await assert.rejects(security.requireEmptyRoomMutation(helperRequest(body)), { status: 400, code: 'body_not_allowed' })
  }
  await assert.rejects(security.requireEmptyRoomMutation(helperRequest(undefined, { headers: { 'Content-Length': '1' } })), { status: 400, code: 'body_not_allowed' })
  await assert.rejects(security.requireEmptyRoomMutation(helperRequest(undefined, { origin: null })), { status: 403, code: 'origin_not_allowed' })
})

for (const item of definitions) {
  await check(`${item.key} ${item.method}: explicit Origin, strict body contract, streamed limit, private errors, and no credential changes`, async () => {
    for (const value of [null, '', 'null', 'https://foreign.example', `${origin}/`, `${origin}, https://foreign.example`]) {
      const test = harness(item)
      const response = await test.handle(requestFor(item, { origin: value, headers: { Host: 'foreign.example', 'X-Forwarded-Host': origin.slice(8), 'X-Forwarded-Proto': 'https' } }))
      assert.equal(response.status, 403, `${item.key}: ${value}`)
      await noPrivateFailureDisclosure(response, test.calls); rejectedBeforeAuthorization(test)
    }
    const mismatch = harness(item)
    const mismatchResponse = await mismatch.handle(requestFor(item, { url: `https://localhost:3000${item.url}`, headers: { Host: origin.slice(8), 'X-Forwarded-Host': origin.slice(8), 'X-Forwarded-Proto': 'https' } }))
    assert.equal(mismatchResponse.status, 403); privateResponse(mismatchResponse); rejectedBeforeAuthorization(mismatch)
    if (item.body === undefined) {
      for (const body of [' ', '{}', 'null', '[]', 'é']) {
        const test = harness(item); const response = await test.handle(requestFor(item, { body }))
        assert.equal(response.status, 400); privateResponse(response); rejectedBeforeAuthorization(test)
      }
    } else {
      for (const contentType of [null, '', 'text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data']) {
        const test = harness(item); const response = await test.handle(requestFor(item, { contentType }))
        assert.equal(response.status, item.key === 'signaling' ? 400 : 415); privateResponse(response); rejectedBeforeAuthorization(test)
      }
      for (const body of ['', '{', 'null', '[]', 'true', '1', '"text"', '{} {}', JSON.stringify({ ...item.body, participantId }), JSON.stringify({ ...item.body, storagePath })]) {
        const test = harness(item); const response = await test.handle(requestFor(item, { body }))
        assert.equal(response.status, 400); privateResponse(response); rejectedBeforeAuthorization(test)
      }
      for (const length of [undefined, '1', String(item.budget + 1)]) {
        let cancelled = 0
        const test = harness(item)
        const response = await test.handle(requestFor(item, { body: streamChunks([new Uint8Array(item.budget), new Uint8Array(1)], () => { cancelled += 1 }),
          headers: length === undefined ? {} : { 'Content-Length': length } }))
        assert.equal(response.status, 413); assert.equal(cancelled, 1); privateResponse(response); rejectedBeforeAuthorization(test)
      }
      const bytes = encoder.encode(JSON.stringify(item.body))
      const atLimit = new Uint8Array(item.budget); atLimit.fill(32); atLimit.set(bytes)
      const allowed = harness(item)
      const response = await allowed.handle(requestFor(item, { body: streamChunks([atLimit]), headers: { 'Content-Length': '1' }, contentType: 'application/json; charset=utf-8' }))
      assert.equal(response.status, item.status); privateResponse(response)
    }
  })
}

await check('All 12 legitimate mutation payloads keep their response, RPC, identity, and upload contracts', async () => {
  assert.equal(definitions.length, 12)
  for (const item of definitions) {
    const test = harness(item); const response = await test.handle(requestFor(item))
    assert.equal(response.status, item.status, item.key); privateResponse(response)
    const body = await response.json()
    if (item.rpc) {
      const operation = test.calls.rpc.find((call) => call.name === item.rpc)
      assert.ok(operation, item.key)
      assert.equal(operation.args.p_room_code, roomCode)
      assert.equal(operation.args.p_capability_hash, capabilities.hashCapability(item.key === 'create' || item.key === 'join' ? test.cookie : capability))
      assert.equal(JSON.stringify(test.calls.rpc).includes(capability), false)
    }
    if (item.key === 'create') assert.deepEqual(body, { roomCode })
    if (item.key === 'join') assert.deepEqual(body, { success: true, roomCode })
    if (item.key === 'end') assert.deepEqual(body, { state: 'ended', endedAt: timestamp })
    if (item.key === 'finalize') {
      assert.deepEqual(body, { finalization: { photoSetId: publicationId, finalizedAt: timestamp, renderConfig } })
      assert.deepEqual(test.calls.rpc[0].args.p_render_config, renderConfig)
    }
    if (item.key === 'photosPost') {
      assert.equal(body.status, 'upload'); assert.equal(body.uploads.length, 4)
      assert.deepEqual(body.uploads.map((upload) => upload.path), plain(shared.getSharedPhotoPaths(publicationId)))
      assert.deepEqual(body.uploads.map((upload) => upload.index), [0, 1, 2, 3])
      assert.equal(test.calls.mutations[0].value.participant_id, participantId)
      assert.equal(test.calls.mutations[0].value.room_id, roomId)
    }
    if (item.key === 'photosPatch') {
      assert.deepEqual(body, { status: 'ready', photoSetId: publicationId })
      assert.equal(test.calls.mutations[0].value.status, 'ready')
      assert.deepEqual(test.calls.broadcasts[0].message.payload, { photoSetId: publicationId })
    }
    if (item.key === 'capturePost') assert.equal(capture.parseAuthoritativeCaptureSession({ opaqueId: body.session.sessionId, phase: body.session.phase,
      revision: body.session.revision, createdAt: body.session.createdAt, updatedAt: body.session.updatedAt }, body.session.participantPosition,
    body.session.moments.map((moment) => ({ capture_index: moment.captureIndex }))) !== null, true)
    if (item.key === 'capturePatch') assert.equal(capture.isSynchronizedCaptureState(body.capture), true)
    if (item.key === 'imagePost') assert.deepEqual(body, { status: 'upload', upload: { path: storagePath, token: uploadToken } })
    if (item.key === 'imagePatch') {
      assert.equal(body.status, 'verified'); assert.ok(response.headers.get('server-timing').includes('image-verify'))
      const args = test.calls.rpc[0].args
      assert.deepEqual([args.p_width_px, args.p_height_px, args.p_file_size_bytes], [640, 480, validJpegHeader.length])
      assert.equal(args.p_captured_at, timestamp)
      assert.deepEqual(args.p_capture_metadata, { scheduledDeltaMs: -1.23, monotonicLatenessMs: 1.23, clockOffsetMs: 2.35, clockRoundTripMs: 32,
        captureDurationMs: 4, jpegEncodingMs: 5, recovery: true, verifiedFromStoredBytes: true })
    }
    if (item.key === 'signaling') assert.deepEqual(body, { messageId, revision: 7, expiresAt, deduplicated: false })
    if (item.key === 'previews') {
      assert.equal(gallery.isCaptureGalleryPreviewResponse(body), true)
      assert.equal(test.calls.previews[0].access.participantId, participantId)
      assert.equal(test.calls.previews[0].expectedSessionId, sessionId)
    }
    if (item.key !== 'create' && item.key !== 'join') { assert.equal(test.calls.writes.length, 0); assert.equal(test.cookie, capability) }
    for (const upload of test.calls.storage.filter((call) => call.operation === 'upload')) assert.deepEqual(upload.args.options, { upsert: false })
    const logged = JSON.stringify(test.calls.logs)
    for (const value of [capability, capabilities.hashCapability(capability), roomId, participantId, storagePath, uploadToken, '192.0.2.123']) assert.equal(logged.includes(value), false)
  }
})

await check('Each bodyless handler preserves the create client JSON header and no-body end/capture clients', async () => {
  for (const item of definitions.filter((item) => item.body === undefined)) {
    for (const headers of [{}, { 'Content-Type': 'application/json' }, { 'Content-Type': 'text/plain', 'Content-Length': '0' }]) {
      const test = harness(item); const response = await test.handle(requestFor(item, { headers }))
      assert.equal(response.status, item.status); privateResponse(response)
    }
  }
})

await check('All covered handlers preserve only the documented development Quick Tunnel origin exception', async () => {
  const host = 'random-quick-tunnel.trycloudflare.com'
  for (const item of definitions) {
    const test = harness(item, { nodeEnv: 'development' })
    const response = await test.handle(requestFor(item, { url: `https://localhost:3000${item.url}`, origin: `https://${host}`,
      headers: { Host: host, 'X-Forwarded-Host': host, 'X-Forwarded-Proto': 'https' } }))
    assert.equal(response.status, item.status, item.key); privateResponse(response)
    const blocked = harness(item, { nodeEnv: 'production' })
    const rejection = await blocked.handle(requestFor(item, { url: `https://localhost:3000${item.url}`, origin: `https://${host}`,
      headers: { Host: host, 'X-Forwarded-Host': host, 'X-Forwarded-Proto': 'https' } }))
    assert.equal(rejection.status, 403, item.key); privateResponse(rejection); rejectedBeforeAuthorization(blocked)
  }
})

async function invalidBodies(key, bodies) {
  const item = definition(key)
  for (const body of bodies) {
    const test = harness(item); const response = await test.handle(requestFor(item, { body: JSON.stringify(body) }))
    assert.equal(response.status, 400, `${key}: ${JSON.stringify(body)}`)
    privateResponse(response); noDatabaseOrCredentials(test.calls); assert.equal(test.cookie, capability)
  }
}

await check('Join and classic publication require bounded codes, valid IDs, and exactly four JPEG metadata entries', async () => {
  await invalidBodies('join', [{}, { roomCode: 1 }, { roomCode: 'MOON-09' }, { roomCode: 'A'.repeat(129) }])
  const base = definition('photosPost').body
  await invalidBodies('photosPost', [{}, { ...base, publicationId: 'invalid' }, { ...base, files: [] }, { ...base, files: base.files.slice(0, 3) },
    { ...base, files: [...base.files, base.files[0]] }, ...[null, [], {}, { size: 0, mimeType: 'image/jpeg' }, { size: 1.5, mimeType: 'image/jpeg' },
      { size: shared.MAX_SHARED_PHOTO_BYTES + 1, mimeType: 'image/jpeg' }, { size: '100', mimeType: 'image/jpeg' }, { size: 100, mimeType: 'image/png' },
      { size: 100, mimeType: 'image/jpeg', storagePath }].map((file) => ({ ...base, files: [file, ...base.files.slice(1)] }))])
  await invalidBodies('photosPatch', [{}, { publicationId: 'invalid' }])
})

await check('Finalization rejects unknown nested config/sticker fields and invalid supported values/cardinality', async () => {
  const base = definition('finalize').body
  await invalidBodies('finalize', [{}, { ...base, photoSetId: 'invalid' }, ...[null, [], {}, { ...renderConfig, url: previewUrl },
    { ...renderConfig, backgroundColor: 'url(private)' }, { ...renderConfig, stripStyle: 'custom' }, { ...renderConfig, photoFilter: 'custom' },
    { ...renderConfig, caption: 'a'.repeat(81) }, { ...renderConfig, stickers: Array(9).fill(renderConfig.stickers[0]) },
    { ...renderConfig, stickers: [renderConfig.stickers[0], renderConfig.stickers[0]] },
    { ...renderConfig, stickers: [{ ...renderConfig.stickers[0], slot: 8 }] },
    { ...renderConfig, stickers: [{ ...renderConfig.stickers[0], emoji: '🚨' }] },
    { ...renderConfig, stickers: [{ ...renderConfig.stickers[0], participantId }] }].map((renderConfig) => ({ ...base, renderConfig }))])
})

await check('Readiness accepts ready/not_ready/restart only with the existing UUID/generation semantics', async () => {
  const item = definition('capturePatch')
  await invalidBodies(item.key, [{}, { ...item.body, action: 'capture' }, { ...item.body, clientId: 'invalid' },
    ...[0, -1, 1.5, '1', 2_147_483_648].map((generation) => ({ ...item.body, generation }))])
  for (const action of ['ready', 'not_ready', 'restart']) {
    const test = harness(item); const response = await test.handle(requestFor(item, { body: JSON.stringify({ ...item.body, action }) }))
    assert.equal(response.status, 200); privateResponse(response)
    assert.equal(test.calls.rpc[0].name, action === 'restart' ? 'restart_synchronized_capture_attempt' : 'set_synchronized_capture_readiness')
    if (action !== 'restart') assert.equal(test.calls.rpc[0].args.p_is_ready, action === 'ready')
  }
})

await check('Image metadata rejects actor/path/timing extensions while retaining optional bounded telemetry normalization', async () => {
  const post = definition('imagePost').body
  const patch = definition('imagePatch').body
  await invalidBodies('imagePost', [{}, { ...post, attemptId: 'invalid' }, { ...post, clientId: 'invalid' }, { ...post, generation: 0 },
    { ...post, size: 0 }, { ...post, size: 1.5 }, { ...post, size: shared.MAX_SHARED_PHOTO_BYTES + 1 }, { ...post, mimeType: 'image/png' }])
  await invalidBodies('imagePatch', [{}, { ...patch, capturedAt: 'invalid' }, { ...patch, timing: null }, { ...patch, timing: [] },
    { ...patch, timing: 'private' }, { ...patch, timing: { participantId } }, { ...patch, timing: { ...patch.timing, storagePath } }])
  for (const timing of [undefined, {}, { scheduledDeltaMs: 'private', clockOffsetMs: 86_400_001, clockRoundTripMs: 60_001, recovery: false, uploadCompletedAt: 'invalid' }]) {
    const test = harness(definition('imagePatch'))
    const response = await test.handle(requestFor(definition('imagePatch'), { body: JSON.stringify({ ...patch, timing }) }))
    assert.equal(response.status, 200); privateResponse(response)
    const metadata = test.calls.rpc[0].args.p_capture_metadata
    assert.equal(metadata.scheduledDeltaMs, null); assert.equal(metadata.clockOffsetMs, null); assert.equal(metadata.clockRoundTripMs, null)
    assert.equal(metadata.recovery, false); assert.equal(metadata.verifiedFromStoredBytes, true)
    assert.equal(JSON.stringify(test.calls.logs).includes('private'), false)
  }
})

await check('Gallery previews reject unknown/foreign-shaped refs, duplicates, and batch bounds before signing', async () => {
  const base = definition('previews').body
  await invalidBodies('previews', [{}, { ...base, sessionId: 'invalid' }, { ...base, photoRefs: [] },
    { ...base, photoRefs: Array(13).fill(base.photoRefs[0]) }, { ...base, photoRefs: [base.photoRefs[0], base.photoRefs[0]] },
    ...[null, [], {}, { attemptId: 'invalid', position: 'A' }, { attemptId, position: 'C' }, { attemptId, position: 'A', imageId: imageRowId },
      { attemptId, position: 'A', storagePath }].map((ref) => ({ ...base, photoRefs: [ref] }))])
})

await check('All signaling actions preserve lease/RPC/204 behavior and reject action-specific field overrides', async () => {
  const item = definition('signaling')
  const bodies = [
    { action: 'claim', clientId }, { action: 'claim', clientId, force: true },
    { action: 'heartbeat', clientId, generation: 1 }, { action: 'release', clientId, generation: 1 },
    { action: 'ack', clientId, generation: 1, messageIds: [messageId, messageId] }, signalBody,
  ]
  const expected = ['claim_webrtc_client', 'claim_webrtc_client', 'renew_webrtc_client', 'release_webrtc_client', 'acknowledge_webrtc_signals', 'enqueue_webrtc_signal']
  for (const [index, body] of bodies.entries()) {
    const test = harness(item); const response = await test.handle(requestFor(item, { body: JSON.stringify(body) }))
    assert.equal(response.status, body.action === 'release' ? 204 : body.action === 'signal' ? 201 : 200); privateResponse(response)
    assert.equal(test.calls.rpc[0].name, expected[index])
    if (body.action === 'release') assert.equal(await response.text(), '')
    if (body.action === 'ack') assert.deepEqual(test.calls.rpc[0].args.p_message_ids, [messageId])
    await invalidBodies(item.key, [{ ...body, participantId }, { ...body, storagePath }])
  }
  await invalidBodies(item.key, [{ action: 'claim', clientId, force: 'true' }, { action: 'claim', clientId, generation: 1 },
    { action: 'heartbeat', clientId, generation: 1, force: true }, { action: 'release', clientId, generation: 0 },
    { action: 'ack', clientId, generation: 1, messageIds: [] }, { action: 'ack', clientId, generation: 1, messageIds: Array(101).fill(messageId) },
    { action: 'ack', clientId, generation: 1, messageIds: ['invalid'] }, { ...signalBody, sequence: 0 }, { ...signalBody, negotiationId: 'invalid' }])
})

await check('Signaling SDP, answer, ICE candidates/null marker, and restart retain exact nested contracts', async () => {
  const item = definition('signaling')
  for (const [type, payload] of [['offer', { sdp: 'v=0\r\n' }], ['answer', { sdp: 'v=0\r\n' }],
    ['ice', { candidates: [candidate, { ...candidate, usernameFragment: 'fragment' }, null] }], ['restart', {}]]) {
    const test = harness(item); const response = await test.handle(requestFor(item, { body: JSON.stringify({ ...signalBody, type, payload }) }))
    assert.equal(response.status, 201); privateResponse(response); assert.deepEqual(test.calls.rpc[0].args.p_payload, payload)
  }
  await invalidBodies(item.key, [
    { ...signalBody, payload: { sdp: 'v=0\r\n', participantId } }, { ...signalBody, payload: { sdp: 'invalid' } },
    { ...signalBody, payload: { sdp: `v=0${'a'.repeat(65_536)}` } }, { ...signalBody, type: 'restart', payload: { reason: 'private' } },
    { ...signalBody, type: 'ice', payload: { candidates: [] } }, { ...signalBody, type: 'ice', payload: { candidates: Array(65).fill(null) } },
    { ...signalBody, type: 'ice', payload: { candidates: [candidate], actor: 'B' } },
    ...[{ ...candidate, participantId }, { ...candidate, candidate: '' }, { ...candidate, candidate: 'a'.repeat(4097) },
      { ...candidate, sdpMid: 'a'.repeat(257) }, { ...candidate, sdpMLineIndex: -1 }, { ...candidate, usernameFragment: 'a'.repeat(257) }, []]
      .map((value) => ({ ...signalBody, type: 'ice', payload: { candidates: [value] } })),
  ])
})

await check('Existing signaling 429 and Retry-After: 2 are preserved without cookie replacement or disclosures', async () => {
  for (const message of ['webrtc_signal_rate_limited', 'webrtc_signal_inbox_full']) {
    const test = harness(definition('signaling'), { rpcError: { ...providerError, message: `${message}: ${privateProviderText}` } })
    const response = await test.handle(requestFor(definition('signaling')))
    assert.equal(response.status, 429); assert.equal(response.headers.get('retry-after'), '2')
    assert.equal(test.calls.writes.length, 0); assert.equal(test.cookie, capability); assert.equal(test.calls.broadcasts.length, 0)
    await noPrivateFailureDisclosure(response, test.calls)
  }
})

await check('Protected mutations remain cookie-authorized and failed admission never replaces credentials', async () => {
  for (const item of definitions.filter((item) => !['create', 'join'].includes(item.key))) {
    for (const cookie of [null, 'invalid']) {
      const test = harness(item, { cookie }); const response = await test.handle(requestFor(item))
      assert.equal(response.status, 401, item.key); privateResponse(response); noDatabaseOrCredentials(test.calls); assert.equal(test.cookie, cookie)
    }
  }
  const test = harness(definition('join'), { rpc: (name) => name === 'get_synchronized_capture_server_time'
    ? { data: null, error: denied } : { data: null, error: { code: 'P0001', message: 'room_not_joinable' } } })
  const response = await test.handle(requestFor(definition('join')))
  assert.equal(response.status, 404); assert.equal(test.cookie, capability); assert.equal(test.calls.writes.length, 0)
  await noPrivateFailureDisclosure(response, test.calls)
})

await check('Request read failures/aborts stay private and side-effect-free across all 12 handlers', async () => {
  for (const item of definitions) {
    const test = harness(item)
    const body = new ReadableStream({ pull(controller) { controller.error(new Error(privateProviderText)) } }, { highWaterMark: 0 })
    const response = await test.handle(requestFor(item, { body }))
    assert.equal(response.status, 400, item.key); rejectedBeforeAuthorization(test); await noPrivateFailureDisclosure(response, test.calls)
    const aborted = new AbortController(); aborted.abort()
    const cancelled = harness(item)
    const abortedResponse = await cancelled.handle(requestFor(item, { signal: aborted.signal }))
    assert.equal(abortedResponse.status, 400, item.key); rejectedBeforeAuthorization(cancelled); await noPrivateFailureDisclosure(abortedResponse, cancelled.calls)
  }
})

await check('Returned provider failures use private generic responses and only static structured diagnostics', async () => {
  for (const item of definitions) {
    const config = item.key === 'photosPost' ? { queryError: 'room_photo_sets' }
      : item.key === 'photosPatch' ? { queryError: 'room_photo_sets', queryOperation: 'update' }
        : ['imagePost', 'imagePatch', 'previews'].includes(item.key) ? { storageError: true } : { rpcError: providerError }
    const test = harness(item, config); const response = await test.handle(requestFor(item))
    assert.equal(response.status, item.key === 'create' ? 500 : item.key === 'imagePatch' ? 409 : 503, item.key)
    assert.equal(test.calls.writes.length, 0); assert.equal(test.cookie, capability); await noPrivateFailureDisclosure(response, test.calls)
  }
})

await check('Thrown provider failures also have private safe responses without exposing details or replacing cookies', async () => {
  for (const item of definitions) {
    const test = harness(item, { throwProvider: true }); const response = await test.handle(requestFor(item))
    assert.equal(response.status, item.key === 'create' ? 500 : 503, item.key)
    assert.equal(test.calls.writes.length, 0); assert.equal(test.cookie, capability); await noPrivateFailureDisclosure(response, test.calls)
  }
})

await check('Broadcast failures do not undo confirmed mutations and diagnostics contain no request/provider values', async () => {
  for (const key of ['join', 'end', 'finalize', 'photosPatch', 'capturePatch', 'imagePatch', 'signaling']) {
    const item = definition(key); const test = harness(item, { broadcastError: true })
    const response = await test.handle(requestFor(item))
    assert.equal(response.status, item.status); privateResponse(response)
    assert.ok(test.calls.logs.some(([, , fields]) => fields.category === 'broadcast_failure'))
    const text = JSON.stringify(test.calls.logs)
    for (const value of [capability, capabilities.hashCapability(capability), roomId, participantId, storagePath, uploadToken, previewUrl, '192.0.2.123', 'private-user-agent']) assert.equal(text.includes(value), false)
  }
})

console.log(`\n${passed} isolated room-request-security test groups passed. Live Postgres/Storage/proxy and A/B/C physical-browser acceptance are not covered; IP admission enforcement remains BLOCKED.`)
