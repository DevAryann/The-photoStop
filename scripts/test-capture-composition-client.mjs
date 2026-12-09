import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { setImmediate } from 'node:timers/promises'
import { runInNewContext } from 'node:vm'
import * as react from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import * as jsxRuntime from 'react/jsx-runtime'
import ts from 'typescript'
import { captureGalleryMetadata } from './lib/capture-gallery-fixtures.mjs'

const { createElement, Fragment, useCallback, useId, useRef } = react

function compileSource(path) {
  const source = readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
    },
    fileName: path,
  })
  return (mocks = {}, globals = {}) => {
    const compiledModule = { exports: {} }
    runInNewContext(outputText, {
      module: compiledModule, exports: compiledModule.exports,
      require(name) {
        assert.ok(Object.hasOwn(mocks, name), `Missing isolated dependency: ${name}`)
        return mocks[name]
      },
      AbortController, SyntaxError, ...globals,
    }, { filename: path })
    return compiledModule.exports
  }
}

const photoFilters = compileSource('src/lib/photo-filters.ts')()
const finalization = compileSource('src/lib/photo-strip-finalization.ts')({ '@/lib/photo-filters': photoFilters })
const loadRoomSetup = compileSource('src/lib/room-setup.ts')
const roomSetup = loadRoomSetup()
const composition = compileSource('src/lib/capture-composition.ts')({
  '@/lib/capture-session': compileSource('src/lib/capture-session.ts')(),
  '@/lib/photo-strip-finalization': finalization,
  '@/lib/room-setup': roomSetup,
  '@/lib/webrtc-signaling': compileSource('src/lib/webrtc-signaling.ts')(),
})
const loadHelpers = compileSource('src/lib/capture-composition-client.ts')
const helperMocks = { '@/lib/capture-composition': composition, '@/lib/photo-strip-finalization': finalization }
const helpers = loadHelpers({ ...helperMocks, '@/lib/room-setup': roomSetup })
const loadHook = compileSource('src/hooks/use-capture-composition.ts')
const loadPanel = compileSource('src/components/gallery/composition-draft.tsx')
const loadGalleryClient = compileSource('src/components/gallery/capture-gallery-client.tsx')
const loadDecorateStep = compileSource('src/components/wizard/steps/decorate-step.tsx')
const loadDoneStep = compileSource('src/components/wizard/steps/done-step.tsx')

const roomCode = 'MOON-47'
const sessionId = 'aabbccdd-1234-4234-8234-aabbccddeeff'
const otherSessionId = 'ddeeccbb-4321-4321-8321-ffeeddccbbaa'
const expiresAt = '2026-11-15T10:30:00.000Z'
const deadline = Date.parse(expiresAt)
const endpoint = `/api/rooms/${roomCode}/capture-session/composition`
const storageKey = `photobooth:setup:${roomCode}`
const defaults = { backgroundColor: '#ffffff', stripStyle: 'plain', photoFilter: 'original', caption: '' }
const defaultSetup = { boothId: 'classic', sizeId: '4cut', frameId: 'white' }
const defaultSelection = Array.from({ length: 4 }, (_, slot) => ({ moment: slot + 1, position: 'A', slot }))
const selectedPhotos = [
  { moment: 6, position: 'B', slot: 1 }, { moment: 2, position: 'A', slot: 0 }, ...defaultSelection.slice(2),
]
const stickers = Object.freeze([
  Object.freeze({ id: '11111111-0000-4000-8000-000000000001', emoji: '🌸', slot: 7 }),
  Object.freeze({ id: '22222222-0000-4000-8000-000000000002', emoji: '⭐', slot: 0 }),
])
const heartSticker = { id: '33333333-0000-4000-8000-000000000003', emoji: '❤️', slot: 1 }
const savedConfig = { ...defaults, stripStyle: 'polaroid', caption: 'Together 😊\nNov 15', stickers }
const firstSetup = { boothId: 'birthday', sizeId: 'polaroid', frameId: 'blue' }
const v2Config = { ...savedConfig, ...firstSetup, backgroundColor: '#9cc4f5', schemaVersion: 2, selectedPhotos }
const saved = (revision = 0, config = null, lockedAt = null) => ({ status: 'ready', sessionId, expiresAt, revision, config, lockedAt })
const failure = (status, code, detail = {}) => Response.json({ error: 'Server message', code, ...detail }, { status })
const parse = (status, body, expectedRevision) => helpers.parseCaptureCompositionReply(status, body, sessionId, deadline, expectedRevision)

function localHelpers(getItem, pathname = `/room/${roomCode}/gallery`) {
  const window = { location: { pathname }, sessionStorage: { getItem } }
  return loadHelpers({ ...helperMocks, '@/lib/room-setup': loadRoomSetup({}, { window }) }, { window })
}

// Follow the existing VM hook tests: drive React state/effect slots, a fake
// timer and an injected fetch. This never launches a browser or HTTP server.
function mountDraft(handleRequest, { now = deadline - 60_000, roomState = 'active', compositionHelpers = helpers,
  isHost = false, watchForLock = false } = {}) {
  const slots = []
  const effects = []
  const timers = new Map()
  const listeners = new Map()
  const calls = []
  let cursor = 0
  let timerId = 0
  let timerNow = 0
  let accessLosses = 0
  const depsChanged = (index, deps) => !slots[index] || deps.some((value, i) => !Object.is(value, slots[index].deps[i]))
  const react = {
    useState(initial) {
      const index = cursor++
      slots[index] ??= { value: initial }
      const slot = slots[index]
      return [slot.value, (next) => { slot.value = typeof next === 'function' ? next(slot.value) : next }]
    },
    useRef(initial) {
      slots[cursor] ??= { current: initial }
      return slots[cursor++]
    },
    useCallback(callback, deps) {
      const index = cursor++
      if (depsChanged(index, deps)) slots[index] = { deps, callback }
      return slots[index].callback
    },
    useEffect(effect, deps) {
      const index = cursor++
      if (!depsChanged(index, deps)) return
      const previous = slots[index]
      const slot = slots[index] = { deps }
      effects.push(() => { previous?.cleanup?.(); slot.cleanup = effect() })
    },
  }
  const { useCaptureComposition: renderMockedHook } = loadHook({
    react, '@/lib/capture-composition-client': compositionHelpers, '@/lib/capture-gallery': { GALLERY_POLL_INTERVAL_MS: 10_000 },
  }, {
    Date: class extends Date { static now() { assert.fail('Do not read the device wall clock') } },
    document: { visibilityState: 'visible' },
    window: {
      setTimeout(callback, delay) { timers.set(++timerId, { callback, at: timerNow + delay }); return timerId },
      clearTimeout(id) { timers.delete(id) },
      addEventListener(type, callback) { listeners.set(type, callback) },
      removeEventListener(type) { listeners.delete(type) },
    },
    fetch: async (url, init) => {
      const call = { url, init, method: init.method ?? 'GET', body: init.body && JSON.parse(init.body) }
      calls.push(call)
      return handleRequest(call)
    },
  })
  const props = { roomCode, sessionId, expiresAt, nowMs: now, roomState, isHost, watchForLock,
    getServerNow: () => now, onAccessLost: () => { accessLosses++ } }
  function render(overrides) {
    Object.assign(props, overrides)
    cursor = 0
    const view = renderMockedHook(props)
    for (const effect of effects.splice(0)) effect()
    return view
  }
  function advance(ms) {
    now += ms
    timerNow += ms
    for (const [id, timer] of [...timers]) {
      if (timer.at <= timerNow && timers.delete(id)) timer.callback()
    }
  }
  render()
  return {
    calls, timers, render, advance, focus() { listeners.get('focus')?.() },
    setServerNow(next) { now = next },
    get accessLosses() { return accessLosses },
    async load() { advance(0); await setImmediate(); return render() },
    unmount() { for (const slot of slots) slot.cleanup?.() },
  }
}

