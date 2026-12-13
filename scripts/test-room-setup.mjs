import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { setImmediate } from 'node:timers/promises'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'

// Run the real route and hook with isolated adapters. SQL is checked as text.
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
      URL, Response, TextDecoder, AbortController, ...globals,
    }, { filename: path })
    return compiledModule.exports
  }
}

const capability = compileSource('src/lib/capability.ts')()
const loadSetup = compileSource('src/lib/room-setup.ts')
const setup = loadSetup()
const security = compileSource('src/lib/room-request-security.ts')({
  'server-only': {}, 'next/server': { NextResponse: Response },
  '@/lib/webrtc-origin': compileSource('src/lib/webrtc-origin.ts')(),
})
const loadServer = compileSource('src/lib/room-setup-server.ts')
const loadRoute = compileSource('src/app/api/rooms/[code]/setup/route.ts')
const roomCode = 'MOON-47'
const roomCodes = compileSource('src/lib/room-code.ts')()
const token = 'A'.repeat(43)
const origin = 'https://photobooth.example'
const path = `/api/rooms/${roomCode}/setup`
const fixedTime = Date.parse('2026-12-09T10:00:00Z')
const expiresAt = new Date(fixedTime + 30 * 60_000).toISOString()
const stamp = (version) => new Date(fixedTime + version * 1000).toISOString()
const defaults = { boothId: 'classic', sizeId: '4cut', frameId: 'white' }
const choices = { boothId: 'vintage', sizeId: 'polaroid', frameId: 'mint' }
const empty = { setup: null, updatedAt: null }
const saved = { setup: choices, updatedAt: stamp(1) }
const denied = { error: 'Room access is unavailable.', code: 'room_access_denied' }
const unavailable = { error: 'Room setup is unavailable.', code: 'setup_unavailable' }
const rpcError = (code, message = 'internal provider details') => ({ data: null, error: { code, message } })
const rpcRecord = ({ setup, updatedAt }) => ({ data: [{ setup, setup_updated_at: updatedAt, expires_at: expiresAt }], error: null })

function handler({ cookie = token, code = roomCode, rpc = () => rpcRecord(saved), authorize = () => null } = {}) {
  const calls = []
  let now = fixedTime
  const server = loadServer({
    'server-only': {}, '@/lib/supabase/admin': { createAdminClient: () => ({
      rpc(name, args) {
        calls.push([name, structuredClone(args)])
        return rpc(name, args)
      },
    }) },
  })
  const route = loadRoute({
    'next/headers': { cookies: async () => ({ get(name) {
      assert.equal(name, 'session_capability')
      return cookie === null ? undefined : { value: cookie }
    } }) },
    '@/lib/capability': capability, '@/lib/room-code': roomCodes,
    '@/lib/room-request-security': security, '@/lib/room-setup': setup,
    '@/lib/room-setup-server': server, '@/lib/room-validation': { authorizeRoomCapability: authorize },
  }, { Date: class extends Date { static now() { return now } } })

  async function request(method = 'GET', { body = choices, headers, query = '' } = {}) {
    const response = await route[method](new Request(`${origin}${path}${query}`, {
      method,
      // Other credential-shaped inputs cannot supply room authority.
      headers: { authorization: `Bearer ${token}`, origin, 'content-type': 'application/json', ...headers },
      ...(method === 'PUT' && { body: JSON.stringify(body) }),
    }), { params: Promise.resolve({ code }) })
    assert.equal(response.headers.get('cache-control'), 'private, no-store, max-age=0')
    assert.equal(response.headers.get('vary'), 'Cookie')
    return [response.status, await response.json()]
  }

  return { request, calls, setNow(value) { now = value } }
}

let groups = 0
async function check(name, test) {
  await test()
  groups++
  console.log(`PASS ${name}`)
}

const sql = sourceText('supabase/migrations/013_room_setup.sql').replace(/^\s*--.*$/gm, '')
const loadSql = sql.split('FUNCTION public.load_room_setup(')[1].split('$$;')[0]
const saveSql = sql.split('FUNCTION public.save_room_setup(')[1].split('$$;')[0]
const expiryGuard = /IF NOT FOUND OR v_room\.expires_at <= clock_timestamp\(\) THEN\s+RAISE EXCEPTION 'room_access_denied';\s+END IF;/

