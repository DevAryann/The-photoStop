import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import { captureGalleryMetadata } from './lib/capture-gallery-fixtures.mjs'

// Check SQL as text and exercise the real route with in-process cookie/RPC stubs.
const nodeRequire = createRequire(import.meta.url)
const sourceText = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
function compileSource(path) {
  const { outputText } = ts.transpileModule(sourceText(path), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    fileName: path,
  })
  return (mocks = {}, globals = {}) => {
    const compiledModule = { exports: {} }
    runInNewContext(outputText, {
      module: compiledModule, exports: compiledModule.exports,
      require(name) {
        if (Object.hasOwn(mocks, name)) return mocks[name]
        assert.ok(name === 'crypto' || name === 'node:crypto', `Missing isolated dependency: ${name}`)
        return nodeRequire(name)
      },
      process: { env: { NODE_ENV: 'production' } },
      URL, Response, TextDecoder, console, ...globals,
    }, { filename: path })
    return compiledModule.exports
  }
}

const capabilities = compileSource('src/lib/capability.ts')()
const roomCodes = compileSource('src/lib/room-code.ts')()
const signaling = compileSource('src/lib/webrtc-signaling.ts')()
const photoFilters = compileSource('src/lib/photo-filters.ts')()
const finalization = compileSource('src/lib/photo-strip-finalization.ts')({ '@/lib/photo-filters': photoFilters })
const roomSetup = compileSource('src/lib/room-setup.ts')()
const captureSession = compileSource('src/lib/capture-session.ts')()
const composition = compileSource('src/lib/capture-composition.ts')({
  '@/lib/capture-session': captureSession,
  '@/lib/photo-strip-finalization': finalization, '@/lib/room-setup': roomSetup, '@/lib/webrtc-signaling': signaling,
})
const gallery = compileSource('src/lib/capture-gallery.ts')({
  '@/lib/capture-session': captureSession, '@/lib/webrtc-signaling': signaling,
  '@/lib/shared-photos': compileSource('src/lib/shared-photos.ts')(),
})
const originPolicy = compileSource('src/lib/webrtc-origin.ts')()
const loadSecurity = compileSource('src/lib/room-request-security.ts')
const loadServer = compileSource('src/lib/capture-composition-server.ts')
const loadGalleryApi = compileSource('src/lib/capture-gallery-api.ts')
const loadRoute = compileSource('src/app/api/rooms/[code]/capture-session/composition/route.ts')
const loadFinalizeRoute = compileSource('src/app/api/rooms/[code]/capture-session/composition/finalize/route.ts')

const code = 'MOON-47'
const origin = 'https://photobooth.example'
const endpoint = `${origin}/api/rooms/${code}/capture-session/composition`
const context = { params: Promise.resolve({ code }) }
const capability = 'A'.repeat(43)
const sessionId = 'aabbccdd-1234-4234-8234-aabbccddeeff'
const otherSessionId = 'ddeeccbb-4321-4321-8321-ffeeddccbbaa'
const expiresAt = '2026-11-15T10:30:00.000Z'
const lockedAt = '2026-11-15T10:10:00.000Z'
const config = {
  backgroundColor: '#faf8f3', stripStyle: 'polaroid', photoFilter: 'vintage',
  stickers: [{ id: '11111111-0000-4000-8000-000000000001', emoji: '🌸', slot: 7 }],
  caption: 'Together 😊',
}
const selection = [
  { moment: 6, position: 'B', slot: 3 }, { moment: 1, position: 'A', slot: 0 },
  { moment: 1, position: 'B', slot: 1 }, { moment: 4, position: 'A', slot: 2 },
]
const v2Config = {
  ...config, schemaVersion: 2, boothId: 'vintage', sizeId: 'polaroid', frameId: 'mint', backgroundColor: '#a9e2c8',
  selectedPhotos: selection,
}
const v2SetupIds = {
  boothId: ['classic', 'christmas', 'birthday', 'vintage', 'meme', 'namsan'],
  sizeId: ['4cut', 'polaroid', '2x2', '2cut'],
  frameId: ['black', 'white', 'cream', 'pink', 'blue', 'mint', 'slate'],
}
const putBody = { config: v2Config, expectedRevision: 0 }
const metadata = captureGalleryMetadata()
const snapshot = { ...metadata, gallery: { ...metadata.gallery, sessionId, expiresAt } }

function rpcRow(overrides = {}) {
  return { status: 'ready', opaque_id: sessionId, revision: 0, config: null, locked_at: null, expires_at: expiresAt, ...overrides }
}

const rows = (...data) => ({ data, error: null })
const rpcError = (message) => ({ data: null, error: { code: 'P0001', message } })