let passed = 0
async function check(name, run) {
  await run()
  passed += 1
  console.log(`PASS ${name}`)
}

await check('A new draft suggests four picks; v1 drafts normalize to those picks without changing stored settings', () => {
  const draft = helpers.createCaptureCompositionDraft({ revision: 0, config: null })
  assert.deepEqual(structuredClone(draft.config), { ...defaults, selectedPhotos: defaultSelection, stickers: [] })
  assert.equal(draft.confirmed, false)
  assert.equal(helpers.isCaptureCompositionDirty(draft), true)
  assert.deepEqual(structuredClone(helpers.buildCaptureCompositionBody(sessionId, draft)), {
    expectedRevision: 0, config: { ...defaults, ...defaultSetup, stickers: [], schemaVersion: 2, selectedPhotos: defaultSelection },
  })
  const legacy = helpers.createCaptureCompositionDraft({ revision: 2, config: savedConfig })
  assert.deepEqual(structuredClone(legacy.config.selectedPhotos), defaultSelection)
  assert.deepEqual(structuredClone(legacy.config.stickers), stickers)
  assert.equal(legacy.confirmed, true)
  assert.equal(helpers.isCaptureCompositionDirty(legacy), false)
  const acknowledged = helpers.createCaptureCompositionDraft({ revision: 1, config: v2Config })
  for (const [field, value] of Object.entries({
    boothId: 'vintage', sizeId: '4cut', frameId: 'slate', backgroundColor: '#fde8e8',
    stripStyle: 'retro', photoFilter: 'warm', caption: 'A photo',
  })) {
    const edited = { ...acknowledged, config: { ...acknowledged.config, [field]: value } }
    assert.equal(helpers.isCaptureCompositionDirty(edited), true)
    assert.equal(helpers.isCaptureCompositionDirty({ ...edited, config: { ...edited.config, [field]: v2Config[field] } }), false)
  }
})

await check('New and v1 saves seed from the current room snapshot and omit its per-device effects', () => {
  const setup = { ...firstSetup, backgroundId: 'lilac', filterId: 'mono', stage: 'camera', backgroundColor: 'url(private)' }
  const client = localHelpers((key) => {
    assert.equal(key, storageKey)
    return JSON.stringify(setup)
  }, `/room/%4DOON-47/gallery/`)
  for (const [revision, config] of [[0, null], [3, savedConfig]]) {
    const draft = client.createCaptureCompositionDraft({ revision, config })
    const body = client.buildCaptureCompositionBody(sessionId, draft)
    assert.deepEqual(structuredClone(body), { expectedRevision: revision, config: {
      ...(config ?? { ...defaults, stickers: [] }), ...firstSetup,
      backgroundColor: '#9cc4f5', schemaVersion: 2, selectedPhotos: defaultSelection,
    } })
  }
})

await check('Invalid or inaccessible setup falls back to safe IDs; valid saved choices never need storage', () => {
  const draft = helpers.createCaptureCompositionDraft({ revision: 0, config: null })
  for (const read of [() => null, () => '{', () => { throw new Error('Storage disabled') }, () => JSON.stringify({
    boothId: 'url(private)', sizeId: ['polaroid'], frameId: '__proto__',
  })]) {
    const client = localHelpers(read)
    const config = client.buildCaptureCompositionBody(sessionId, {
      ...draft, config: { ...draft.config, boothId: {}, sizeId: 4, frameId: 'custom', backgroundColor: 'url(private)' },
    }).config
    assert.deepEqual(structuredClone(config), { ...defaults, ...defaultSetup, schemaVersion: 2, selectedPhotos: defaultSelection, stickers: [] })
  }

  let storageReads = 0
  const client = localHelpers(() => { storageReads++; return JSON.stringify(defaultSetup) })
  const savedDraft = client.createCaptureCompositionDraft({ revision: 4, config: v2Config })
  assert.deepEqual(structuredClone(client.buildCaptureCompositionBody(sessionId, savedDraft).config), v2Config)
  const legacyEdit = { ...savedDraft, config: { ...savedDraft.config, backgroundColor: '#000000' } }
  assert.deepEqual(structuredClone(client.buildCaptureCompositionBody(sessionId, legacyEdit).config), {
    ...v2Config, frameId: 'black', backgroundColor: '#17171c',
  })
  assert.equal(storageReads, 0)
  const partial = { ...draft, config: { ...draft.config, frameId: 'slate' } }
  const { frameId, sizeId, backgroundColor } = client.buildCaptureCompositionBody(sessionId, partial).config
  assert.deepEqual({ frameId, sizeId, backgroundColor }, { frameId: 'slate', sizeId: '4cut', backgroundColor: '#6b7280' })
  assert.equal(storageReads, 1)
})

await check('Selection detects toggles, reorder and replacement without depending on object identity', () => {
  const draft = helpers.createCaptureCompositionDraft({ revision: 5, config: v2Config })
  const dirtyWith = (selection) => helpers.isCaptureCompositionDirty({ ...draft, config: { ...draft.config, selectedPhotos: selection } })
  assert.equal(dirtyWith(structuredClone(selectedPhotos)), false)
  assert.equal(dirtyWith(selectedPhotos.slice(1)), true)
  assert.equal(dirtyWith([...selectedPhotos].reverse()), true)
  assert.equal(dirtyWith([{ ...selectedPhotos[0], slot: 0 }, { ...selectedPhotos[1], slot: 1 }, ...selectedPhotos.slice(2)]), true)
  assert.equal(dirtyWith([{ ...selectedPhotos[0], position: 'A' }, ...selectedPhotos.slice(1)]), true)
})