await check('013 only adds nullable room columns and pins both RPCs to service-role access', () => {
  assert.match(sql, /^\s*ALTER TABLE public\.rooms\s+ADD COLUMN setup jsonb,\s+ADD COLUMN setup_updated_at timestamptz;/)
  assert.doesNotMatch(sql, /CREATE TABLE|CREATE POLICY|DISABLE ROW LEVEL SECURITY/i)
  for (const [rpc, signature, definition] of [
    ['load_room_setup', 'text, text', loadSql],
    ['save_room_setup', 'text, text, text, text, text', saveSql],
  ]) {
    assert.match(definition, /SECURITY DEFINER\s+SET search_path = public, pg_temp/)
    assert.match(definition, /JOIN public\.participants AS participant ON participant\.room_id = room\.id\s+AND participant\.capability_hash = p_capability_hash\s+WHERE room\.code = p_room_code\s+AND room\.state IN \('waiting', 'active'\)/)
    assert.ok(sql.includes(`REVOKE ALL ON FUNCTION public.${rpc}(${signature}) FROM PUBLIC, anon, authenticated;`))
    assert.ok(sql.includes(`GRANT EXECUTE ON FUNCTION public.${rpc}(${signature}) TO service_role;`))
  }
})

await check('SQL rejects missing or expired access and raises before and after the expiry-guarded update', () => {
  assert.match(loadSql, new RegExp(`${expiryGuard.source}\\s+RETURN QUERY`))
  const [before, write] = saveSql.split('UPDATE public.rooms AS room')
  assert.match(before, new RegExp(`FOR NO KEY UPDATE OF room;\\s+${expiryGuard.source}`))
  assert.match(write, /WHERE room\.id = v_room\.id AND room\.expires_at > clock_timestamp\(\)/)
  assert.match(write, new RegExp(`RETURNING room\\.setup, room\\.setup_updated_at, room\\.expires_at INTO v_room;\\s+${expiryGuard.source}\\s+RETURN QUERY`))
  assert.doesNotMatch(write, /EXCEPTION\s+WHEN/)
})

