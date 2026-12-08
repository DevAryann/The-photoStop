import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'

// Real helpers/handlers with isolated cookie and RPC boundaries. No .env files,
// Supabase clients, network, or database connections are opened by this suite.
// RPC simulations/source assertions are NOT Postgres concurrency/role tests.
const require = createRequire(import.meta.url)
const sourceText = (path) => readFileSync(fileURLToPath(new URL(`../${path}`, import.meta.url)), 'utf8')
function loadSource(path, { mocks = {}, env = {}, globals = {} } = {}) {
  const filename = fileURLToPath(new URL(`../${path}`, import.meta.url))
  const { outputText } = ts.transpileModule(sourceText(path), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    fileName: filename,
  })
  const compiled = { exports: {} }
  runInNewContext(outputText, {
    module: compiled, exports: compiled.exports,
    require: (name) => {
      if (Object.hasOwn(mocks, name)) return mocks[name]
      assert.ok(!name.startsWith('@/') && name !== 'server-only' && !name.startsWith('next/'), `Missing isolated dependency: ${name}`)
      return require(name)
    },
    process: { env }, console, Error, Date, URL, Request, Response, TextDecoder, Uint8Array,
    ...globals,
  }, { filename })
  return compiled.exports
}

const codes = loadSource('src/lib/room-code.ts')
const capabilities = loadSource('src/lib/capability.ts')
const signaling = loadSource('src/lib/webrtc-signaling.ts')
const origin = 'https://photobooth.example'
const hostCapability = 'A'.repeat(43)
const guestCapability = 'B'.repeat(43)
const roomId = '10000000-0000-4000-8000-000000000001'
const hostId = '10000000-0000-4000-8000-000000000002'
const guestId = '10000000-0000-4000-8000-000000000003'
const collision = { code: '23505', message: 'duplicate key value violates unique constraint "rooms_code_key"' }
const denied = { code: 'P0001', message: 'room_access_denied' }
const unavailable = { code: 'P0001', message: 'room_not_joinable' }
const created = { data: [{ room_id: roomId, participant_id: hostId }], error: null }
const joined = (code = 'MOON-47') => ({ data: [{ room_id: roomId, participant_id: guestId, room_code: code, room_state: 'active' }], error: null })
const plain = (value) => JSON.parse(JSON.stringify(value))