await check('Sticker edits compare anchors and contents against the saved baseline', () => {
  const draft = helpers.createCaptureCompositionDraft({ revision: 5, config: v2Config })
  const dirtyWith = (next) => helpers.isCaptureCompositionDirty({ ...draft, config: { ...draft.config, stickers: next } })
  assert.equal(dirtyWith(structuredClone(stickers).reverse()), false)
  for (const edited of [[...stickers, heartSticker], stickers.slice(1), [],
    [{ ...stickers[0], slot: 6 }, stickers[1]], [{ ...stickers[0], emoji: '😊' }, stickers[1]],
    [{ ...stickers[0], id: heartSticker.id }, stickers[1]],
  ]) assert.equal(dirtyWith(edited), true)
})

await check('Save projects only allowed fields, preserving the selected slot values and legacy settings', () => {
  const draft = helpers.createCaptureCompositionDraft({ revision: 5, config: v2Config })
  assert.equal(draft.confirmed, true)
  const config = { ...draft.config, caption: 'Edit', stickers: [{ ...heartSticker, url: 'private' }], unexpected: true,
    backgroundColor: 'url(https://example.invalid/private)', backgroundId: 'blush', filterId: 'vivid',
    selectedPhotos: [{ ...selectedPhotos[0], url: 'private', attemptId: 'private' }, ...selectedPhotos.slice(1)], textColor: 'pink' }
  const body = helpers.buildCaptureCompositionBody(sessionId, { ...draft, config, lockedAt: 'ignored' })
  assert.deepEqual(structuredClone(body), { expectedRevision: 5, config: { ...v2Config, caption: 'Edit', stickers: [heartSticker] } })
  assert.equal(composition.isCaptureCompositionConfig(body.config), true)
  const invalidEffects = { ...draft, config: { ...draft.config, stripStyle: {}, photoFilter: 'url(private)' } }
  assert.deepEqual(structuredClone(helpers.buildCaptureCompositionBody(sessionId, invalidEffects).config), {
    ...v2Config, stripStyle: 'plain', photoFilter: 'original',
  })
})

await check('Only validated ready records for the current session and deadline can load or acknowledge a save', () => {
  assert.equal(parse(200, saved()).status, 'ready')
  assert.equal(parse(200, saved(1, v2Config), 0).status, 'ready')
  assert.equal(parse(200, saved(1, savedConfig), 0).status, 'unavailable')
  const locked = saved(2, savedConfig, '2026-11-15T10:29:00.000Z')
  assert.equal(parse(200, locked).locked, true)
  assert.equal(helpers.parseCaptureCompositionReply(200, locked, sessionId.toUpperCase(), deadline).status, 'ready')
  for (const invalid of [null, [], {}, { ...saved(), sessionId: otherSessionId }, { ...saved(), expiresAt: '2026-11-15T10:31:00Z' },
    { ...saved(), expiresAt: 'bad' }, { ...saved(), status: 'not_ready' }, saved(0, savedConfig), saved(2, null),
    saved(1, savedConfig, 'bad'), saved(2, { ...savedConfig, theme: 'retro' }), { ...saved(), extra: true },
    saved(1, { ...v2Config, boothId: null }), saved(1, { ...v2Config, sizeId: 'poster' }), saved(1, { ...v2Config, backgroundColor: '#ffffff' }),
  ]) {
    assert.equal(parse(200, invalid).status, 'unavailable')
  }
  assert.equal(parse(200, saved(2, v2Config), 0).status, 'unavailable')
  assert.equal(parse(201, saved()).status, 'unavailable')
})

await check('Conflicts require a different, coherent revision and config and are allowed only on PUT', () => {
  const conflict = { error: 'Changed', code: 'revision_conflict', revision: 2, config: v2Config }
  assert.deepEqual(structuredClone(parse(409, conflict, 1)), { status: 'conflict', draft: { revision: 2, config: v2Config } })
  assert.equal(parse(409, { ...conflict, config: savedConfig }, 1).status, 'conflict')
  assert.equal(parse(409, { ...conflict, revision: 0, config: null }, 1).status, 'conflict')
  for (const [status, body, expectedRevision] of [
    [409, conflict], [400, conflict, 1], [409, conflict, 2], [409, { ...conflict, config: null }, 1],
    [409, { ...conflict, revision: 0 }, 1], [409, { ...conflict, revision: 2_147_483_648 }, 1],
    [409, { ...conflict, config: { ...savedConfig, photoFilter: 'other' } }, 1],
    [409, { ...conflict, config: { ...v2Config, frameId: 'mint' } }, 1],
  ]) assert.equal(parse(status, body, expectedRevision).status, 'unavailable')
})

await check('Finalize parses a locked acknowledgement at the same revision and deadline', () => {
  const lockedAt = '2026-11-15T10:29:00Z'
  const body = saved(5, v2Config, lockedAt)
  const parseFinalize = (status, reply) => helpers.parseFinalizeCaptureCompositionReply(status, reply, sessionId, deadline, 5)
  assert.deepEqual(structuredClone(parseFinalize(200, body)), {
    status: 'ready', draft: { revision: 5, config: v2Config }, locked: true, lockedAt,
  })
  assert.equal(parseFinalize(200, saved(5, savedConfig, lockedAt)).status, 'ready')
  for (const changes of [{ revision: 6 }, { lockedAt: null }, { lockedAt: expiresAt }, { config: null },
    { sessionId: otherSessionId }, { expiresAt: '2026-11-16T00:00:00Z' }, { status: 'revision_conflict' }, { url: 'private' }]) {
    assert.equal(parseFinalize(200, { ...body, ...changes }).status, 'unavailable')
  }
  for (const [status, code, expected] of [[403, 'host_required', 'host_required'], [409, 'revision_conflict', 'revision_conflict'],
    [409, 'session_changed', 'session_changed'], [400, 'invalid_render_config', 'invalid_render_config'],
    [401, '', 'room_access_denied'], [503, '', 'retryable'], [400, 'host_required', 'unavailable']]) {
    assert.equal(parseFinalize(status, { code, error: 'Failure' }).status, expected)
  }
})

await check('Caption validation matches the route’s UTF-16 limit and handles invalid Unicode', () => {
  for (const caption of ['', 'é'.repeat(80), '😊'.repeat(40), 'Line 1\nLine 2']) {
    assert.equal(helpers.getCompositionCaptionError(caption), null)
  }
  for (const caption of ['é'.repeat(81), '😊'.repeat(41), 'NUL\u0000', '\uD800', '\uDC00']) {
    assert.equal(typeof helpers.getCompositionCaptionError(caption), 'string')
  }
})