await check('SQL rejects null IDs and mirrors the exact closed sets used by the setup pickers', () => {
  for (const [field, allowed] of [['booth', setup.BOOTH_IDS], ['size', setup.SIZE_IDS], ['frame', setup.FRAME_IDS]]) {
    const list = new RegExp(`p_${field}_id IS NULL OR p_${field}_id NOT IN \\(([^)]+)\\)`).exec(saveSql)[1]
    assert.deepEqual([...list.matchAll(/'([^']+)'/g)].map((match) => match[1]), [...allowed])
  }
  assert.match(saveSql, /RAISE EXCEPTION 'invalid_request';\s+END IF;\s+UPDATE public\.rooms/)
})

await check('GET returns only the saved picks and timestamp, or explicit nulls for an untouched room', async () => {
  const stored = rpcRecord(saved)
  stored.data[0].participant_id = 'private-id'
  const route = handler({ rpc: () => stored })
  assert.deepEqual(await route.request(), [200, saved])
  assert.deepEqual(route.calls, [['load_room_setup', {
    p_room_code: roomCode, p_capability_hash: capability.hashCapability(token),
  }]])
  assert.deepEqual(await handler({ rpc: () => rpcRecord(empty) }).request(), [200, empty])
})

await check('PUT sends three validated picks and the cookie-derived capability hash to the RPC', async () => {
  const route = handler()
  assert.deepEqual(await route.request('PUT'), [200, saved])
  assert.deepEqual(route.calls, [['save_room_setup', {
    p_room_code: roomCode, p_capability_hash: capability.hashCapability(token),
    p_booth_id: 'vintage', p_size_id: 'polaroid', p_frame_id: 'mint',
  }]])
})

await check('PUT rejects extra keys, missing keys, non-string IDs and unavailable options before the RPC', async () => {
  const route = handler()
  for (const body of [null, [], {}, { boothId: 'vintage', sizeId: '4cut' },
    { ...choices, capability: token }, { ...choices, stage: 'frame' }, { ...choices, participantKey: 'participant-1' },
    { ...choices, boothId: 'other' }, { ...choices, sizeId: '2x2' }, { ...choices, sizeId: '2cut' },
    { ...choices, frameId: '#ffffff' }, { ...choices, frameId: null }, { ...choices, sizeId: 4 },
  ]) {
    const [status, result] = await route.request('PUT', { body })
    assert.equal(status, 400)
    assert.equal(result.code, 'invalid_request')
  }
  assert.equal(route.calls.length, 0)
})

await check('PUT retains the same-origin, JSON and byte-limit checks', async () => {
  const route = handler()
  assert.equal((await route.request('PUT', { headers: { origin: 'https://outside.example' } }))[0], 403)
  assert.equal((await route.request('PUT', { headers: { 'content-type': 'text/plain' } }))[0], 415)
  assert.equal((await route.request('PUT', { body: { ...choices, boothId: 'a'.repeat(1100) } }))[0], 413)
  assert.equal(route.calls.length, 0)
})

await check('GET and PUT use the identical 401 for cookie, room-code and RPC authorization failures', async () => {
  for (const method of ['GET', 'PUT']) {
    for (const params of [{ cookie: null }, { cookie: 'malformed' }, { code: 'bad-code' }]) {
      const route = handler(params)
      assert.deepEqual(await route.request(method, { query: `?capability=${token}` }), [401, denied])
      assert.equal(route.calls.length, 0)
    }
    const route = handler({ cookie: 'B'.repeat(43), rpc: () => rpcError('P0001', 'room_access_denied') })
    assert.deepEqual(await route.request(method), [401, denied])
    assert.equal(route.calls[0][1].p_capability_hash, capability.hashCapability('B'.repeat(43)))
  }
})

await check('The route fails closed at the absolute deadline even if an in-flight RPC returns success', async () => {
  for (const method of ['GET', 'PUT']) {
    const route = handler({ rpc: async () => {
      await setImmediate()
      route.setNow(Date.parse(expiresAt))
      return rpcRecord(saved)
    } })
    route.setNow(Date.parse(expiresAt) - 1)
    assert.deepEqual(await route.request(method), [401, denied])
    assert.equal(route.calls.length, 1)
  }
})

await check('Missing RPCs or columns are a 503 for a member and the same 401 for denied or expired rooms', async () => {
  for (const code of ['PGRST202', 'PGRST204', '42883', '42703']) {
    const rpc = () => rpcError(code)
    const route = handler({ rpc, authorize(requestedCode, rawCapability) {
      assert.equal(requestedCode, roomCode)
      assert.equal(rawCapability, token)
      return { roomState: 'waiting', expiresAt }
    } })
    for (const method of ['GET', 'PUT']) assert.deepEqual(await route.request(method), [503, unavailable])
    for (const access of [null, { roomState: 'ended', expiresAt }, { roomState: 'active', expiresAt: stamp(0) }]) {
      assert.deepEqual(await handler({ rpc, authorize: () => access }).request(), [401, denied])
    }
  }
})

await check('Malformed or thrown provider replies are sanitized to setup_unavailable', async () => {
  for (const rpc of [() => rpcError('08006'), () => rpcRecord({ ...saved, setup: { ...choices, id: 'private-id' } }),
    () => { throw new Error('private provider error') },
  ]) {
    assert.deepEqual(await handler({ rpc }).request(), [503, unavailable])
  }
})

const loadHook = compileSource('src/hooks/use-room-setup.ts')
const legacy = { boothId: 'namsan', sizeId: '4cut', frameId: 'slate', stage: 'frame', backgroundId: 'blush', filterId: 'mono' }

function deferred() {
  let resolve
  const promise = new Promise((done) => { resolve = done })
  return { promise, resolve }
}

function mountSetup(respond, { snapshot, initialStep = null } = {}) {
  const slots = []
  const effects = []
  const timers = new Map()
  const events = new Map()
  const calls = []
  let cursor = 0
  let timerId = 0
  let time = 0
  let accessLosses = 0
  let stored = snapshot ? JSON.stringify(snapshot) : null
  const react = {
    useState(initial) {
      const index = cursor++
      const slot = slots[index] ??= { value: initial }
      return [slot.value, (value) => { slot.value = value }]
    },
    useRef(initial) {
      const index = cursor++
      return slots[index] ??= { current: initial }
    },
    useCallback(callback) { return callback },
    useEffect(effect, deps) {
      const index = cursor++
      const previous = slots[index]
      if (previous && deps.every((value, index) => Object.is(value, previous.deps[index]))) return
      const slot = slots[index] = { deps }
      effects.push(() => { previous?.cleanup?.(); slot.cleanup = effect() })
    },
  }

  function timer(callback, delay, repeat = false) {
    timers.set(++timerId, { callback, at: time + delay, interval: repeat ? delay : 0 })
    return timerId
  }

  const window = {
    setTimeout: timer, setInterval: (callback, delay) => timer(callback, delay, true),
    clearTimeout: (id) => timers.delete(id), clearInterval: (id) => timers.delete(id),
    addEventListener: (type, callback) => events.set(type, callback),
    removeEventListener: (type) => events.delete(type),
    sessionStorage: { getItem: () => stored, setItem: (_key, value) => { stored = value } },
  }
  const { useRoomSetup: renderMockedHook } = loadHook({ react, '@/lib/room-setup': loadSetup({}, { window }) }, {
    window, Date: class extends Date { static now() { return fixedTime + time } },
    async fetch(url, init) {
      assert.equal(url, path)
      assert.equal(init.credentials, 'same-origin')
      assert.equal(init.cache, 'no-store')
      const call = { method: init.method ?? 'GET', body: init.body && JSON.parse(init.body), signal: init.signal }
      calls.push(call)
      return respond(call)
    },
  })
  const props = { code: roomCode, enabled: true, initialStep, initialState: 'active', onAccessLost: () => { accessLosses++ } }

  function render() {
    cursor = 0
    const view = renderMockedHook(props)
    for (const effect of effects.splice(0)) effect()
    return view
  }

  async function advance(ms) {
    const end = time + ms
    for (;;) {
      const next = [...timers.entries()].filter(([, item]) => item.at <= end).sort(([, a], [, b]) => a.at - b.at)[0]
      if (!next) break
      const [id, item] = next
      time = item.at
      if (item.interval) item.at += item.interval
      else timers.delete(id)
      item.callback()
      await setImmediate()
    }
    time = end
    await setImmediate()
  }

  return {
    initial: render(), render, advance, calls,
    async focus() { events.get('focus')?.(); await setImmediate() },
    disable() { props.enabled = false; render() },
    get cached() { return JSON.parse(stored) },
    get accessLosses() { return accessLosses },
    get writes() { return calls.filter((call) => call.method === 'PUT').map((call) => call.body) },
  }
}

await check('Hydration waits for the server, restores local navigation and never seeds an untouched room from cache', async () => {
  for (const record of [saved, empty]) {
    const tab = mountSetup(() => Response.json(record), { snapshot: legacy })
    assert.equal(tab.initial.setup, null)
    await setImmediate()
    const expected = { ...legacy, ...(record.setup ?? defaults) }
    assert.deepEqual(structuredClone(tab.render().setup), expected)
    assert.deepEqual(tab.cached, { ...expected, savedAt: fixedTime })
    assert.deepEqual(tab.writes, [])
  }
})

await check('Debounced picks reach a late joiner and refresh; new picks preserve the latest other fields', async () => {
  let record = empty
  let version = 0
  function respond({ method, body }) {
    if (method === 'PUT') record = { setup: body, updatedAt: stamp(++version) }
    return Response.json(record)
  }

  const host = mountSetup(respond, { initialStep: 'booth' })
  await setImmediate()
  host.render().pickSetup({ boothId: 'christmas' })
  await host.advance(100)
  host.render().pickSetup({ boothId: 'vintage' })
  host.render().updateSetup({ stage: 'invite' })
  await host.advance(249)
  assert.deepEqual(host.writes, [])
  await host.advance(1)
  assert.deepEqual(host.writes, [{ ...defaults, boothId: 'vintage' }])

  const guest = mountSetup(respond, { initialStep: 'size', snapshot: legacy })
  await setImmediate()
  assert.equal(guest.render().setup.boothId, 'vintage')
  assert.equal(guest.render().setup.stage, 'size')
  assert.deepEqual(guest.writes, [])

  host.render().updateSetup({ stage: 'frame' })
  host.render().pickSetup({ frameId: 'mint' })
  await host.advance(250)
  guest.render().pickSetup({ sizeId: 'polaroid' })
  await guest.advance(250)
  assert.deepEqual(guest.writes, [choices])
  assert.equal(guest.render().setup.frameId, 'mint')
  assert.equal(guest.render().notice, 'Your partner picked Mint frame.')
  await host.focus()
  assert.equal(host.render().setup.sizeId, 'polaroid')
  assert.equal(host.render().notice, 'Your partner picked Polaroid.')

  const refreshed = mountSetup(respond, { snapshot: host.cached })
  await setImmediate()
  assert.deepEqual(structuredClone(refreshed.render().setup), { ...host.render().setup })
  assert.deepEqual(refreshed.writes, [])
})

await check('Next flushes the latest pick and holds the current step until the save settles', async () => {
  const pending = deferred()
  const tab = mountSetup(({ method }) => method === 'PUT' ? pending.promise : Response.json(empty))
  await setImmediate()
  tab.render().pickSetup({ boothId: 'birthday' })
  tab.render().pickSetup({ boothId: 'vintage' })
  tab.render().advanceSetup('invite')
  await setImmediate()
  const selection = { ...defaults, boothId: 'vintage' }
  assert.deepEqual(tab.writes, [selection])
  assert.equal(tab.render().advancing, true)
  assert.equal(tab.cached.stage, 'booth')
  pending.resolve(Response.json({ setup: selection, updatedAt: stamp(1) }))
  await tab.advance(500)
  assert.equal(tab.render().advancing, false)
  assert.equal(tab.cached.stage, 'invite')
  assert.equal(tab.cached.boothId, 'vintage')
  assert.equal(tab.writes.length, 1)
})

await check('Back cancels pending navigation without discarding an in-flight frame save', async () => {
  const pending = deferred()
  const tab = mountSetup(({ method }) => method === 'PUT' ? pending.promise : Response.json(empty), { initialStep: 'frame' })
  await setImmediate()
  tab.render().pickSetup({ frameId: 'blue' })
  await tab.advance(250)
  tab.render().advanceSetup('ready')
  assert.equal(tab.render().setup.stage, 'frame')
  tab.render().updateSetup({ stage: 'size' })
  pending.resolve(Response.json({ setup: { ...defaults, frameId: 'blue' }, updatedAt: stamp(1) }))
  await setImmediate()
  assert.equal(tab.render().advancing, false)
  assert.equal(tab.cached.stage, 'size')
  assert.equal(tab.cached.frameId, 'blue')
})

await check('Next finishes with the sync notice when a save fails and never retries a stale pick', async () => {
  const tab = mountSetup(({ method }) => method === 'PUT' ? Response.json(unavailable, { status: 503 }) : Response.json(empty), { initialStep: 'size' })
  await setImmediate()
  tab.render().pickSetup({ sizeId: 'polaroid' })
  tab.render().advanceSetup('frame')
  await setImmediate()
  assert.equal(tab.render().advancing, false)
  assert.equal(tab.render().setup.stage, 'frame')
  assert.match(tab.render().notice, /Couldn’t sync setup/)
  await tab.focus()
  assert.equal(tab.writes.length, 1)
  assert.equal(tab.cached.sizeId, '4cut')
})

await check('Focus and 10-second polling adopt newer picks on setup screens and stop in Shoot', async () => {
  let record = { setup: defaults, updatedAt: stamp(0) }
  const tab = mountSetup(() => Response.json(record), { initialStep: 'booth' })
  await setImmediate()
  for (const stage of ['booth', 'invite-review', 'size', 'frame']) {
    tab.render().updateSetup({ stage })
    const before = tab.calls.length
    await tab.advance(9999)
    assert.equal(tab.calls.length, before)
    await tab.advance(1)
    assert.equal(tab.calls.length, before + 1)
  }
  record = saved
  await tab.focus()
  assert.equal(tab.render().notice, 'Your partner picked Vintage booth, Polaroid, Mint frame.')
  record = { setup: defaults, updatedAt: stamp(0) }
  await tab.focus()
  assert.equal(tab.render().setup.boothId, 'vintage')
  tab.render().updateSetup({ stage: 'camera' })
  const before = tab.calls.length
  await tab.focus()
  await tab.advance(10_000)
  assert.equal(tab.calls.length, before)
  assert.deepEqual(tab.writes, [])
})

await check('Ready adopts a partner frame saved after advancing, without changing local setup', async () => {
  let record = saved
  const tab = mountSetup(() => Response.json(record), { initialStep: 'frame' })
  await setImmediate()
  const local = { stage: 'ready', backgroundId: 'blush', filterId: 'mono' }
  tab.render().updateSetup(local)
  await setImmediate()
  assert.equal(tab.calls.length, 2)
  assert.equal(tab.render().setup.frameId, 'mint')

  record = { setup: { ...choices, frameId: 'slate' }, updatedAt: stamp(2) }
  await tab.advance(9_999)
  assert.equal(tab.calls.length, 2)
  await tab.advance(1)
  assert.equal(tab.calls.length, 3)
  assert.deepEqual(structuredClone(tab.render().setup), { ...record.setup, ...local })
  assert.equal(tab.render().notice, 'Your partner picked Slate frame.')
  assert.equal(tab.cached.frameId, 'slate')

  record = { setup: { ...choices, frameId: 'blue' }, updatedAt: stamp(3) }
  await tab.focus()
  assert.deepEqual(structuredClone(tab.render().setup), { ...record.setup, ...local })
  assert.equal(tab.render().notice, 'Your partner picked Blue frame.')
  assert.deepEqual(tab.writes, [])
})

await check('An earlier read or save cannot replace pending local picks; saves serialize within a tab', async () => {
  const firstRead = deferred()
  const firstSave = deferred()
  let record = empty
  let reads = 0
  let writes = 0
  const tab = mountSetup(async ({ method, body }) => {
    if (method === 'GET' && ++reads === 2) return firstRead.promise
    if (method === 'PUT') {
      if (++writes === 1) await firstSave.promise
      record = { setup: body, updatedAt: stamp(writes + 2) }
    }
    return Response.json(record)
  }, { initialStep: 'frame' })
  await setImmediate()
  await tab.focus()
  tab.render().pickSetup({ frameId: 'blue' })
  await tab.advance(250)
  assert.deepEqual(tab.writes, [])
  firstRead.resolve(Response.json(empty))
  await setImmediate()
  assert.equal(tab.render().setup.frameId, 'blue')
  assert.deepEqual(tab.writes, [{ ...defaults, frameId: 'blue' }])

  tab.render().pickSetup({ frameId: 'mint' })
  await tab.advance(250)
  assert.equal(tab.render().setup.frameId, 'mint')
  assert.equal(tab.writes.length, 1)
  firstSave.resolve()
  await setImmediate()
  assert.deepEqual(tab.writes, [{ ...defaults, frameId: 'blue' }, { ...defaults, frameId: 'mint' }])
  assert.equal(tab.render().setup.frameId, 'mint')
  assert.equal(tab.cached.frameId, 'mint')
  assert.equal(tab.render().notice, '')
})

await check('A pre-013 fallback remains usable and does not upload local picks when service returns', async () => {
  let ready = false
  const tab = mountSetup(() => ready ? Response.json(saved) : Response.json(unavailable, { status: 503 }), { snapshot: legacy })
  await setImmediate()
  assert.equal(tab.render().setup.boothId, 'namsan')
  assert.match(tab.render().notice, /Couldn’t sync setup/)
  tab.render().pickSetup({ frameId: 'pink' })
  await tab.advance(250)
  assert.equal(tab.cached.frameId, 'pink')
  assert.deepEqual(tab.writes, [])
  ready = true
  await tab.focus()
  assert.equal(tab.render().setup.frameId, 'mint')
  assert.equal(tab.cached.boothId, 'vintage')
  assert.equal(tab.render().notice, '')
  assert.deepEqual(tab.writes, [])
})

await check('401 triggers the room access-loss callback and cancels queued writes', async () => {
  const pending = deferred()
  let requests = 0
  const tab = mountSetup(() => ++requests === 1 ? Response.json(saved) : pending.promise, { initialStep: 'frame' })
  await setImmediate()
  await tab.focus()
  tab.render().pickSetup({ frameId: 'pink' })
  pending.resolve(Response.json(denied, { status: 401 }))
  await tab.advance(10_000)
  assert.equal(tab.accessLosses, 1)
  assert.deepEqual(tab.writes, [])
  assert.equal(tab.calls.length, 2)
})

await check('Disabling setup aborts its requests and removes its debounce and polling work', async () => {
  const pending = deferred()
  const tab = mountSetup(() => pending.promise)
  tab.disable()
  assert.equal(tab.calls[0].signal.aborted, true)
  pending.resolve(Response.json(saved))
  await tab.advance(10_000)
  await tab.focus()
  assert.equal(tab.render().setup, null)
  assert.equal(tab.calls.length, 1)
})

console.log(`Room setup: ${groups} test groups passed (SQL text, mocked route and hook).`)