function harness({ rpc, cookie = hostCapability, nodeEnv = 'production', generatedCodes = ['MOON-47', 'STAR-92', 'CLOUD-10'], cookieFailure = false, broadcastFailure = false } = {}) {
  const calls = { rpc: [], writes: [], generated: [], broadcasts: [], logs: [], order: [] }
  let currentCookie = cookie
  let codeIndex = 0
  const logger = Object.fromEntries(['error', 'warn', 'info'].map((level) => [level, (...args) => calls.logs.push([level, ...args])]))
  const security = loadSource('src/lib/room-request-security.ts', {
    env: { NODE_ENV: nodeEnv }, globals: { console: logger },
    mocks: { 'server-only': {}, 'next/server': { NextResponse: Response },
      '@/lib/webrtc-origin': loadSource('src/lib/webrtc-origin.ts', { env: { NODE_ENV: nodeEnv } }) },
  })
  const trackedCapabilities = { ...capabilities, generateCapability() {
    const capability = capabilities.generateCapability()
    calls.generated.push(capability)
    return capability
  } }
  const admission = loadSource('src/lib/room-admission.ts', { mocks: {
    'server-only': {}, '@/lib/capability': trackedCapabilities, '@/lib/webrtc-signaling': signaling,
    '@/lib/room-code': { ...codes, generateRoomCode: () => generatedCodes[codeIndex++ % generatedCodes.length] },
  } })
  const db = {
    async rpc(name, args) {
      calls.rpc.push({ name, args: plain(args) }); calls.order.push(`rpc:${name}`)
      if (rpc) return rpc(name, args, calls.rpc.length)
      if (name === 'create_room') return created
      if (name === 'get_synchronized_capture_server_time') return { data: null, error: denied }
      assert.equal(name, 'join_room')
      return joined(args.p_room_code)
    },
    channel(name) { return { async send(message) {
      calls.broadcasts.push({ name, message: plain(message) })
      if (broadcastFailure) throw new Error('private broadcast provider details')
    } } },
    async removeChannel() {},
  }
  const cookieStore = {
    get(name) { assert.equal(name, 'session_capability'); return currentCookie ? { value: currentCookie } : undefined },
    set(name, value, options) {
      assert.equal(name, 'session_capability')
      if (cookieFailure) throw new Error('private cookie adapter details')
      calls.writes.push({ name, value, options: plain(options) }); calls.order.push('cookie:set')
      currentCookie = value
    },
  }
  const mocks = {
    'next/headers': { cookies: async () => cookieStore }, '@/lib/supabase/admin': { createAdminClient: () => db },
    '@/lib/capability': trackedCapabilities, '@/lib/room-code': codes,
    '@/lib/room-admission': admission, '@/lib/room-request-security': security,
  }
  return { calls, db, admission, get cookie() { return currentCookie },
    create: loadSource('src/app/api/rooms/route.ts', { mocks, env: { NODE_ENV: nodeEnv } }).POST,
    join: loadSource('src/app/api/rooms/join/route.ts', { mocks, env: { NODE_ENV: nodeEnv } }).POST,
  }
}
const createRequest = (headers = {}) => new Request(`${origin}/api/rooms`, { method: 'POST', headers: { Origin: origin, ...headers } })
const joinRequest = (roomCode = 'MOON-47', headers = {}) => new Request(`${origin}/api/rooms/join`, {
  method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ roomCode }),
})
function privateResponse(response) {
  assert.equal(response.headers.get('cache-control'), 'private, no-store, max-age=0')
  assert.equal(response.headers.get('vary'), 'Cookie')
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer')
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff')
}
async function noDisclosure(response, calls) {
  privateResponse(response)
  const publicData = await response.clone().text() + JSON.stringify(calls.logs)
  for (const secret of [hostCapability, guestCapability, roomId, hostId, guestId,
    ...calls.generated, ...calls.generated.map(capabilities.hashCapability), 'private provider', '192.0.2.123']) {
    assert.equal(publicData.includes(secret), false, `Private value was disclosed: ${secret.slice(0, 12)}`)
  }
}
let passed = 0
async function check(name, run) { await run(); passed += 1; console.log(`PASS ${name}`) }

await check('Every legacy generated word/suffix remains valid without a word-list allowlist', () => {
  const words = [...sourceText('src/lib/room-code.ts').match(/const ROOM_CODE_WORDS = \[([\s\S]*?)\] as const/)[1].matchAll(/'([A-Z]+)'/g)].map((match) => match[1])
  assert.equal(words.length, 101)
  assert.equal(Math.max(...words.map((word) => word.length)) + 3, 10)
  for (const word of words) for (const suffix of [10, 47, 99]) assert.equal(codes.isValidRoomCodeFormat(`${word}-${suffix}`), true)
  for (const code of ['LEGACY-47', 'FUTUREWORD-99', 'A-10']) assert.equal(codes.isValidRoomCodeFormat(code), true)
})

await check('Strict bounded formats reject malformed suffixes, delimiters, control characters, and long input', () => {
  for (const code of ['', 'moon-47', 'MOON-00', 'MOON-09', 'MOON-1', 'MOON-100', 'MOON47', 'MOON--47', 'MOON-47\n',
    ' MOON-47', 'MOON-47 ', 'MOON-47\r', 'MÖON-47', 'MOON_47', 'MOON-47/path', `${'A'.repeat(codes.MAX_ROOM_CODE_INPUT_LENGTH)}-47`]) {
    assert.equal(codes.isValidRoomCodeFormat(code), false, code)
  }
  assert.equal(codes.isValidRoomCodeFormat(`${'A'.repeat(codes.MAX_ROOM_CODE_INPUT_LENGTH - 3)}-47`), true)
})