await check('Mount reads with the opaque session; only explicit save writes and adopts the server acknowledgement', async () => {
  let record = saved()
  const server = ({ method, body }) => {
    if (method === 'PUT') record = saved(record.revision + 1, { ...body.config, caption: 'Acknowledged' })
    return Response.json(record)
  }
  const client = mountDraft(server)
  const initial = await client.load()
  assert.equal(client.calls[0].url, `${endpoint}?sessionId=${sessionId}`)
  assert.equal(client.calls[0].method, 'GET')
  assert.equal(initial.saved, false)
  assert.equal(initial.canSave, true)
  initial.edit('caption', 'Unacknowledged')
  assert.equal(client.calls.length, 1)
  const edited = client.render()
  assert.equal(edited.canSave, true)
  const inFlight = edited.save()
  void edited.save()
  const saving = client.render()
  assert.equal(saving.status, 'saving')
  assert.equal(saving.canEdit, false)
  assert.equal(saving.canSave, false)
  assert.equal(await inFlight, true)
  assert.equal(client.calls.length, 2)
  const put = client.calls[1]
  assert.equal(put.url, endpoint)
  assert.equal(put.method, 'PUT')
  assert.deepEqual(put.body, { expectedRevision: 0, config: {
    ...defaults, ...defaultSetup, caption: 'Unacknowledged', stickers: [], schemaVersion: 2, selectedPhotos: defaultSelection,
  } })
  assert.deepEqual(structuredClone(put.init.headers), { 'Content-Type': 'application/json' })
  for (const { init } of client.calls) {
    assert.equal(init.credentials, 'same-origin')
    assert.equal(init.cache, 'no-store')
    assert.equal(init.redirect, 'error')
  }
  assert.equal(client.render().saved, true)
  assert.equal(client.render().config.caption, 'Acknowledged')
  assert.equal(client.render().canSave, false)
  client.unmount()
  const reopened = await mountDraft(server).load()
  assert.equal(reopened.config.caption, 'Acknowledged')
  assert.equal(reopened.saved, true)
})

await check('Two clients with different setup share the saved picks, booth, size and frame at the winning revision', async () => {
  let record = saved(1, savedConfig)
  const server = ({ method, body }) => {
    if (method === 'GET') return Response.json(record)
    if (body.expectedRevision !== record.revision) {
      return failure(409, 'revision_conflict', { revision: record.revision, config: record.config })
    }
    record = saved(record.revision + 1, body.config)
    return Response.json(record)
  }
  const partnerSetup = { boothId: 'christmas', sizeId: '4cut', frameId: 'mint' }
  let partnerStorageReads = 0
  const partnerHelpers = localHelpers(() => { partnerStorageReads++; return JSON.stringify(partnerSetup) })
  const a = mountDraft(server, { compositionHelpers: localHelpers(() => JSON.stringify(firstSetup)) })
  const b = mountDraft(server, { compositionHelpers: partnerHelpers })
  const [first, second] = await Promise.all([a.load(), b.load()])
  const partnerSelection = [...defaultSelection.slice(1), { moment: 3, position: 'B', slot: 0 }]
  first.edit('selectedPhotos', selectedPhotos)
  second.edit('selectedPhotos', partnerSelection)
  await a.render().save()
  await b.render().save()
  const conflict = b.render()
  assert.equal(conflict.status, 'conflict')
  assert.deepEqual(structuredClone(conflict.config.selectedPhotos), partnerSelection)
  assert.deepEqual(structuredClone(partnerHelpers.resolveCaptureCompositionSetup(conflict.config, roomCode)), partnerSetup)
  assert.equal(b.calls[1].body.config.frameId, partnerSetup.frameId)
  assert.equal(conflict.canSave, false)
  await conflict.save()
  assert.equal(record.revision, 2)
  conflict.loadLatest()
  assert.equal(b.calls.length, 2)
  const latest = b.render()
  assert.equal(latest.saved, true)
  assert.equal(latest.config.caption, savedConfig.caption)
  assert.deepEqual(structuredClone(latest.config.selectedPhotos), selectedPhotos)
  const storageReadsBeforeLatest = partnerStorageReads
  assert.deepEqual(structuredClone(partnerHelpers.resolveCaptureCompositionSetup(latest.config, roomCode)), firstSetup)
  const reopened = await mountDraft(server, { compositionHelpers: partnerHelpers }).load()
  assert.deepEqual(structuredClone(partnerHelpers.resolveCaptureCompositionSetup(reopened.config, roomCode)), firstSetup)
  assert.equal(reopened.config.backgroundColor, '#9cc4f5')
  assert.deepEqual(structuredClone(reopened.config.selectedPhotos), selectedPhotos)
  latest.edit('selectedPhotos', partnerSelection)
  await b.render().save()
  assert.equal(b.calls[2].body.expectedRevision, 2)
  assert.deepEqual(b.calls[2].body.config.stickers, stickers)
  assert.equal(record.revision, 3)
  assert.deepEqual(record.config, { ...v2Config, selectedPhotos: partnerSelection })
  assert.equal(partnerStorageReads, storageReadsBeforeLatest)
})

await check('Filter-only saves preserve the four choices and the losing participant can load the winner', async () => {
  for (const photoFilter of photoFilters.LEGACY_PHOTO_FILTER_IDS) {
    const config = { ...v2Config, photoFilter }
    const legacy = parse(200, saved(4, config))
    const draft = helpers.createCaptureCompositionDraft(legacy.draft)
    assert.equal(draft.config.photoFilter, photoFilter)
    assert.equal(helpers.buildCaptureCompositionBody(sessionId, draft).config.photoFilter, photoFilter)
  }

  let record = saved(4, { ...v2Config, photoFilter: 'warm' })
  const server = ({ method, body }) => {
    if (method === 'GET') return Response.json(record)
    if (body.expectedRevision !== record.revision) {
      return failure(409, 'revision_conflict', { revision: record.revision, config: record.config })
    }
    record = saved(record.revision + 1, body.config)
    return Response.json(record)
  }
  const a = mountDraft(server)
  const b = mountDraft(server)
  const [first, second] = await Promise.all([a.load(), b.load()])
  assert.equal(first.config.photoFilter, 'warm')
  assert.equal(first.canSave, false)
  first.edit('photoFilter', 'tower')
  second.edit('photoFilter', 'peach')
  await a.render().save()
  await b.render().save()
  const winningConfig = { ...v2Config, photoFilter: 'tower' }
  assert.deepEqual(a.calls[1].body, { expectedRevision: 4, config: winningConfig })
  assert.equal(a.render().saved, true)
  const conflict = b.render()
  assert.equal(conflict.status, 'conflict')
  assert.equal(conflict.config.photoFilter, 'peach')
  assert.equal(conflict.canSave, false)
  conflict.loadLatest()
  assert.equal(b.render().config.photoFilter, 'tower')
  assert.equal(b.render().canSave, false)
  assert.equal(b.calls.length, 2)
  assert.equal((await mountDraft(server).load()).config.photoFilter, 'tower')
})