function routes({ cookie = capability, result = rows(rpcRow()), thrown = null, authorized = true, isHost = true, galleryResult = snapshot, galleryError } = {}) {
  const calls = []
  const logs = []
  const galleryCalls = []
  const requestSecurity = loadSecurity({
    'server-only': {}, 'next/server': { NextResponse: Response }, '@/lib/webrtc-origin': originPolicy,
  }, { console: { error: (...args) => logs.push(args) } })
  const server = loadServer({
    'server-only': {},
    '@/lib/supabase/admin': { createAdminClient: () => ({
      rpc(name, args) {
        const call = { name, args: structuredClone(args), headers: {} }
        calls.push(call)
        if (thrown) throw thrown
        return {
          ...result,
          setHeader(header, value) { call.headers[header] = value; return this },
        }
      },
    }) },
  })
  const headers = { cookies: async () => ({ get(name) {
    assert.equal(name, 'session_capability')
    return cookie ? { value: cookie } : undefined
  } }) }
  const galleryApi = loadGalleryApi({
    'server-only': {}, 'next/headers': headers, 'next/server': { NextResponse: Response },
    '@/lib/capture-gallery': gallery, '@/lib/room-request-security': requestSecurity,
    '@/lib/room-validation': { authorizeRoomCapability: async (code, token) => {
      galleryCalls.push({ code, token })
      return authorized && capabilities.isValidCapabilityFormat(token) ? { expiresAt, roomState: 'active', isHost } : null
    } },
  })
  const mocks = {
    'next/headers': headers,
    '@/lib/capability': capabilities,
    '@/lib/capture-composition': composition,
    '@/lib/capture-composition-server': server,
    '@/lib/capture-gallery': gallery,
    '@/lib/capture-gallery-api': galleryApi,
    '@/lib/capture-gallery-server': { loadCaptureGallery: async (options) => {
      galleryCalls.push(options)
      if (galleryError) throw galleryError
      return { response: galleryResult }
    } },
    '@/lib/room-code': roomCodes,
    '@/lib/room-request-security': requestSecurity,
    '@/lib/webrtc-signaling': signaling,
  }
  return { ...loadRoute(mocks), ...loadFinalizeRoute(mocks), calls, logs, galleryCalls }
}

function putRequest(body = putBody, overrides = {}) {
  const headers = new Headers({ Origin: origin, 'Content-Type': 'application/json' })
  for (const [name, value] of Object.entries(overrides)) {
    if (value === null) headers.delete(name)
    else headers.set(name, value)
  }
  return new Request(endpoint, { method: 'PUT', headers, body: typeof body === 'string' ? body : JSON.stringify(body) })
}