await check('Manual join keeps trim/uppercase normalization and validates raw length before normalization', () => {
  for (const input of ['moon-47', '  Moon-47  ', '\tmoon-47\n']) assert.equal(codes.normalizeRoomCodeInput(input), 'MOON-47')
  for (const input of [null, [], {}, 47, true, 'MOON-09', `${' '.repeat(codes.MAX_ROOM_CODE_INPUT_LENGTH)}MOON-47`]) {
    assert.equal(codes.normalizeRoomCodeInput(input), null)
  }
})

await check('Word and two-digit suffix selection call unbiased Node crypto.randomInt, not Math.random', () => {
  for (const suffix of [10, 99]) {
    const calls = []
    const generator = loadSource('src/lib/room-code.ts', { mocks: { 'node:crypto': { randomInt(...args) {
      calls.push(args); return args.length === 1 ? 0 : suffix
    } } }, globals: { Math: Object.create(Math, { random: { value: () => assert.fail('Math.random is forbidden') } }) } })
    assert.equal(generator.generateRoomCode(), `MOON-${suffix}`)
    assert.deepEqual(calls, [[101], [10, 100]])
  }
  for (let index = 0; index < 500; index++) assert.equal(codes.isValidRoomCodeFormat(codes.generateRoomCode()), true)
})

await check('Capability generation still uses 32 random bytes and persists exactly the SHA-256 digest', async () => {
  const test = harness()
  const response = await test.create(createRequest())
  assert.equal(response.status, 201)
  const capability = test.calls.writes[0].value
  assert.equal(Buffer.from(capability, 'base64url').length, 32)
  assert.equal(capabilities.isValidCapabilityFormat(capability), true)
  assert.equal(test.calls.rpc[0].args.p_capability_hash, createHash('sha256').update(capability).digest('hex'))
  assert.deepEqual(await response.json(), { roomCode: 'MOON-47' })
  assert.deepEqual(test.calls.order, ['rpc:create_room', 'cookie:set'])
})

await check('Cookie-only credentials keep HttpOnly, production Secure, SameSite=Lax, path, and 30-minute maxAge', async () => {
  for (const nodeEnv of ['production', 'development']) {
    const test = harness({ nodeEnv })
    const response = await test.create(createRequest({ 'Content-Type': 'application/json' }))
    await noDisclosure(response, test.calls)
    assert.deepEqual(test.calls.writes[0].options, { httpOnly: true, secure: nodeEnv === 'production', sameSite: 'lax', path: '/', maxAge: 1800 })
  }
})

await check('Only SQLSTATE 23505 for rooms_code_key is classified as a retryable collision', () => {
  const test = harness()
  assert.equal(test.admission.isConfirmedRoomCodeCollision(collision), true)
  for (const error of [null, {}, { code: '23505' }, { message: collision.message },
    { code: '23505', message: 'duplicate key value violates unique constraint "participants_capability_hash_key"' },
    { code: '23505', message: 'duplicate key value violates unique constraint "unique_room_presence_key"' },
    { code: 'P0001', message: 'a unique room error' }, { code: '23505', message: `prefix ${collision.message}` }]) {
    assert.equal(test.admission.isConfirmedRoomCodeCollision(error), false)
  }
})

await check('Forced code collisions retry only rolled-back attempts and issue one final cookie', async () => {
  const test = harness({ rpc: (name, _args, count) => {
    assert.equal(name, 'create_room'); return count < 3 ? { data: null, error: collision } : created
  } })
  const response = await test.create(createRequest())
  assert.equal(response.status, 201)
  assert.deepEqual(await response.clone().json(), { roomCode: 'CLOUD-10' })
  assert.deepEqual(test.calls.rpc.map((call) => call.args.p_room_code), ['MOON-47', 'STAR-92', 'CLOUD-10'])
  assert.equal(test.calls.writes.length, 1)
  assert.equal(test.calls.writes[0].value, test.calls.generated[2])
  await noDisclosure(response, test.calls)
})