await check('Sticker-only changes enable save, and both participants can load the acknowledged stickers and caption', async () => {
  let record = saved(4, v2Config)
  const server = ({ method, body }) => {
    if (method === 'GET') return Response.json(record)
    if (body.expectedRevision !== record.revision) {
      return failure(409, 'revision_conflict', { revision: record.revision, config: record.config })
    }
    assert.equal(composition.isCaptureCompositionConfig(body.config), true)
    record = saved(record.revision + 1, body.config)
    return Response.json(record)
  }
  const a = mountDraft(server)
  const b = mountDraft(server)
  const [first, second] = await Promise.all([a.load(), b.load()])
  assert.equal(first.canSave, false)
  first.edit('stickers', [...stickers, heartSticker])
  assert.equal(a.render().canSave, true)
  const caption = '😊'.repeat(40)
  a.render().edit('caption', caption)
  second.edit('stickers', stickers.slice(1))
  assert.equal(b.render().canSave, true)

  assert.equal(await a.render().save(), true)
  const decorated = { ...v2Config, stickers: [...stickers, heartSticker], caption }
  assert.deepEqual(a.calls[1].body, { expectedRevision: 4, config: decorated })
  assert.equal(a.render().saved, true)
  assert.equal(a.render().canSave, false)
  assert.notEqual(await b.render().save(), true)
  const conflict = b.render()
  assert.equal(conflict.status, 'conflict')
  assert.deepEqual(structuredClone(conflict.config.stickers), stickers.slice(1))
  assert.equal(conflict.canSave, false)
  conflict.loadLatest()
  const latest = b.render()
  assert.deepEqual(structuredClone(latest.config.stickers), decorated.stickers)
  assert.equal(latest.config.caption, caption)
  assert.equal(latest.saved, true)
  assert.equal(b.calls.length, 2)

  latest.edit('stickers', stickers)
  assert.equal(await b.render().save(), true)
  assert.deepEqual(b.calls[2].body, { expectedRevision: 5, config: { ...decorated, stickers } })
  a.unmount()
  const reopened = await mountDraft(server).load()
  assert.deepEqual(structuredClone(reopened.config.stickers), stickers)
  assert.equal(reopened.config.caption, caption)
  assert.equal(reopened.saved, true)
})

await check('Lost connections and 503s retain unsaved edits and repeat the same expected revision only on retry', async () => {
  let attempts = 0
  const client = mountDraft(({ method, body }) => {
    if (method === 'GET') return Response.json(saved(4, savedConfig))
    attempts++
    if (attempts === 1) throw new TypeError('Network error')
    if (attempts === 2) return failure(503, 'composition_unavailable')
    if (attempts === 3) return { status: 200, json: async () => { throw new TypeError('Interrupted response body') } }
    return Response.json(saved(5, body.config))
  })
  const initial = await client.load()
  initial.edit('backgroundColor', '#d4f1f0')
  for (let retry = 1; retry <= 3; retry++) {
    await client.render().save()
    await setImmediate()
    const failed = client.render()
    assert.equal(failed.status, 'retryable')
    assert.equal(failed.config.backgroundColor, '#d4f1f0')
    assert.equal(failed.saved, false)
    assert.equal(failed.canSave, true)
    assert.equal(attempts, retry)
  }
  await client.render().save()
  assert.equal(client.render().saved, true)
  assert.equal(client.render().config.frameId, 'mint')
  assert.equal(client.render().config.backgroundColor, '#a9e2c8')
  for (const { body } of client.calls.slice(1)) assert.equal(body.expectedRevision, 4)
})

await check('Invalid settings retain edits, while an invalid caption blocks requests locally', async () => {
  const client = mountDraft(({ method }) => method === 'GET' ? Response.json(saved()) : failure(400, 'invalid_render_config'))
  const initial = await client.load()
  initial.edit('caption', '\uD800')
  const invalid = client.render()
  assert.equal(invalid.canSave, false)
  assert.ok(invalid.captionError)
  await invalid.save()
  assert.equal(client.calls.length, 1)
  invalid.edit('caption', 'Keep this')
  await client.render().save()
  const rejected = client.render()
  assert.equal(rejected.status, 'invalid_render_config')
  assert.equal(rejected.config.caption, 'Keep this')
  assert.equal(rejected.canEdit, true)
  assert.equal(rejected.saved, false)
  rejected.edit('caption', 'Try this')
  assert.equal(client.render().status, 'ready')
})

await check('Lock and lifecycle failures make the panel read-only; ended rooms can still load', async () => {
  const roomEnded = mountDraft(() => Response.json(saved(1, savedConfig)), { roomState: 'ended' })
  const view = await roomEnded.load()
  assert.equal(view.config.caption, savedConfig.caption)
  assert.equal(view.canEdit, false)
  const locked = await mountDraft(() => Response.json(saved(1, savedConfig, '2026-11-15T10:29:00Z'))).load()
  assert.equal(locked.status, 'composition_locked')
  assert.equal(locked.canEdit, false)
  for (const code of ['composition_locked', 'composition_not_ready', 'session_changed']) {
    const client = mountDraft(({ method }) => method === 'GET' ? Response.json(saved()) : failure(409, code))
    const initial = await client.load()
    initial.edit('caption', 'Keep this')
    const waiting = client.render({ roomState: 'waiting' })
    assert.equal(waiting.canSave, false)
    await waiting.save()
    assert.equal(client.calls.length, 1)
    await client.render({ roomState: 'active' }).save()
    const rejected = client.render()
    assert.equal(rejected.status, code)
    assert.equal(rejected.canEdit, false)
    assert.equal(rejected.config.caption, 'Keep this')
  }
})

await check('Host lock uses the saved revision, requires a fresh review after conflict, and safely retries a lost reply', async () => {
  let serverRevision = 4
  let wrote = 0
  const lockedAt = '2026-11-15T10:29:00Z'
  const updated = { ...v2Config, caption: 'Reviewed again' }
  const host = mountDraft(({ method, body }) => {
    if (method === 'GET') return Response.json(saved(serverRevision, serverRevision === 4 ? v2Config : updated))
    assert.equal(method, 'POST')
    if (body.expectedRevision !== serverRevision) return failure(409, 'revision_conflict')
    if (++wrote === 1) return failure(503, 'composition_unavailable')
    return Response.json(saved(serverRevision, updated, lockedAt))
  }, { isHost: true })

  const initial = await host.load()
  assert.equal(initial.canFinalize, true)
  initial.edit('caption', 'Unacknowledged')
  const dirty = host.render()
  assert.equal(dirty.canFinalize, false)
  await dirty.finalize()
  assert.equal(host.calls.length, 1)
  dirty.edit('caption', v2Config.caption)
  serverRevision = 5
  const request = host.render().finalize()
  assert.equal(host.render().status, 'finalizing')
  await request
  const stale = host.render()
  assert.equal(stale.status, 'revision_conflict')
  assert.equal(stale.canFinalize, false)
  assert.equal(stale.config.caption, v2Config.caption)
  await stale.loadLatest()
  const latest = host.render()
  assert.equal(latest.config.caption, updated.caption)
  await latest.finalize()
  assert.equal(host.render().status, 'retryable')
  await host.render().finalize()
  const locked = host.render()
  assert.equal(locked.status, 'composition_locked')
  assert.equal(locked.canEdit, false)
  assert.equal(locked.canFinalize, false)
  assert.equal(locked.lockedAt, lockedAt)
  assert.deepEqual(host.calls.map(({ method, body }) => [method, body]), [
    ['GET', undefined], ['POST', { expectedRevision: 4 }], ['GET', undefined],
    ['POST', { expectedRevision: 5 }], ['POST', { expectedRevision: 5 }],
  ])
  for (const call of host.calls.filter(({ method }) => method === 'POST')) {
    assert.equal(call.url, `${endpoint}/finalize`)
    assert.equal(call.init.cache, 'no-store')
    assert.equal(call.init.credentials, 'same-origin')
  }
  host.unmount()
})