function finalizeRequest(body = { expectedRevision: 3 }, headers = {}, query = '') {
  return new Request(`${endpoint}/finalize${query}`, {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

async function expectResponse(response, status, failureCode) {
  assert.equal(response.status, status)
  assert.equal(response.headers.get('cache-control'), 'private, no-store, max-age=0')
  assert.equal(response.headers.get('vary'), 'Cookie')
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer')
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff')
  assert.equal(response.headers.get('set-cookie'), null)
  const body = await response.json()
  assert.equal(body.code, failureCode)
  return body
}

let passed = 0
async function check(name, run) {
  await run()
  passed += 1
  console.log(`PASS ${name}`)
}

const sql = sourceText('supabase/migrations/009_capture_compositions.sql')
const loadSql = sql.slice(sql.indexOf('CREATE OR REPLACE FUNCTION load_capture_composition'), sql.indexOf('CREATE OR REPLACE FUNCTION save_capture_composition'))
const saveSql = sql.slice(sql.indexOf('CREATE OR REPLACE FUNCTION save_capture_composition'), sql.indexOf('REVOKE ALL ON FUNCTION'))

await check('One draft per session with cascading keys, RLS, and service-only RPCs', () => {
  assert.deepEqual([...sql.matchAll(/CREATE TABLE (\w+)/g)].map((match) => match[1]), ['capture_compositions'])
  assert.match(sql, /session_id uuid PRIMARY KEY REFERENCES room_capture_sessions\(id\) ON DELETE CASCADE/)
  assert.match(sql, /room_id uuid NOT NULL REFERENCES rooms\(id\) ON DELETE CASCADE/)
  assert.match(sql, /config jsonb NOT NULL,\s*revision integer NOT NULL DEFAULT 1 CHECK \(revision >= 1\)/)
  assert.match(sql, /locked_at timestamptz,\s*created_at timestamptz NOT NULL DEFAULT NOW\(\),\s*updated_at timestamptz NOT NULL DEFAULT NOW\(\)/)
  assert.match(sql, /ALTER TABLE capture_compositions ENABLE ROW LEVEL SECURITY/)
  assert.match(sql, /REVOKE ALL ON TABLE capture_compositions FROM PUBLIC, anon, authenticated/)
  assert.doesNotMatch(sql, /CREATE POLICY|\bstorage\.|GRANT[^;]+\b(?:PUBLIC|anon|authenticated)\b/i)
  for (const signature of ['load_capture_composition(text, text)', 'save_capture_composition(text, text, jsonb, integer)']) {
    assert.ok(sql.includes(`REVOKE ALL ON FUNCTION ${signature} FROM PUBLIC, anon, authenticated;`))
    assert.ok(sql.includes(`GRANT EXECUTE ON FUNCTION ${signature} TO service_role;`))
  }
  for (const rpc of [loadSql, saveSql]) assert.match(rpc, /SECURITY DEFINER\s+SET search_path = public, pg_temp/)
})

await check('Read SQL derives room and session membership, uses DB expiry, and never creates a draft', () => {
  assert.match(loadSql, /load_capture_composition\(\s*p_room_code text,\s*p_capability_hash text\s*\)/)
  assert.match(loadSql, /participant.room_id = room.id\s+AND participant.capability_hash = p_capability_hash/)
  assert.match(loadSql, /capture_session.room_id = room.id\s+AND capture_session.is_current/)
  assert.match(loadSql, /member.session_id = capture_session.id\s+AND member.room_id = room.id\s+AND member.participant_id = participant.id/)
  assert.match(loadSql, /WHERE room.code = p_room_code\s+AND room.state IN \('waiting', 'active', 'ended'\)/)
  assert.match(loadSql, /IF NOT FOUND OR v_current.expires_at <= clock_timestamp\(\)[\s\S]*?v_current.participant_id IS NULL[\s\S]*?RAISE EXCEPTION 'room_access_denied'/)
  assert.match(loadSql, /COALESCE\(composition.revision, 0\) AS revision,\s+composition.config, composition.locked_at/)
  assert.match(loadSql, /AND capture_session.phase = 'completed'/)
  assert.match(loadSql, /CASE WHEN v_current.phase = 'completed' THEN 'ready' ELSE 'not_ready' END/)
  assert.doesNotMatch(loadSql, /\b(?:INSERT|UPDATE|DELETE)\b/)
})

await check('Save SQL checks current session, room state, and expiry under the write locks', () => {
  assert.match(saveSql, /save_capture_composition\(\s*p_room_code text,\s*p_capability_hash text,\s*p_config jsonb,\s*p_expected_revision integer\s*\)/)
  assert.match(saveSql, /FROM rooms AS room\s+WHERE room.code = p_room_code\s+FOR UPDATE;/)
  assert.match(saveSql, /participant.room_id = v_room.id\s+AND participant.capability_hash = p_capability_hash/)
  assert.match(saveSql, /member.session_id = v_session.id\s+AND member.room_id = v_room.id\s+AND member.participant_id = v_participant_id/)
  assert.match(saveSql, /capture_session.room_id = v_room.id\s+AND capture_session.is_current\s+FOR UPDATE;[\s\S]*?FROM capture_compositions AS composition[\s\S]*?FOR UPDATE;\s+v_now := clock_timestamp\(\);/)
  assert.match(saveSql, /v_room.expires_at <= v_now[\s\S]*?RAISE EXCEPTION 'room_access_denied'/)
  assert.match(saveSql, /current_setting\('request.headers', true\)/)
  assert.match(saveSql, /v_now := clock_timestamp\(\);[\s\S]*?v_request_headers IS NOT NULL\s+AND v_session.opaque_id::text IS DISTINCT FROM \(v_request_headers->>'x-capture-session-id'\)[\s\S]*?RAISE EXCEPTION 'session_changed'/)
  assert.match(saveSql, /v_room.state != 'active' OR v_session.phase IS DISTINCT FROM 'completed'[\s\S]*?RAISE EXCEPTION 'composition_not_ready'/)
  assert.doesNotMatch(saveSql, /(?:UPDATE rooms\b|SET\s+expires_at\s*=)/)
})

await check('Save SQL validates the classic config, initializes once, and returns a coherent conflict snapshot', () => {
  assert.match(saveSql, /IF public.is_valid_photo_strip_render_config\(p_config\) IS NOT TRUE THEN/)
  assert.match(saveSql, /p_config - ARRAY\['backgroundColor', 'stripStyle', 'photoFilter', 'stickers', 'caption'\]/)
  assert.match(saveSql, /item.sticker - ARRAY\['id', 'emoji', 'slot'\]/)
  assert.match(saveSql, /IF v_composition.locked_at IS NOT NULL THEN\s+RAISE EXCEPTION 'composition_locked'/)
  assert.match(saveSql, /IF COALESCE\(v_composition.revision, 0\) != p_expected_revision THEN\s+RETURN QUERY SELECT 'revision_conflict'::text, v_session.opaque_id,\s+COALESCE\(v_composition.revision, 0\), v_composition.config, v_composition.locked_at,\s+v_room.expires_at;\s+RETURN;\s+END IF;/)
  assert.match(saveSql, /IF p_expected_revision = 0 THEN\s+INSERT INTO capture_compositions \(session_id, room_id, config, created_at, updated_at\)\s+VALUES \(v_session.id, v_room.id, p_config, v_now, v_now\)/)
  assert.match(saveSql, /UPDATE capture_compositions AS composition\s+SET config = p_config, revision = composition.revision \+ 1, updated_at = v_now\s+WHERE composition.session_id = v_session.id AND composition.room_id = v_room.id\s+AND composition.revision = p_expected_revision\s+AND composition.locked_at IS NULL/)
  assert.doesNotMatch(saveSql, /\bON CONFLICT\b|\b(?:SET|,)\s*locked_at\s*=/)
})

await check('Migration 010 mirrors the v2 shape and palette without changing classic finalization or save locks', () => {
  const v2Sql = sourceText('supabase/migrations/010_composition_config_v2.sql')
  const v2SaveStart = v2Sql.indexOf('CREATE OR REPLACE FUNCTION save_capture_composition')
  const validator = v2Sql.slice(0, v2SaveStart)
  assert.match(validator, /v_render_config jsonb := p_config/)
  assert.match(validator, /jsonb_typeof\(p_config->'backgroundColor'\) IS DISTINCT FROM 'string'\s+THEN\s+RETURN false;\s+END IF;\s+IF p_config \? 'schemaVersion'/)
  assert.match(validator, /IF p_config \? 'schemaVersion' THEN[\s\S]*v_render_config := jsonb_set\(p_config, '\{backgroundColor\}', '"#ffffff"'::jsonb\);\s+ELSIF p_config - v_render_fields <> '\{\}'::jsonb THEN\s+RETURN false/)
  const filterIds = validator.match(/jsonb_typeof\(p_config->'photoFilter'\) IS DISTINCT FROM 'string'\s+OR \(p_config->>'photoFilter'\) NOT IN \(([^)]+)\)\s+THEN\s+RETURN false;/)?.[1]
  assert.ok(filterIds)
  assert.deepEqual([...filterIds.matchAll(/'(\w+)'/g)].map(([, id]) => id), [...finalization.FINALIZED_PHOTO_FILTERS])
  assert.match(validator, /v_render_config := jsonb_set\(v_render_config, '\{photoFilter\}', '"original"'::jsonb\);/)
  assert.match(validator, /is_valid_photo_strip_render_config\(v_render_config\) IS NOT TRUE/)
  assert.match(validator, /v_render_fields text\[\] := ARRAY\['backgroundColor', 'stripStyle', 'photoFilter', 'stickers', 'caption'\]/)
  assert.match(validator, /v_v2_fields text\[\] := v_render_fields \|\| ARRAY\['schemaVersion', 'boothId', 'sizeId', 'frameId', 'selectedPhotos'\]/)
  assert.match(validator, /NOT \(p_config \?& v_v2_fields\) OR p_config - v_v2_fields <> '\{\}'::jsonb/)
  assert.match(validator, /\(p_config->'schemaVersion'\) IS DISTINCT FROM '2'::jsonb/)
  for (const [field, ids] of Object.entries(v2SetupIds)) {
    assert.ok(validator.includes(`jsonb_typeof(p_config->'${field}') IS DISTINCT FROM 'string'`))
    if (field !== 'frameId') assert.ok(validator.includes(`(p_config->>'${field}') NOT IN (${ids.map((id) => `'${id}'`).join(', ')})`))
  }
  // plpgsql needs parentheses around CASE when it is the operand of IS DISTINCT FROM.
  assert.match(validator, /backgroundColor'\) IS DISTINCT FROM \(CASE p_config->>'frameId'/)
  const sqlPalette = Object.fromEntries([...validator.matchAll(/WHEN '(\w+)' THEN '(#[0-9a-f]{6})'/g)]
    .map(([, frameId, color]) => [frameId, color]))
  assert.deepEqual(sqlPalette, structuredClone(roomSetup.ROOM_FRAME_COLORS))
  assert.match(validator, /jsonb_array_length\(v_selection\) <> 4/)
  assert.match(validator, /item.photo - ARRAY\['moment', 'position', 'slot'\]/)
  assert.match(validator, /NOT IN \('1'::jsonb, '2'::jsonb, '3'::jsonb, '4'::jsonb, '5'::jsonb, '6'::jsonb\)/)
  assert.match(validator, /NOT IN \('A', 'B'\)/)
  assert.match(validator, /NOT IN \('0'::jsonb, '1'::jsonb, '2'::jsonb, '3'::jsonb\)/)
  assert.match(validator, /COUNT\(DISTINCT \(item.photo->'moment', item.photo->'position'\)\) = 4/)
  assert.match(validator, /COUNT\(DISTINCT item.photo->'slot'\) = 4/)
  assert.match(validator, /REVOKE ALL ON FUNCTION public.is_valid_capture_composition_config\(jsonb\) FROM PUBLIC, anon, authenticated/)
  assert.doesNotMatch(v2Sql, /\b(?:GRANT|CREATE POLICY|ALTER TABLE)\b|\bstorage\.|CREATE OR REPLACE FUNCTION (?:public\.)?(?:is_valid_photo_strip_render_config|finalize_photo_strip)/)
  const start = saveSql.indexOf('  IF public.is_valid_photo_strip_render_config')
  const end = saveSql.indexOf('  IF COALESCE(v_composition.revision, 0) != p_expected_revision')
  assert.equal(v2Sql.slice(v2SaveStart).trim(), (saveSql.slice(0, start) +
    `  IF public.is_valid_capture_composition_config(p_config) IS NOT TRUE THEN\n    RAISE EXCEPTION 'invalid_render_config';\n  END IF;\n\n` +
    saveSql.slice(end)).trim())
})

await check('Composition settings accept shared presets and enforce the exact JSON shape', () => {
  const isConfig = composition.isCaptureCompositionConfig
  for (const [field, presets] of [
    ['backgroundColor', finalization.FINALIZED_BACKGROUND_COLORS],
    ['stripStyle', finalization.FINALIZED_STRIP_STYLES],
    ['photoFilter', finalization.FINALIZED_PHOTO_FILTERS],
  ]) {
    for (const preset of presets) assert.equal(isConfig({ ...config, [field]: preset }), true)
  }
  for (const emoji of finalization.FINALIZED_STICKER_EMOJIS) {
    assert.equal(isConfig({ ...config, stickers: [{ ...config.stickers[0], emoji }] }), true)
  }
  assert.equal(isConfig({ ...config, caption: '😊'.repeat(40) }), true)
  const [sticker] = config.stickers
  for (const invalid of [
    null, {}, [], { ...config, theme: 'retro' }, { ...config, layout: 'vertical' },
    { ...config, sourceRefs: [] }, { ...config, intensity: 2 }, { ...config, photoFilter: 'unknown' },
    { ...config, backgroundColor: null }, { ...config, caption: '😊'.repeat(41) },
    { ...config, caption: 'NUL\u0000' }, { ...config, caption: 'Lone \uD800' },
    { ...config, stickers: [{ ...sticker, rotation: 1 }] }, { ...config, stickers: [sticker, sticker] },
    { ...config, stickers: [{ id: sticker.id, slot: 0 }] }, { ...config, stickers: [{ ...sticker, slot: 8 }] },
  ]) assert.equal(isConfig(invalid), false)
  for (const field of Object.keys(config)) {
    const missing = { ...config }
    delete missing[field]
    assert.equal(isConfig(missing), false, `Missing required preset field: ${field}`)
  }
  assert.equal(finalization.isPhotoStripRenderConfig({ ...config, theme: 'retro' }), true)
  assert.equal(isConfig({ ...config, backgroundColor: v2Config.backgroundColor }), false)
  assert.equal(finalization.isPhotoStripRenderConfig(v2Config), false)
})

await check('Version 2 accepts each filter ID and legacy alias but never accepts CSS or non-string filters', () => {
  for (const photoFilter of finalization.FINALIZED_PHOTO_FILTERS) {
    assert.equal(composition.isCaptureCompositionConfig({ ...v2Config, photoFilter }), true)
  }
  for (const photoFilter of [null, true, ['mono'], { id: 'mono' }, '__proto__', 'none', 'grayscale(100%)', 'url(https://example.invalid)']) {
    for (const settings of [config, v2Config]) {
      assert.equal(composition.isCaptureCompositionConfig({ ...settings, photoFilter }), false)
    }
  }
})

await check('Version 2 is closed and requires allowlisted setup strings and the matching frame colour', () => {
  const isConfig = composition.isCaptureCompositionConfig
  for (const [field, ids] of Object.entries(v2SetupIds)) {
    for (const id of ids) {
      const backgroundColor = field === 'frameId' ? roomSetup.ROOM_FRAME_COLORS[id] : v2Config.backgroundColor
      assert.equal(isConfig({ ...v2Config, [field]: id, backgroundColor }), true, `${field}: ${id}`)
    }
    for (const id of [null, undefined, 1, true, [], {}, '__proto__', 'unknown', 'url(https://example.invalid)']) {
      assert.equal(isConfig({ ...v2Config, [field]: id }), false, `${field}: ${JSON.stringify(id)}`)
    }
  }
  for (const field of Object.keys(v2Config)) {
    const missing = { ...v2Config }
    delete missing[field]
    assert.equal(isConfig(missing), false, `Missing v2 field: ${field}`)
  }
  for (const field of ['backgroundId', 'filterId', 'textColor', 'previewUrl', 'css']) {
    assert.equal(isConfig({ ...v2Config, [field]: 'unexpected' }), false)
  }
  for (const backgroundColor of ['#f7a8c4', '#d4f1f0', '#A9E2C8', 'url(https://example.invalid)', null, 123, {}]) {
    assert.equal(isConfig({ ...v2Config, backgroundColor }), false)
  }
  assert.equal(isConfig({ ...v2Config, frameId: 'unknown', backgroundColor: null }), false)
})

await check('Version 2 requires four unique pairs and slots, and refuses extra data on each pick', () => {
  const isConfig = composition.isCaptureCompositionConfig
  assert.equal(isConfig(v2Config), true)
  const invalidFirst = (fields) => [{ ...selection[0], ...fields }, ...selection.slice(1)]
  for (const value of [null, {}, '1', selection.slice(1), [...selection, selection[0]], [null, ...selection.slice(1)],
    Array(4), invalidFirst({ moment: 0 }), invalidFirst({ moment: 7 }), invalidFirst({ moment: 1.5 }), invalidFirst({ moment: '6' }),
    invalidFirst({ position: 'C' }), invalidFirst({ position: 'b' }), invalidFirst({ slot: 4 }), invalidFirst({ slot: '3' }),
    invalidFirst({ slot: 1 }), invalidFirst({ moment: 1, position: 'B' }),
    invalidFirst({ attemptId: sessionId }), invalidFirst({ sessionId }), invalidFirst({ participantId: sessionId }),
    invalidFirst({ url: 'https://example.invalid/photo' }), invalidFirst({ storagePath: 'private/path.jpg' }),
    [{ moment: 6, position: 'B' }, ...selection.slice(1)],
  ]) assert.equal(isConfig({ ...v2Config, selectedPhotos: value }), false)
  for (const version of [undefined, 1, 3, '2']) assert.equal(isConfig({ ...v2Config, schemaVersion: version }), false)
  assert.equal(isConfig({ ...config, selectedPhotos: selection }), false)
  assert.equal(isConfig({ ...config, schemaVersion: 2, selectedPhotos: selection }), false)
})

await check('GET reads the current opaque session and returns revision zero without creating a row', async () => {
  const route = routes()
  const data = await expectResponse(await route.GET(new Request(endpoint), context), 200)
  assert.deepEqual(data, { status: 'ready', sessionId, revision: 0, config: null, lockedAt: null, expiresAt })
  assert.deepEqual(route.calls, [{
    name: 'load_capture_composition', args: { p_room_code: code, p_capability_hash: capabilities.hashCapability(capability) }, headers: {},
  }])
})

await check('Both verbs deny missing, malformed, or foreign capability; only the cookie hash goes to SQL', async () => {
  for (const cookie of [null, 'malformed']) {
    const route = routes({ cookie })
    const headers = { Authorization: `Bearer ${capability}` }
    await expectResponse(await route.GET(new Request(endpoint, { headers }), context), 401, 'room_access_denied')
    await expectResponse(await route.PUT(putRequest(putBody, headers), context), 401, 'room_access_denied')
    assert.deepEqual(route.calls, [])
  }
  const foreign = 'B'.repeat(43)
  const route = routes({ cookie: foreign, result: rpcError('room_access_denied'), authorized: false })
  await expectResponse(await route.GET(new Request(`${endpoint}?sessionId=${otherSessionId}`), context), 401, 'room_access_denied')
  await expectResponse(await route.PUT(putRequest(), context), 401, 'room_access_denied')
  assert.equal(route.calls.length, 1)
  assert.deepEqual(structuredClone(route.galleryCalls), [{ code, token: foreign }])
  for (const call of route.calls) assert.equal(call.args.p_capability_hash, capabilities.hashCapability(foreign))
  assert.equal(JSON.stringify(route.calls).includes(foreign), false)
})

await check('GET rejects stale sessions and gives a distinct 409 for absent or incomplete capture', async () => {
  const ready = routes()
  await expectResponse(await ready.GET(new Request(`${endpoint}?sessionId=${otherSessionId}`), context), 409, 'session_changed')
  for (const id of [null, sessionId]) {
    const route = routes({ result: rows(rpcRow({ status: 'not_ready', opaque_id: id })) })
    const query = id ? `?sessionId=${id}` : ''
    await expectResponse(await route.GET(new Request(endpoint + query), context), 409, 'composition_not_ready')
    await expectResponse(await route.GET(new Request(`${endpoint}?sessionId=${otherSessionId}`), context), 409, 'session_changed')
  }
  for (const query of ['?sessionId=invalid', `?sessionId=${sessionId}&sessionId=${sessionId}`, '?participantId=unexpected']) {
    await expectResponse(await ready.GET(new Request(endpoint + query), context), 400, 'invalid_request')
  }
})

await check('PUT enforces origin, JSON, and a 16 KiB byte limit before calling SQL', async () => {
  const route = routes()
  const invalid = [
    [putRequest(putBody, { Origin: null }), 403, 'origin_not_allowed'],
    [putRequest(putBody, { Origin: 'https://untrusted.example' }), 403, 'origin_not_allowed'],
    [putRequest(putBody, { 'Content-Type': 'text/plain' }), 415, 'json_required'],
    [putRequest('{'), 400, 'invalid_request'],
    [putRequest('{}', { 'Content-Length': String(16 * 1024 + 1) }), 413, 'payload_too_large'],
    [putRequest('é'.repeat(8 * 1024 + 1)), 413, 'payload_too_large'],
  ]
  for (const [request, status, failureCode] of invalid) {
    await expectResponse(await route.PUT(request, context), status, failureCode)
  }
  assert.deepEqual(route.calls, [])
})

await check('PUT rejects extra authority fields, missing fields, invalid presets, and out-of-range revisions', async () => {
  const route = routes()
  for (const field of ['sessionId', 'roomId', 'participantId', 'capability', 'capabilityHash', 'revision', 'lockedAt', 'expiresAt', 'updatedAt', 'storagePath', 'photoUrl']) {
    await expectResponse(await route.PUT(putRequest({ ...putBody, [field]: 'unexpected' }), context), 400, 'invalid_request')
  }
  for (const expectedRevision of [undefined, null, -1, 0.5, '1', 2_147_483_648]) {
    await expectResponse(await route.PUT(putRequest({ ...putBody, expectedRevision }), context), 400, 'invalid_request')
  }
  const queryRequest = new Request(`${endpoint}?sessionId=${otherSessionId}`, {
    method: 'PUT', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(putBody),
  })
  await expectResponse(await route.PUT(queryRequest, context), 400, 'invalid_request')
  for (const invalidConfig of [undefined, null, config, { ...v2Config, layout: 'composed' },
    { ...v2Config, boothId: 'solo' }, { ...v2Config, sizeId: 4 }, { ...v2Config, frameId: 'custom' },
    { ...v2Config, backgroundColor: '#ffffff' }, { ...v2Config, backgroundId: 'blush' }, { ...v2Config, filterId: 'warm' },
    { ...v2Config, photoFilter: 'contrast(108%)' },
  ]) {
    await expectResponse(await route.PUT(putRequest({ ...putBody, config: invalidConfig }), context), 400, 'invalid_render_config')
  }
  assert.deepEqual(route.calls, [])
  assert.deepEqual(route.galleryCalls, [])
})

await check('PUT resolves picks from the authorized snapshot and sends one revision-checked save RPC', async () => {
  for (const expectedRevision of [0, 1]) {
    const token = expectedRevision === 0 ? capability : 'C'.repeat(43)
    const revision = expectedRevision + 1
    const config = { ...v2Config, photoFilter: expectedRevision === 0 ? 'tower' : 'grayscale' }
    const route = routes({ cookie: token, result: rows(rpcRow({ revision, config, room_id: 'private', session_id: 'private' })) })
    const request = putRequest({ config, expectedRevision }, { 'X-Capture-Session-ID': otherSessionId })
    const data = await expectResponse(await route.PUT(request, context), 200)
    assert.deepEqual(data, { status: 'ready', sessionId, revision, config, lockedAt: null, expiresAt })
    assert.deepEqual(structuredClone(route.galleryCalls), [{ code, token }, { roomCode: code, capability: token,
      access: { expiresAt, roomState: 'active', isHost: true } }])
    assert.deepEqual(route.calls, [{ name: 'save_capture_composition', args: {
      p_room_code: code, p_capability_hash: capabilities.hashCapability(token), p_config: config, p_expected_revision: expectedRevision,
    }, headers: { 'x-capture-session-id': sessionId } }])
  }
})

await check('PUT will not save a pick missing from the current gallery, or save without an available snapshot', async () => {
  const missing = routes({ galleryResult: { ...snapshot, gallery: { ...snapshot.gallery, photos: snapshot.gallery.photos.slice(0, -1) } } })
  await expectResponse(await missing.PUT(putRequest(), context), 400, 'invalid_render_config')
  assert.deepEqual(missing.calls, [])
  for (const [status, code, failureCode] of [
    [401, 'room_access_denied', 'room_access_denied'], [409, 'gallery_integrity_error', 'composition_not_ready'],
    [503, 'gallery_load_failed', 'composition_unavailable'],
  ]) {
    const route = routes({ galleryError: new gallery.CaptureGalleryRequestError('Private fixture details', status, code) })
    const failure = await expectResponse(await route.PUT(putRequest(), context), status, failureCode)
    assert.doesNotMatch(failure.error, /Private fixture details/)
    assert.deepEqual(route.calls, [])
  }
  const incomplete = routes({ galleryResult: { status: 'not_ready', sessionId } })
  await expectResponse(await incomplete.PUT(putRequest(), context), 409, 'composition_not_ready')
  assert.deepEqual(incomplete.calls, [])
})

await check('Stale initialization and edits return the current revision and config without a retry', async () => {
  for (const [expectedRevision, revision] of [[0, 1], [1, 2], [2, 0]]) {
    const currentConfig = revision ? { ...(revision === 1 ? config : v2Config), caption: 'Saved by the other tab' } : null
    const route = routes({ result: rows(rpcRow({ status: 'revision_conflict', revision, config: currentConfig })) })
    const data = await expectResponse(await route.PUT(putRequest({ ...putBody, expectedRevision }), context), 409, 'revision_conflict')
    assert.deepEqual({ revision: data.revision, config: data.config }, { revision, config: currentConfig })
    assert.equal(route.calls.length, 1)
  }
})

await check('Locked drafts remain readable; SQL lock, session-change, and lifecycle signals reject writes', async () => {
  const route = routes({ result: rows(rpcRow({ revision: 3, config, locked_at: lockedAt })) })
  const data = await expectResponse(await route.GET(new Request(`${endpoint}?sessionId=${sessionId.toUpperCase()}`), context), 200)
  assert.deepEqual(data, { status: 'ready', sessionId, revision: 3, config, lockedAt, expiresAt })
  for (const failureCode of ['composition_locked', 'session_changed', 'composition_not_ready']) {
    const rejected = routes({ result: rpcError(failureCode) })
    const failure = await expectResponse(await rejected.PUT(putRequest(), context), 409, failureCode)
    assert.equal(failure.config, undefined)
    assert.equal(rejected.calls.length, 1)
  }
  const invalid = routes({ result: rpcError('invalid_render_config') })
  await expectResponse(await invalid.PUT(putRequest(), context), 400, 'invalid_render_config')
})

await check('Unexpected RPC failures and malformed results fail closed without echoing private details', async () => {
  const privateDetails = `private provider message ${capability}`
  const unavailable = routes({ result: { data: null, error: { code: 'XX000', message: privateDetails } } })
  const malformed = routes({ result: rows(rpcRow({ revision: 1, config: { ...config, roomId: privateDetails } })) })
  const thrown = routes({ thrown: new Error(privateDetails) })
  for (const [route, failureCode, category] of [
    [unavailable, 'composition_unavailable', 'database_failure'],
    [malformed, 'composition_unavailable', 'invalid_database_result'],
    [thrown, undefined, 'unexpected_failure'],
  ]) {
    const failure = await expectResponse(await route.PUT(putRequest(), context), 503, failureCode)
    assert.equal(JSON.stringify(failure).includes(privateDetails), false)
    assert.deepEqual(structuredClone(route.logs), [['[Room Security]', { endpoint: 'composition', category }]])
    assert.equal(route.calls.length, 1)
  }
})

await check('Migration 012 uses the save lock order, server authority and one immutable timestamp', () => {
  const sql = sourceText('supabase/migrations/012_finalize_capture_composition.sql')
  const signature = 'public.finalize_capture_composition(text, text, integer)'
  assert.match(sql, /public\.finalize_capture_composition\(\s*p_room_code text,\s*p_capability_hash text,\s*p_expected_revision integer\s*\)/)
  assert.match(sql, /SECURITY DEFINER\s+SET search_path = public, pg_temp/)
  assert.ok(sql.includes(`REVOKE ALL ON FUNCTION ${signature} FROM PUBLIC, anon, authenticated;`))
  assert.ok(sql.includes(`GRANT EXECUTE ON FUNCTION ${signature} TO service_role;`))
  assert.match(sql, /FROM rooms AS room\s+WHERE room.code = p_room_code\s+FOR UPDATE;[\s\S]*?FROM room_capture_sessions AS capture_session[\s\S]*?capture_session.is_current\s+FOR UPDATE;[\s\S]*?FROM capture_compositions AS composition[\s\S]*?FOR UPDATE;/)
  assert.match(sql, /participant.room_id = v_room.id\s+AND participant.capability_hash = p_capability_hash/)
  assert.match(sql, /member.session_id = v_session.id\s+AND member.room_id = v_room.id\s+AND member.participant_id = v_participant_id[\s\S]*?RAISE EXCEPTION 'room_access_denied'/)
  assert.match(sql, /v_participant_id IS DISTINCT FROM v_room.host_participant_id THEN\s+RAISE EXCEPTION 'host_required'/)
  assert.match(sql, /v_room.state <> 'active' OR v_session.phase IS DISTINCT FROM 'completed' THEN\s+RAISE EXCEPTION 'composition_not_ready'/)
  assert.match(sql, /v_session.opaque_id::text IS DISTINCT FROM \(v_request_headers->>'x-capture-session-id'\)[\s\S]*?RAISE EXCEPTION 'session_changed'/)
  assert.match(sql, /v_composition.session_id IS NULL THEN\s+RAISE EXCEPTION 'composition_not_ready'/)
  assert.match(sql, /v_composition.revision <> p_expected_revision THEN\s+RAISE EXCEPTION 'revision_conflict'/)
  assert.match(sql, /is_valid_capture_composition_config\(v_composition.config\) IS NOT TRUE THEN\s+RAISE EXCEPTION 'invalid_render_config'/)
  assert.match(sql, /v_room.expires_at <= clock_timestamp\(\)[\s\S]*?RAISE EXCEPTION 'room_access_denied'[\s\S]*?IF v_composition.locked_at IS NULL THEN\s+UPDATE capture_compositions AS composition\s+SET locked_at = clock_timestamp\(\)\s+WHERE composition.session_id = v_session.id AND composition.room_id = v_room.id\s+AND composition.revision = p_expected_revision\s+AND composition.locked_at IS NULL[\s\S]*?END IF;[\s\S]*?v_room.expires_at <= clock_timestamp\(\) THEN\s+RAISE EXCEPTION 'room_access_denied'[\s\S]*?v_composition.config, v_composition.locked_at, v_room.expires_at/)
  assert.equal([...sql.matchAll(/\bUPDATE capture_compositions\b/g)].length, 1)
  assert.doesNotMatch(sql, /CREATE (?:TABLE|POLICY)|ALTER TABLE|\bstorage\.|(?:SET|,)\s*(?:revision|config|expires_at)\s*=/i)
})

await check('Finalize accepts only an acknowledged revision and resolves the host and current session server-side', async () => {
  const row = rpcRow({ revision: 3, config: v2Config, locked_at: lockedAt, room_id: 'private' })
  const host = routes({ result: rows(row) })
  const request = () => finalizeRequest(undefined, { 'X-Capture-Session-ID': otherSessionId })
  const expected = { status: 'ready', sessionId, revision: 3, config: v2Config, lockedAt, expiresAt }
  assert.deepEqual(await expectResponse(await host.POST(request(), context), 200), expected)
  assert.deepEqual(await expectResponse(await host.POST(request(), context), 200), expected)
  assert.deepEqual(host.calls, Array.from({ length: 2 }, () => ({ name: 'finalize_capture_composition', args: {
    p_room_code: code, p_capability_hash: capabilities.hashCapability(capability), p_expected_revision: 3,
  }, headers: { 'x-capture-session-id': sessionId } })))
  for (const [options, status, error] of [
    [{ cookie: null }, 401, 'room_access_denied'], [{ cookie: 'invalid' }, 401, 'room_access_denied'],
    [{ authorized: false }, 401, 'room_access_denied'], [{ isHost: false }, 403, 'host_required'],
    [{ galleryError: new gallery.CaptureGalleryRequestError('private', 401, 'room_access_denied') }, 401, 'room_access_denied'],
    [{ galleryResult: { status: 'not_ready', sessionId } }, 409, 'composition_not_ready'],
    [{ galleryResult: { ...snapshot, gallery: { ...snapshot.gallery, roomState: 'ended' } } }, 409, 'composition_not_ready'],
  ]) {
    const route = routes(options)
    await expectResponse(await route.POST(finalizeRequest(undefined, { Authorization: `Bearer ${capability}` }), context), status, error)
    assert.deepEqual(route.calls, [])
  }
  const invalid = routes()
  for (const body of [{}, { expectedRevision: 0 }, { expectedRevision: 1.5 }, { expectedRevision: 2_147_483_648 },
    { expectedRevision: 3, sessionId }, { expectedRevision: 3, config }, { expectedRevision: 3, isHost: true }]) {
    await expectResponse(await invalid.POST(finalizeRequest(body), context), 400, 'invalid_request')
  }
  await expectResponse(await invalid.POST(finalizeRequest(undefined, {}, `?sessionId=${sessionId}`), context), 400, 'invalid_request')
  await expectResponse(await invalid.POST(finalizeRequest(undefined, { Origin: 'https://untrusted.example' }), context), 403, 'origin_not_allowed')
  await expectResponse(await invalid.POST(finalizeRequest(' '.repeat(16 * 1024 + 1)), context), 413, 'payload_too_large')
  assert.deepEqual(invalid.galleryCalls, [])
})

await check('Finalize maps SQL refusals and rejects malformed or unavailable locks with no-store', async () => {
  for (const [code, status] of [['room_access_denied', 401], ['host_required', 403], ['composition_not_ready', 409],
    ['revision_conflict', 409], ['session_changed', 409], ['invalid_request', 400], ['invalid_render_config', 400]]) {
    const route = routes({ result: rpcError(code) })
    const body = await expectResponse(await route.POST(finalizeRequest(), context), status, code)
    assert.deepEqual(Object.keys(body).sort(), ['code', 'error'])
  }
  for (const result of [rpcError('private provider detail'), rows(), rows(rpcRow({ revision: 3, config: v2Config })),
    rows(rpcRow({ revision: 4, config: v2Config, locked_at: lockedAt })), rows(rpcRow({ revision: 3, config, locked_at: expiresAt }))]) {
    const route = routes({ result })
    const body = await expectResponse(await route.POST(finalizeRequest(), context), 503, 'composition_unavailable')
    assert.doesNotMatch(JSON.stringify(body), /private provider detail/)
  }
})

console.log(`\n${passed} capture-composition test groups passed. SQL patterns and mocked route calls only; no Postgres or browser execution.`)