await check('Collision exhaustion is bounded to three attempts and preserves the previous cookie', async () => {
  const test = harness({ rpc: () => ({ data: null, error: collision }) })
  const response = await test.create(createRequest())
  assert.equal(response.status, 500)
  assert.equal(test.calls.rpc.length, test.admission.MAX_ROOM_CREATION_ATTEMPTS)
  assert.equal(test.calls.rpc.length, 3)
  assert.equal(test.calls.writes.length, 0); assert.equal(test.cookie, hostCapability)
  await noDisclosure(response, test.calls)
})

await check('Non-code unique failures, network/provider failures, and timeouts never retry creation', async () => {
  for (const failure of [
    { code: '23505', message: 'duplicate key value violates unique constraint "participants_capability_hash_key"' },
    { code: 'P0001', message: 'unique private provider failure' }, { code: '57014', message: 'private provider timeout' },
    new Error('network private provider 192.0.2.123'), new Error('timeout after possible commit'),
  ]) {
    const test = harness({ rpc: () => { if (failure instanceof Error) throw failure; return { data: null, error: failure } } })
    const response = await test.create(createRequest())
    assert.equal(response.status, 500); assert.equal(test.calls.rpc.length, 1)
    assert.equal(test.calls.writes.length, 0); assert.equal(test.cookie, hostCapability)
    await noDisclosure(response, test.calls)
  }
})

await check('Empty, malformed, duplicate, or contradictory create results are uncertain and never retried', async () => {
  for (const result of [{ data: null, error: null }, { data: [], error: null }, { data: {}, error: null },
    { data: [{ room_id: roomId }], error: null }, { data: [created.data[0], created.data[0]], error: null },
    { data: created.data, error: collision }]) {
    const test = harness({ rpc: () => result })
    const response = await test.create(createRequest())
    assert.equal(response.status, 500); assert.equal(test.calls.rpc.length, 1)
    assert.equal(test.calls.writes.length, 0); assert.equal(test.cookie, hostCapability)
    await noDisclosure(response, test.calls)
  }
})

await check('A committed-but-lost response cannot cause a second room creation within the request', async () => {
  for (const lostResponse of ['throw', 'empty']) {
    let committedRooms = 0
    const test = harness({ rpc: () => {
      committedRooms += 1
      if (lostResponse === 'throw') throw new Error('connection lost after commit')
      return { data: null, error: null }
    } })
    assert.equal((await test.create(createRequest())).status, 500)
    assert.equal(committedRooms, 1); assert.equal(test.calls.rpc.length, 1); assert.equal(test.calls.writes.length, 0)
  }
})

await check('A cookie delivery failure after confirmed creation never retries the database operation', async () => {
  const test = harness({ cookieFailure: true })
  const response = await test.create(createRequest())
  assert.equal(response.status, 500); assert.equal(test.calls.rpc.length, 1); assert.equal(test.calls.writes.length, 0)
  await noDisclosure(response, test.calls)
})

function membershipDatabase() {
  let now = Date.parse('2026-11-15T10:00:00.000Z')
  const room = { code: 'MOON-47', hostId, state: 'waiting', expiresAt: now + 1800_000,
    participants: [{ id: hostId, hash: capabilities.hashCapability(hostCapability), presence: 'participant-1' }] }
  return { room, advance: (ms) => { now += ms }, async rpc(name, args) {
    if (name === 'get_synchronized_capture_server_time') {
      return args.p_room_code === room.code && now < room.expiresAt && room.participants.some((member) => member.hash === args.p_capability_hash)
        ? { data: new Date(now).toISOString(), error: null } : { data: null, error: denied }
    }
    assert.equal(name, 'join_room')
    if (args.p_room_code !== room.code || now >= room.expiresAt || room.participants.length >= 2) return { data: null, error: unavailable }
    room.participants.push({ id: guestId, hash: args.p_capability_hash, presence: 'participant-2' }); room.state = 'active'
    return joined(room.code)
  } }
}