await check('Guest observes locking on the ten-second cadence or focus without replacing unsaved edits', async () => {
  const lockedAt = '2026-11-15T10:29:00Z'
  const finalConfig = { ...v2Config, caption: 'Host’s final version' }
  let record = saved(4, v2Config)
  const guest = mountDraft(() => Response.json(record), { watchForLock: true })
  const draft = await guest.load()
  assert.equal(draft.canFinalize, false)
  await draft.finalize()
  draft.edit('caption', 'Guest working copy')
  record = saved(5, finalConfig)
  guest.advance(9_999)
  assert.equal(guest.calls.length, 1)
  guest.advance(1)
  await setImmediate()
  assert.equal(guest.calls.length, 2)
  assert.equal(guest.render().config.caption, 'Guest working copy')
  assert.equal(guest.render().savedConfig.caption, v2Config.caption)
  record = saved(5, finalConfig, lockedAt)
  guest.focus()
  await setImmediate()
  const readonly = guest.render()
  assert.equal(readonly.status, 'composition_locked')
  assert.equal(readonly.lockedAt, lockedAt)
  assert.equal(readonly.config.caption, 'Guest working copy')
  assert.equal(readonly.canEdit, false)
  assert.equal(readonly.canSave, false)
  guest.advance(10_000)
  guest.focus()
  assert.deepEqual(guest.calls.map(({ method }) => method), ['GET', 'GET', 'GET'])
  guest.unmount()

  const done = mountDraft(() => Response.json(record), { watchForLock: true })
  assert.equal((await done.load()).savedConfig.caption, finalConfig.caption)
  done.unmount()
})

await check('A 401 clears the draft and stops composition and gallery access on load or save', async () => {
  const denied = mountDraft(() => failure(401, 'room_access_denied'))
  assert.equal((await denied.load()).status, 'room_access_denied')
  assert.equal(denied.accessLosses, 1)
  const revoked = mountDraft(({ method }) => method === 'GET' ? Response.json(saved(1, savedConfig)) : failure(401, 'room_access_denied'))
  const initial = await revoked.load()
  initial.edit('caption', 'Unsaved')
  const { save } = revoked.render()
  await save()
  assert.equal(revoked.accessLosses, 1)
  assert.equal(revoked.render().config, null)
  assert.equal(revoked.render().canSave, false)
  await save() // Even a stale event handler cannot restart requests.
  assert.equal(revoked.calls.length, 2)
})

await check('Expiry uses the current gallery clock even before a render, and aborts pending work at the deadline', async () => {
  const client = mountDraft(() => Response.json(saved()), { now: deadline - 5 })
  const initial = await client.load()
  initial.edit('caption', 'Past the deadline')
  const beforeExpiry = client.render()
  assert.equal(beforeExpiry.canSave, true)
  client.setServerNow(deadline)
  await beforeExpiry.save()
  assert.equal(client.calls.length, 1)
  const expired = client.render({ nowMs: deadline })
  assert.equal(expired.status, 'expired')
  assert.equal(expired.canSave, false)
  assert.equal(expired.config, null)
  client.advance(0)
  assert.equal(client.accessLosses, 1)

  let respond
  const pending = mountDraft(() => new Promise((resolve) => { respond = resolve }), { now: deadline - 5 })
  pending.advance(0)
  pending.advance(5)
  assert.equal(pending.accessLosses, 1)
  assert.equal(pending.calls[0].init.signal.aborted, true)
  respond(Response.json(saved(1, savedConfig)))
  await setImmediate()
  assert.equal(pending.render({ nowMs: deadline }).config, null)
})

await check('Load failures can be retried explicitly; malformed JSON is unavailable; unmount aborts requests', async () => {
  const retrying = mountDraft(() => retrying.calls.length === 1 ? failure(503, 'composition_unavailable') : Response.json(saved()))
  const failed = await retrying.load()
  assert.equal(failed.status, 'retryable')
  await failed.retryLoad()
  assert.equal(retrying.render().status, 'ready')
  const malformed = await mountDraft(() => new Response('not JSON')).load()
  assert.equal(malformed.status, 'unavailable')
  assert.equal(malformed.canSave, false)

  let respond
  const pending = mountDraft(() => new Promise((resolve) => { respond = resolve }))
  pending.advance(0)
  pending.unmount()
  assert.equal(pending.calls[0].init.signal.aborted, true)
  assert.equal(pending.timers.size, 0)
  respond(Response.json(saved(1, savedConfig)))
  await setImmediate()
  assert.equal(pending.render().config, null)
})

await check('Static markup labels the editors, announces conflicts, and links rejected settings to the fields', () => {
  function panel(state) {
    const { CompositionDraft } = loadPanel({
      react: { useId, useRef }, 'react/jsx-runtime': jsxRuntime,
      '@/hooks/use-capture-composition': { useCaptureComposition: () => ({ config: defaults, ...state }) },
      '@/lib/photo-strip-finalization': finalization, '@/lib/photo-filters': photoFilters, './composition-draft.module.css': {},
      './composition-strip-preview': { CompositionStripPreview: () => null },
    })
    return renderToStaticMarkup(createElement(CompositionDraft, { roomState: 'active' }))
  }
  const conflict = panel({ status: 'conflict', loadLatest() {} })
  assert.match(conflict, /aria-live="polite"[^>]*><strong>Conflict<\/strong>/)
  assert.match(conflict, /Your changes weren’t saved/)
  assert.match(conflict, /<button[^>]+>Load latest draft<\/button>/)
  assert.match(conflict, /<button type="submit" disabled="">Save<\/button>/)
  const invalid = panel({ status: 'invalid_render_config', canEdit: true, canSave: true })
  for (const label of ['Background color', 'Strip style', 'Photo filter', 'Caption']) assert.ok(invalid.includes(label))
  assert.match(invalid, /<option value="tower">Tower Glow<\/option>/)
  assert.match(invalid, /<option value="warm">Warm<\/option>/)
  const id = invalid.match(/id="([^"]+-settings-error)" role="alert"/)?.[1]
  assert.ok(id)
  assert.equal([...invalid.matchAll(/aria-describedby="([^"]+)"/g)].filter((match) => match[1].split(' ').includes(id)).length, 4)
  assert.match(invalid, /maxLength="80"/i)
})