await check('Host submitting their own code resumes before capability generation and remains host with a free guest slot', async () => {
  const db = membershipDatabase(); const before = plain(db.room)
  const test = harness({ rpc: db.rpc })
  const response = await test.join(joinRequest(' moon-47 '))
  assert.equal(response.status, 200); assert.deepEqual(await response.clone().json(), { success: true, roomCode: 'MOON-47' })
  assert.deepEqual(db.room, before); assert.equal(db.room.hostId, hostId)
  assert.deepEqual(test.calls.rpc.map((call) => call.name), ['get_synchronized_capture_server_time'])
  assert.equal(test.calls.generated.length, 0); assert.equal(test.calls.writes.length, 0); assert.equal(test.calls.broadcasts.length, 0)
  assert.equal(test.cookie, hostCapability)
  const guest = harness({ rpc: db.rpc, cookie: null })
  assert.equal((await guest.join(joinRequest())).status, 200)
  assert.equal(db.room.participants.length, 2); assert.equal(db.room.hostId, hostId)
  await noDisclosure(response, test.calls)
})

await check('Guest repeat join resumes the same participant identity without insertion or cookie replacement', async () => {
  const db = membershipDatabase()
  db.room.state = 'active'; db.room.participants.push({ id: guestId, hash: capabilities.hashCapability(guestCapability), presence: 'participant-2' })
  const before = plain(db.room); const test = harness({ rpc: db.rpc, cookie: guestCapability })
  for (let count = 0; count < 3; count++) assert.equal((await test.join(joinRequest())).status, 200)
  assert.deepEqual(db.room, before); assert.equal(test.calls.generated.length, 0); assert.equal(test.calls.writes.length, 0)
  assert.equal(test.cookie, guestCapability); assert.ok(test.calls.rpc.every((call) => call.name === 'get_synchronized_capture_server_time'))
})

await check('Resume uses current database membership/expiry and never extends the absolute room lifetime', async () => {
  const db = membershipDatabase(); const expiresAt = db.room.expiresAt
  const test = harness({ rpc: db.rpc })
  db.advance(1799_000); assert.equal((await test.join(joinRequest())).status, 200)
  assert.equal(db.room.expiresAt, expiresAt)
  db.advance(1000); assert.equal((await test.join(joinRequest())).status, 404)
  assert.equal(db.room.expiresAt, expiresAt); assert.equal(test.calls.writes.length, 0); assert.equal(test.cookie, hostCapability)
  const removed = membershipDatabase(); removed.room.participants[0].hash = capabilities.hashCapability(guestCapability)
  const stale = harness({ rpc: removed.rpc })
  assert.equal((await stale.join(joinRequest())).status, 200)
  assert.equal(stale.calls.rpc[0].name, 'get_synchronized_capture_server_time')
  assert.equal(stale.calls.rpc[1].name, 'join_room') // Removed membership is not silently resumed.
})

await check('Successful different-room join still replaces the single cookie and stores only the new hash', async () => {
  const test = harness()
  const response = await test.join(joinRequest('star-92'))
  assert.equal(response.status, 200); assert.deepEqual(await response.clone().json(), { success: true, roomCode: 'STAR-92' })
  assert.deepEqual(test.calls.rpc.map((call) => call.name), ['get_synchronized_capture_server_time', 'join_room'])
  assert.equal(test.calls.rpc[0].args.p_capability_hash, capabilities.hashCapability(hostCapability))
  assert.equal(test.calls.writes.length, 1); assert.notEqual(test.cookie, hostCapability)
  assert.equal(test.calls.rpc[1].args.p_capability_hash, capabilities.hashCapability(test.cookie))
  assert.deepEqual(test.calls.writes[0].options, { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 1800 })
  await noDisclosure(response, test.calls)
})

await check('Room code, foreign capability, invalid cookie, or opaque reference alone cannot resume membership', async () => {
  const db = membershipDatabase()
  for (const cookie of [null, 'invalid', guestCapability]) {
    const test = harness({ rpc: db.rpc, cookie })
    assert.equal((await test.join(joinRequest())).status, 200)
    assert.equal(test.calls.rpc.at(-1).name, 'join_room')
    assert.equal(test.calls.writes.length, 1)
    db.room.participants.pop(); db.room.state = 'waiting'
  }
  const opaque = harness({ rpc: db.rpc })
  assert.equal((await opaque.join(joinRequest(roomId))).status, 400)
  assert.equal(opaque.calls.rpc.length, 0); assert.equal(opaque.calls.writes.length, 0)
})

await check('Failed, full, expired, malformed, and origin-rejected joins preserve the previous cookie', async () => {
  for (const error of [unavailable, { code: '57014', message: 'private provider timeout' }]) {
    const test = harness({ rpc: (name) => name === 'get_synchronized_capture_server_time'
      ? { data: null, error: denied } : { data: null, error } })
    const response = await test.join(joinRequest())
    assert.equal(response.status, error === unavailable ? 404 : 500)
    assert.equal(test.calls.writes.length, 0); assert.equal(test.cookie, hostCapability)
    await noDisclosure(response, test.calls)
  }
  for (const request of [joinRequest('MOON-09'), joinRequest('MOON-47', { Origin: 'https://foreign.example' }),
    new Request(`${origin}/api/rooms/join`, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: 'null' })]) {
    const test = harness(); const response = await test.join(request)
    assert.ok([400, 403].includes(response.status)); assert.equal(test.calls.writes.length, 0); assert.equal(test.cookie, hostCapability)
    assert.equal(test.calls.rpc.length, 0)
  }
})

await check('An unavailable or ambiguous resume lookup fails closed instead of inserting a replacement participant', async () => {
  for (const result of [{ data: null, error: { code: '08006', message: 'private provider connection failure' } },
    { data: null, error: null }, { data: 'invalid', error: null }, { data: [], error: null },
    { data: new Date().toISOString(), error: denied }, { data: null, error: { message: 'room_access_denied' } },
    { data: undefined, error: denied }, new Error('private provider transport failure'), undefined]) {
    const test = harness({ rpc: () => { if (result instanceof Error) throw result; return result } })
    const response = await test.join(joinRequest())
    assert.equal(response.status, 503); assert.equal(test.calls.rpc.length, 1); assert.equal(test.calls.generated.length, 0)
    assert.equal(test.calls.writes.length, 0); assert.equal(test.cookie, hostCapability)
    await noDisclosure(response, test.calls)
  }
})

await check('Ambiguous new-join results or transport failures issue no credentials and are never retried', async () => {
  for (const result of [null, [], {}, [{ ...joined().data[0], room_code: 'STAR-92' }], [{ ...joined().data[0], participant_id: 'invalid' }], new Error('lost join response')]) {
    const test = harness({ rpc: (name) => {
      if (name === 'get_synchronized_capture_server_time') return { data: null, error: denied }
      if (result instanceof Error) throw result
      return { data: result, error: null }
    } })
    const response = await test.join(joinRequest())
    assert.equal(response.status, 500); assert.equal(test.calls.rpc.filter((call) => call.name === 'join_room').length, 1)
    assert.equal(test.calls.writes.length, 0); assert.equal(test.cookie, hostCapability)
  }
})

await check('Broadcast failure after confirmed join is non-critical and diagnostics contain only static categories', async () => {
  const test = harness({ broadcastFailure: true })
  const response = await test.join(joinRequest())
  assert.equal(response.status, 200); assert.equal(test.calls.writes.length, 1)
  assert.deepEqual(plain(test.calls.logs[0]), ['error', '[Room Security]', { endpoint: 'join', category: 'broadcast_failure' }])
  await noDisclosure(response, test.calls)
})

await check('Concurrent route callers defer capacity to one atomic join RPC (isolated simulation, not Postgres proof)', async () => {
  const db = membershipDatabase()
  const attempts = Array.from({ length: 12 }, () => harness({ rpc: db.rpc, cookie: null }))
  const responses = await Promise.all(attempts.map((test) => test.join(joinRequest())))
  assert.equal(responses.filter((response) => response.status === 200).length, 1)
  assert.equal(responses.filter((response) => response.status === 404).length, 11)
  assert.equal(db.room.participants.length, 2); assert.equal(db.room.hostId, hostId)
  assert.equal(attempts.reduce((count, test) => count + test.calls.writes.length, 0), 1)
})