await check('Decorate offers five stickers, fills and frees fixed slots, and validates the caption before save', async () => {
  const client = mountDraft(({ method, body }) => method === 'GET'
    ? Response.json(saved(4, v2Config)) : Response.json(saved(5, body.config)))
  await client.load()
  const rendererMocks = { ...helperMocks, '@/lib/photo-filters': photoFilters, '@/lib/room-setup': roomSetup }
  const renderer = compileSource('src/lib/strip-renderer.ts')(rendererMocks)
  const preview = compileSource('src/components/gallery/composition-strip-preview.tsx')({
    react, 'react/jsx-runtime': jsxRuntime,
    '@/lib/capture-gallery': {},
    '@/lib/capture-strip-preview': compileSource('src/lib/capture-strip-preview.ts')({
      ...rendererMocks, '@/lib/strip-renderer': renderer,
    }),
    './composition-strip-preview.module.css': {},
  })
  let tab = 'Stickers'
  let uuidCalls = 0
  const { DecorateStep } = loadDecorateStep({
    react: { useState: () => [tab, (value) => { tab = value }], useRef: () => ({ current: null }) },
    'next/link': ({ href, children }) => createElement('a', { href }, children),
    'react/jsx-runtime': jsxRuntime, '@/components/gallery/composition-strip-preview': preview,
    '@/hooks/use-capture-composition': { useCaptureComposition: () => client.render() },
    '@/lib/capture-composition': composition, '@/lib/capture-composition-client': helpers,
    '@/lib/photo-strip-finalization': finalization,
    '../wizard-shell': { WizardShell: ({ children }) => children },
    './style-step.module.css': {}, './decorate-step.module.css': {},
  }, { crypto: { randomUUID: () => `cccccccc-0000-4000-8000-${String(++uuidCalls).padStart(12, '0')}` } })
  const view = () => DecorateStep({ roomCode, entries: {}, gallery: { sessionId, expiresAt, roomState: 'active', photos: [], participants: [] } })
  function elements(type, matches = () => true) {
    const found = []
    function visit(node) {
      if (!react.isValidElement(node)) return
      if (node.type === type && matches(node.props)) found.push(node.props)
      react.Children.forEach(node.props.children, visit)
    }
    visit(view())
    return found
  }
  const button = (label) => elements('button', (props) => props['aria-label'] === label)[0]
  const cta = () => elements('button', (props) => props.type === 'submit')[0]
  const markup = () => renderToStaticMarkup(view())

  assert.match(markup(), /<h1 id="decorate-title">Decorate<\/h1>/)
  assert.match(markup(), /disabled="">Draw<span>Soon<\/span>/)
  assert.equal(elements('button', (props) => props['aria-label']?.startsWith('Add ')).length, 5)
  assert.match(markup(), /href="\/room\/MOON-47\/gallery\?step=done">Finish<\/a>/)

  for (let slot = 1; slot < 7; slot++) button('Add Heart sticker').onClick()
  assert.equal(button('Add Heart sticker')['aria-disabled'], true)
  button('Add Heart sticker').onClick()
  assert.equal(uuidCalls, 6)
  const filled = client.render().config.stickers
  assert.deepEqual(Array.from(filled, ({ slot }) => slot), [7, 0, 1, 2, 3, 4, 5, 6])
  assert.equal(new Set(Array.from(filled, ({ id }) => id)).size, 8)
  assert.equal(cta().disabled, false)
  button('Remove Flower sticker, left center').onClick({ currentTarget: {} })
  assert.equal(client.render().config.stickers.length, 7)
  button('Add Smiley sticker').onClick()
  assert.equal(client.render().config.stickers.at(-1).slot, 7)
  assert.match(markup(), /data-sticker-slot="7"[^>]*>😊<\/span>/)

  elements('button', ({ id }) => id === 'decorate-text-tab')[0].onClick()
  assert.equal(elements('div', ({ id }) => id === 'decorate-text-panel')[0].hidden, false)
  const input = () => elements('textarea')[0]
  assert.equal(input().maxLength, 80)
  input().onChange({ target: { value: '\uD800' } })
  assert.equal(input()['aria-invalid'], true)
  assert.match(markup(), /role="alert">Remove unsupported characters from the caption\./)
  assert.equal(cta().disabled, true)

  input().onChange({ target: { value: 'Our best take ❤️' } })
  assert.match(markup(), /<figcaption[^>]*>Our best take ❤️<\/figcaption>/)
  elements('form')[0].onSubmit({ preventDefault() {} })
  await setImmediate()
  assert.equal(client.calls[1].body.config.caption, 'Our best take ❤️')
  assert.equal(client.calls[1].body.config.stickers.length, 8)
  assert.match(markup(), /<strong>Saved<\/strong>/)
  assert.match(markup(), /href="\/room\/MOON-47\/gallery\?step=done">Finish<\/a>/)
  client.unmount()
})

await check('Only a ready gallery mounts Pick, Style, Decorate, Done or the panel with the snapshot and server clock', () => {
  const nowMs = deadline - 60_000
  const getServerNow = () => nowMs
  const loseAccess = () => {}
  const gallery = { sessionId, expiresAt, roomState: 'active', participantPosition: 'B', isHost: false, photos: [], participants: [] }
  const state = { gallery, nowMs, getServerNow, loseAccess, status: 'ready' }
  const draftProps = []
  const pickProps = []
  const styleProps = []
  const decorateProps = []
  const doneProps = []
  const { CaptureGalleryClient } = loadGalleryClient({
    react: { Fragment, useCallback, useRef, useEffect() {} }, 'react/jsx-runtime': jsxRuntime,
    'next/link': () => null,
    '@/hooks/use-capture-gallery': { useCaptureGallery: () => state },
    '@/hooks/use-capture-gallery-previews': { useCaptureGalleryPreviews: () => ({ entries: {}, setVisible() {} }) },
    '@/lib/capture-gallery': { galleryPhotoKey: ({ attemptId, position }) => `${attemptId}:${position}` },
    './capture-gallery': {
      CaptureGallery: () => null, CaptureGalleryShell: ({ children }) => children, CaptureGalleryState: () => null,
    },
    './composition-draft': { CompositionDraft: (props) => { draftProps.push(props); return null } },
    '@/components/wizard/steps/pick-step': { PickStep: (props) => { pickProps.push(props); return null } },
    '@/components/wizard/steps/style-step': { StyleStep: (props) => { styleProps.push(props); return null } },
    '@/components/wizard/steps/decorate-step': { DecorateStep: (props) => { decorateProps.push(props); return null } },
    '@/components/wizard/steps/done-step': { DoneStep: (props) => { doneProps.push(props); return null } },
  })
  const render = (step) => renderToStaticMarkup(createElement(CaptureGalleryClient, { code: roomCode, step, initialResult: { status: 'ready', gallery } }))
  render('gallery')
  assert.equal(draftProps.length, 1)
  assert.equal(draftProps[0].sessionId, sessionId)
  assert.equal(draftProps[0].expiresAt, expiresAt)
  assert.equal(draftProps[0].nowMs, nowMs)
  assert.equal(draftProps[0].getServerNow, getServerNow)
  assert.equal(draftProps[0].onAccessLost, loseAccess)
  for (const step of ['default', 'pick']) render(step)
  render('style')
  render('decorate')
  render('done')
  assert.equal(pickProps.length, 2)
  assert.equal(styleProps.length, 1)
  assert.equal(decorateProps.length, 1)
  assert.equal(doneProps.length, 1)
  for (const props of [...pickProps, ...styleProps, ...decorateProps, ...doneProps]) {
    assert.equal(props.gallery, gallery)
    assert.equal(props.nowMs, nowMs)
    assert.equal(props.getServerNow, getServerNow)
    assert.equal(props.onAccessLost, loseAccess)
  }
  Object.assign(state, { gallery: null, status: 'not_ready' })
  render('pick')
  render('style')
  render('decorate')
  render('done')
  assert.equal(draftProps.length, 1)
  assert.equal(pickProps.length, 2)
  assert.equal(styleProps.length, 1)
  assert.equal(decorateProps.length, 1)
  assert.equal(doneProps.length, 1)
})

await check('Done renders host-only Lock and the same read-only print and export actions for both participants', () => {
  const rendererMocks = { ...helperMocks, '@/lib/photo-filters': photoFilters, '@/lib/room-setup': roomSetup }
  const renderer = compileSource('src/lib/strip-renderer.ts')(rendererMocks)
  const stripPreview = compileSource('src/lib/capture-strip-preview.ts')({ ...rendererMocks, '@/lib/strip-renderer': renderer })
  const galleryLib = { galleryPhotoKey: ({ attemptId, position }) => `${attemptId}:${position}` }
  const preview = compileSource('src/components/gallery/composition-strip-preview.tsx')({
    react, 'react/jsx-runtime': jsxRuntime, '@/lib/capture-gallery': galleryLib,
    '@/lib/capture-strip-preview': stripPreview, './composition-strip-preview.module.css': {},
  })
  const draft = { status: 'ready', savedConfig: helpers.createCaptureCompositionDraft({ revision: 4, config: v2Config }).savedConfig,
    canFinalize: true, lockedAt: null }
  const { DoneStep } = loadDoneStep({
    react, 'react/jsx-runtime': jsxRuntime, '@/components/gallery/composition-strip-preview': preview,
    '@/hooks/use-capture-composition': { useCaptureComposition: ({ isHost, watchForLock }) => {
      assert.equal(watchForLock, !isHost)
      return draft
    } },
    '@/lib/capture-gallery': galleryLib, '@/lib/capture-strip-preview': stripPreview, '@/lib/strip-renderer': renderer,
    '../wizard-shell': { WizardShell: ({ currentStep, children }) => createElement('main', { 'data-step': currentStep }, children) },
    './done-step.module.css': {},
  })
  const render = (isHost, entries = {}) => renderToStaticMarkup(createElement(DoneStep, {
    roomCode, gallery: { ...captureGalleryMetadata().gallery, isHost, sessionId, expiresAt },
    nowMs: deadline - 3_000, getServerNow: () => deadline - 3_000, entries,
  }))
  assert.match(render(true), /data-step="Done".*<h1 id="done-title">Your strip is ready<\/h1>/)
  assert.match(render(true), /<button[^>]+>Lock strip<\/button>/)
  assert.doesNotMatch(render(true), /Save strip|Preparing your strip/)
  const waiting = render(false)
  assert.match(waiting, /Waiting for the host to lock the strip\./)
  assert.match(waiting, /This strip is read-only\./)
  assert.doesNotMatch(waiting, /Lock strip|Save strip/)
  draft.status = 'composition_locked'
  draft.lockedAt = '2026-11-14T23:50:00-05:00'
  const locked = render(true)
  assert.equal(locked, render(false))
  assert.match(locked, /<time[^>]+datetime="2026-11-15">2026-11-15<\/time>/i)
  assert.match(locked, /This strip is read-only\./)
  assert.match(locked, /<button[^>]+disabled="">Save strip<\/button>/)
  assert.match(locked, /<button[^>]+data-variant="secondary"[^>]*>Share<\/button>/)
  assert.match(locked, /<button[^>]+disabled="">Copy link\s*<span[^>]*>Soon<\/span><\/button>/)
  const upcoming = locked.match(/<ul[^>]+aria-label="Coming soon"[^>]*>(.*?)<\/ul>/)?.[1]
  assert.ok(upcoming)
  assert.match(upcoming, /Print this strip.*Soon/)
  assert.match(upcoming, /HD download.*Premium coming soon/)
  assert.doesNotMatch(upcoming, /<(?:a|button)\b|\btabindex=/i)
  assert.match(locked, /Preparing your strip…/)
  assert.doesNotMatch(locked, /Lock strip|<textarea|Save decorations/)

  const firstPhoto = captureGalleryMetadata().gallery.photos.find((photo) => photo.captureIndex === 2 && photo.ref.position === 'A')
  const missing = render(true, { [galleryLib.galleryPhotoKey(firstPhoto.ref)]: { status: 'unavailable', generation: 1 } })
  assert.match(missing, /A photo couldn’t be loaded for the PNG\./)
  assert.match(missing, /Retry PNG/)

  draft.savedConfig = helpers.createCaptureCompositionDraft({ revision: 4, config: savedConfig }).savedConfig
  const unavailable = Object.fromEntries(captureGalleryMetadata().gallery.photos.map(({ ref }) =>
    [galleryLib.galleryPhotoKey(ref), { status: 'unavailable', generation: 1 }]))
  const legacy = render(true, unavailable)
  assert.equal(legacy, render(false, unavailable))
  assert.match(legacy, /--strip-width:220px;--strip-mobile-width:220px/)
  assert.deepEqual([...legacy.matchAll(/aria-label="Retry preview: ([^"]+)"/g)].map(([, label]) => label),
    [1, 2, 3, 4].map((moment) => `Moment ${moment}, Participant A`))
})

console.log(`\n${passed} capture-composition-client test groups passed. Node helpers, mocked hook requests/timers and static markup only; no Postgres or browser execution.`)