await check('Authorization rechecks expiry after participant lookup (application-clock fixture, not post-lock SQL proof)', async () => {
  for (const lookupDelay of [0, 1000]) {
    let now = Date.parse('2026-11-15T10:00:00.000Z')
    const expiresAt = new Date(now + 1000).toISOString()
    const queries = []
    const db = { from(table) {
      queries.push(table)
      const query = {
        select() { return query }, eq() { return query }, in() { return query }, limit() { return query },
        gt(field, value) { assert.equal(field, 'expires_at'); assert.equal(value, new Date(now).toISOString()); return query },
        async single() {
          assert.equal(table, 'rooms')
          return { data: { id: roomId, state: 'active', expires_at: expiresAt, host_participant_id: hostId,
            finalized_photo_set_id: null, finalized_at: null, finalized_render_config: null }, error: null }
        },
        then(resolve, reject) {
          assert.equal(table, 'participants'); now += lookupDelay
          return Promise.resolve({ data: [{ id: hostId, capability_hash: capabilities.hashCapability(hostCapability), presence_key: 'participant-1' }], error: null }).then(resolve, reject)
        },
      }
      return query
    } }
    class LookupDate extends Date { constructor(...args) { super(...(args.length ? args : [now])) } }
    const validation = loadSource('src/lib/room-validation.ts', { globals: { Date: LookupDate }, mocks: {
      '@/lib/supabase/admin': { createAdminClient: () => db }, '@/lib/capability': capabilities, '@/lib/room-code': codes,
      '@/lib/room-presence': loadSource('src/lib/room-presence.ts'),
      '@/lib/photo-strip-finalization': loadSource('src/lib/photo-strip-finalization.ts', { mocks: {
        '@/lib/photo-filters': loadSource('src/lib/photo-filters.ts'),
      } }),
      '@/lib/room-request-security': { logRoomDiagnostic: () => assert.fail('Expected bounded expiry denial without provider diagnostics') },
    } })
    const access = await validation.authorizeRoomCapability('MOON-47', hostCapability)
    assert.equal(Boolean(access), lookupDelay === 0)
    if (access) assert.equal(access.expiresAt, expiresAt)
    assert.deepEqual(queries, ['rooms', 'participants'])
  }
})

await check('Existing SQL keeps service-only clock/admission RPCs, unique identities, capacity, and absolute expiry', () => {
  const initial = sourceText('supabase/migrations/001_initial_rooms.sql')
  const hosts = sourceText('supabase/migrations/003_host_controls.sql')
  const clock = sourceText('supabase/migrations/007_synchronized_capture_v1.sql')
  assert.match(initial, /code text UNIQUE NOT NULL/)
  assert.match(hosts, /UNIQUE \(room_id, presence_key\)/)
  assert.match(hosts, /participant_count < max_participants/)
  assert.match(hosts, /expires_at > NOW\(\)/)
  assert.match(hosts, /NOW\(\) \+ INTERVAL '30 minutes'/)
  assert.match(hosts, /REVOKE ALL ON FUNCTION join_room\(text, text\) FROM authenticated/)
  assert.match(clock, /get_synchronized_capture_server_time[\s\S]*clock_timestamp\(\)[\s\S]*participant\.capability_hash = p_capability_hash/)
  assert.match(clock, /REVOKE ALL ON FUNCTION get_synchronized_capture_server_time\(text, text\)[\s\S]*FROM PUBLIC, anon, authenticated/)
  assert.doesNotMatch(sourceText('src/lib/room-admission.ts'), /\.from\(|\.insert\(|\.update\(|\.delete\(/)
})

console.log(`\n${passed} isolated room-admission test groups passed. IP limits/quotas, fresh post-lock expiry, actual grants and Postgres concurrency remain BLOCKED pending production IP/secret evidence and an authorized disposable database.`)
