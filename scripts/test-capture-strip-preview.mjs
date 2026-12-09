import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import * as react from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import * as jsxRuntime from 'react/jsx-runtime'
import ts from 'typescript'
import { captureGalleryMetadata, FIXTURE_TIME_MS } from './lib/capture-gallery-fixtures.mjs'

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
function compile(path) {
  const { outputText } = ts.transpileModule(source(path), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
    },
    fileName: path,
  })
  return (mocks = {}, globals = {}) => {
    const compiled = { exports: {} }
    runInNewContext(outputText, {
      module: compiled, exports: compiled.exports,
      require(name) {
        assert.ok(Object.hasOwn(mocks, name), `Missing isolated dependency: ${name}`)
        return mocks[name]
      },
      ...globals,
    }, { filename: path })
    return compiled.exports
  }
}

const captureSession = compile('src/lib/capture-session.ts')()
const signaling = compile('src/lib/webrtc-signaling.ts')()
const galleryLib = compile('src/lib/capture-gallery.ts')({
  '@/lib/capture-session': captureSession,
  '@/lib/shared-photos': compile('src/lib/shared-photos.ts')(),
  '@/lib/webrtc-signaling': signaling,
})
const photoFilters = compile('src/lib/photo-filters.ts')()
const finalization = compile('src/lib/photo-strip-finalization.ts')({ '@/lib/photo-filters': photoFilters })
const loadRoomSetup = compile('src/lib/room-setup.ts')
const roomSetup = loadRoomSetup()
const composition = compile('src/lib/capture-composition.ts')({
  '@/lib/capture-session': captureSession, '@/lib/photo-strip-finalization': finalization, '@/lib/webrtc-signaling': signaling,
  '@/lib/room-setup': roomSetup,
})
const loadCompositionClient = compile('src/lib/capture-composition-client.ts')
const compositionClientMocks = {
  '@/lib/capture-composition': composition, '@/lib/photo-strip-finalization': finalization, '@/lib/room-setup': roomSetup,
}
const renderer = compile('src/lib/strip-renderer.ts')({ ...compositionClientMocks, '@/lib/photo-filters': photoFilters })
const helpers = compile('src/lib/capture-strip-preview.ts')({
  '@/lib/capture-composition': composition, '@/lib/photo-strip-finalization': finalization, '@/lib/room-setup': roomSetup,
  '@/lib/photo-filters': photoFilters, '@/lib/strip-renderer': renderer,
})
const loadPreview = compile('src/components/gallery/composition-strip-preview.tsx')
const previewMocks = {
  react, 'react/jsx-runtime': jsxRuntime,
  '@/lib/capture-gallery': galleryLib, '@/lib/capture-strip-preview': helpers,
  './composition-strip-preview.module.css': {},
}
const previewModule = loadPreview(previewMocks)
const gallery = captureGalleryMetadata(undefined, 'B').gallery
gallery.participants = [{ position: 'A', label: 'Alex' }, { position: 'B', label: 'Sam' }]
const canonicalRefs = gallery.photos.map((photo) => photo.ref)
const selection = [
  { moment: 4, position: 'B', slot: 3 }, { moment: 1, position: 'A', slot: 0 },
  { moment: 2, position: 'A', slot: 2 }, { moment: 1, position: 'B', slot: 1 },
]
const stripRefs = [canonicalRefs[0], canonicalRefs[1], canonicalRefs[2], canonicalRefs[7]]
const readyUrl = 'https://storage.example.invalid/preview/ready'
const expiredUrl = 'https://storage.example.invalid/preview/expired'
const entries = {
  [galleryLib.galleryPhotoKey(canonicalRefs[0])]: { url: readyUrl, expiresAtMs: FIXTURE_TIME_MS + 60_000, status: 'ready', generation: 1 },
  [galleryLib.galleryPhotoKey(canonicalRefs[1])]: { status: 'unavailable', generation: 2 },
  [galleryLib.galleryPhotoKey(canonicalRefs[2])]: { url: expiredUrl, expiresAtMs: FIXTURE_TIME_MS, status: 'ready', generation: 1 },
}
const config = {
  backgroundColor: '#000000', stripStyle: 'polaroid', photoFilter: 'warm', caption: '  After  the\n show 😊  ',
  selectedPhotos: selection, stickers: [],
}
const props = { photos: gallery.photos, participants: gallery.participants, entries, nowMs: FIXTURE_TIME_MS, config }

// Drive only the preview effect and its visibility state, without a browser or real URLs.
function mountPreview(element, globals) {
  const calls = { visibility: [], retry: [], failed: [] }
  let setup
  let visiblePhotos = null
  const { CompositionStripPreview } = loadPreview({
    ...previewMocks,
    react: {
      useEffect(effect) { setup = effect },
      useId: () => 'preview-title',
      useMemo: (calculate) => calculate(),
      useRef: () => ({ current: element }),
      useState: () => [visiblePhotos, (next) => { visiblePhotos = next }],
    },
  }, globals)
  const render = (overrides = {}) => CompositionStripPreview({
    ...props,
    onVisible: (refs, visible) => calls.visibility.push({ refs: [...refs], visible }),
    onRetryPhoto: (ref) => calls.retry.push(ref),
    onImageFailed: (ref, url) => calls.failed.push({ ref, url }),
    ...overrides,
  })
  const before = render()
  return { render, before, cleanup: setup(), calls }
}

let passed = 0
async function check(name, test) {
  await test()
  passed += 1
  console.log(`PASS ${name}`)
}

function findElements(tree, type, matches = () => true) {
  const found = []
  function visit(element) {
    if (!react.isValidElement(element)) return
    if (element.type === type && matches(element.props)) found.push(element.props)
    react.Children.forEach(element.props.children, visit)
  }
  visit(tree)
  return found
}

await check('Four slots resolve by moment and position and follow strip order, not pick order', () => {
  assert.ok(galleryLib.isCaptureGalleryResponse({ status: 'ready', gallery }))
  const slots = helpers.getStripPreviewSlots(gallery, selection)
  assert.deepEqual(Array.from(slots, ({ photo }) => photo.ref), stripRefs)
  assert.deepEqual(Array.from(slots, ({ label }) => label), ['Moment 1, Alex', 'Moment 1, Sam', 'Moment 2, Alex', 'Moment 4, Sam'])
  const partial = helpers.getStripPreviewSlots(gallery, [selection[0], { moment: 7, position: 'A', slot: 1 }], 'B')
  assert.deepEqual(Array.from(partial, (slot) => slot?.label ?? null), [null, null, null, 'Moment 4, you'])
})

await check('The eight Style filters have the specified CSS and the classic aliases retain their values', () => {
  const presets = {
    original: 'none',
    mono: 'grayscale(100%)',
    retro: 'sepia(35%) saturate(85%) contrast(92%) brightness(106%)',
    film: 'contrast(108%) saturate(88%) sepia(12%)',
    cool: 'saturate(105%) hue-rotate(-8deg) brightness(102%)',
    peach: 'sepia(18%) saturate(118%) hue-rotate(-10deg) brightness(104%)',
    automat: 'contrast(115%) saturate(110%) brightness(96%)',
    tower: 'sepia(10%) saturate(120%) hue-rotate(8deg) brightness(108%)',
  }
  const expected = {
    ...presets, vintage: presets.retro, grayscale: presets.mono,
    warm: 'sepia(18%) saturate(118%) hue-rotate(-8deg) brightness(103%)',
  }
  assert.deepEqual([...photoFilters.PHOTO_FILTER_PRESET_IDS], Object.keys(presets))
  assert.deepEqual([...photoFilters.LEGACY_PHOTO_FILTER_IDS], ['original', 'vintage', 'grayscale', 'warm'])
  assert.deepEqual([...finalization.FINALIZED_PHOTO_FILTERS], Object.keys(expected))
  assert.deepEqual({ ...helpers.STRIP_PREVIEW_FILTERS }, expected)
  for (const [filter, css] of Object.entries(expected)) assert.equal(photoFilters.PHOTO_FILTERS[filter].css, css)
  assert.equal(helpers.STRIP_PREVIEW_FILTERS, photoFilters.PHOTO_FILTER_CSS)
  const classic = source('src/components/editor/photo-strip-editor.tsx')
  assert.match(classic, /import \{[^}]*PHOTO_FILTER_CSS[^}]*\} from '@\/lib\/photo-filters'/)
  assert.match(classic, /ctx\.filter = PHOTO_FILTER_CSS\[photoFilter\]/)
  assert.match(classic, /LEGACY_PHOTO_FILTER_IDS\.map/)
})

await check('Each strip style retains its preset spacing', () => {
  const { plain, polaroid, retro } = helpers.STRIP_PREVIEW_STYLES
  assert.deepEqual(Object.keys(helpers.STRIP_PREVIEW_STYLES), [...finalization.FINALIZED_STRIP_STYLES])
  assert.equal(plain.border + plain.photoBorder + plain.footer, 0)
  assert.equal(polaroid.border + polaroid.photoBorder, 0)
  assert.ok(polaroid.gap > plain.gap && polaroid.footer > plain.footer)
  assert.ok(retro.inset > plain.inset && retro.border > 0 && retro.photoBorder > 0)
})

await check('Caption whitespace is collapsed for display and dark frames use light caption text', () => {
  assert.equal(helpers.normalizeStripPreviewCaption('\t Café\n\u00A0東京  😊 \r\n'), 'Café 東京 😊')
  assert.equal(helpers.normalizeStripPreviewCaption('  \n\u00A0\t '), '')
  for (const color of finalization.FINALIZED_BACKGROUND_COLORS) {
    assert.equal(helpers.getStripPreviewCaptionColor(color), color === '#000000' ? '#ffffff' : '#1a1a1a')
  }
  assert.equal(helpers.getStripPreviewCaptionColor(roomSetup.ROOM_FRAME_COLORS.black), '#ffffff')
  assert.equal(helpers.getStripPreviewCaptionColor(roomSetup.ROOM_FRAME_COLORS.slate), '#ffffff')
})

await check('Cold markup exposes a labeled figure, ordered slots, a text caption and an unavailable-photo retry', () => {
  const markup = renderToStaticMarkup(react.createElement(previewModule.CompositionStripPreview, props))
  assert.match(markup, /<h3 id="([^"]+)">Strip preview<\/h3><figure aria-labelledby="\1"/)
  assert.match(markup, /<ol role="list">/)
  assert.equal([...markup.matchAll(/<li>/g)].length, 4)
  assert.match(markup, /<figcaption dir="auto">After the show 😊<\/figcaption>/)
  assert.match(markup, /<strong>Moment 1, Sam<\/strong><span>Photo unavailable<\/span><button type="button" aria-label="Retry photo: Moment 1, Sam">Retry photo<\/button>/)
  assert.doesNotMatch(markup, /<img|aria-live|role="status"/)

  const blankCaption = renderToStaticMarkup(react.createElement(previewModule.CompositionStripPreview, {
    ...props, config: { ...config, caption: ' \n ' },
  }))
  assert.doesNotMatch(blankCaption, /<figcaption/)
})

await check('The picker preview applies saved frames, sizes, styles and filters to the same four slots', () => {
  const render = (config) => renderToStaticMarkup(react.createElement(previewModule.CompositionStripPreview, {
    ...props, picker: true, participantPosition: 'B', config,
  }))
  const fourCut = render({ ...config, frameId: 'black', sizeId: '4cut', selectedPhotos: [selection[3]] })
  assert.match(fourCut, /background-color:#17171c;color:#ffffff;--strip-filter:sepia/)
  assert.match(fourCut, /--strip-gap:2px;--strip-inset:10px;--strip-footer:32px;/)
  assert.match(fourCut, /--strip-width:220px;--strip-mobile-width:208px/)

  const polaroid = render({
    ...config, frameId: 'pink', backgroundColor: 'url(https://example.invalid/private)', sizeId: 'polaroid',
    stripStyle: 'retro', photoFilter: 'grayscale', selectedPhotos: [selection[3]],
  })
  assert.match(polaroid, /background-color:#f7a8c4;color:#1a1a1a;--strip-filter:grayscale\(100%\)/)
  assert.match(polaroid, /--strip-gap:2px;--strip-inset:14px;--strip-footer:32px;--strip-border:3px;--photo-border:2px/)
  assert.match(polaroid, /--strip-width:260px;--strip-mobile-width:220px/)

  for (const markup of [fourCut, polaroid]) {
    assert.equal([...markup.matchAll(/<li\b/g)].length, 4)
    assert.match(markup, /Slot 1: empty/)
    assert.match(markup, /Slot 4: empty/)
    assert.match(markup, /M8 3v10M3 8h10/)
    assert.match(markup, /Retry preview: Moment 1, you/)
    assert.doesNotMatch(markup, /<figcaption|After the show|example\.invalid/)
  }
  const empty = render(null)
  assert.equal([...empty.matchAll(/Slot [1-4]: empty/g)].length, 4)
  assert.match(empty, /background-color:#ffffff;[^>]+--strip-filter:none/)
  assert.match(empty, /--strip-footer:28px/)
})

await check('Decorations stay at their fixed anchors when another sticker is removed, and do not render in the picker', () => {
  const stickers = Array.from({ length: 8 }, (_, slot) => ({ slot, emoji: '🌸', id: `test-${slot}` }))
  const render = (stickers, options) => renderToStaticMarkup(react.createElement(previewModule.CompositionStripPreview, {
    ...props, config: { ...config, stickers }, ...options,
  }))
  const anchors = (markup) => [...markup.matchAll(/data-sticker-slot="(\d)" style="([^"]+)"/g)]
    .map(([, slot, position]) => [Number(slot), position])
  const full = anchors(render(stickers, { decorating: true }))
  assert.deepEqual(full, [
    [0, 'left:11%;top:5%'], [1, 'left:89%;top:5%'], [2, 'left:11%;top:95%'], [3, 'left:89%;top:95%'],
    [4, 'left:50%;top:5%'], [5, 'left:89%;top:50%'], [6, 'left:50%;top:95%'], [7, 'left:11%;top:50%'],
  ])
  assert.deepEqual(anchors(render(stickers.slice(1))), full.slice(1))
  assert.deepEqual(anchors(render(stickers, { picker: true })), [])
})

await check('Observer demand gates cached images, preserves failed slots and unregisters on exit and unmount', () => {
  const element = {}
  let notify
  let disconnected = false
  const preview = mountPreview(element, {
    IntersectionObserver: class {
      constructor(callback, { rootMargin }) {
        notify = (visible) => callback([{ isIntersecting: visible }])
        assert.equal(rootMargin, '120px 0px')
      }
      observe(target) { assert.equal(target, element) }
      disconnect() { disconnected = true }
    },
  })
  assert.doesNotMatch(renderToStaticMarkup(preview.before), /<img/)
  assert.equal(preview.calls.visibility.length, 0)

  notify(true)
  assert.deepEqual(preview.calls.visibility[0], { refs: stripRefs, visible: true })
  const [, figure] = preview.render().props.children
  const [stack] = figure.props.children
  const [list] = stack.props.children
  const [ready, unavailable] = list.props.children
  const image = ready.props.children
  assert.equal(image.props.src, readyUrl)
  assert.equal(image.props.alt, 'Moment 1, Alex')
  assert.equal(image.props.loading, 'lazy')
  assert.equal(image.props.referrerPolicy, 'no-referrer')
  image.props.onError()
  const retry = unavailable.props.children.props.children[2]
  retry.props.onClick()
  assert.deepEqual(preview.calls.failed, [{ ref: canonicalRefs[0], url: readyUrl }])
  assert.deepEqual(preview.calls.retry, [canonicalRefs[1]])
  assert.equal(list.props.children.length, 4)
  assert.ok(!renderToStaticMarkup(figure).includes(expiredUrl))
  assert.doesNotMatch(renderToStaticMarkup(preview.render({ photos: [...gallery.photos] })), /<img/)

  notify(false)
  assert.doesNotMatch(renderToStaticMarkup(preview.render()), /<img/)
  assert.deepEqual(preview.calls.visibility[1], { refs: stripRefs, visible: false })
  notify(true)
  preview.cleanup()
  assert.ok(disconnected)
  assert.deepEqual(preview.calls.visibility[3], { refs: stripRefs, visible: false })
  notify(true)
  assert.equal(preview.calls.visibility.length, 4)
})

await check('Without IntersectionObserver, scroll and resize gate demand and listeners are removed', () => {
  const listeners = new Map()
  const bounds = { top: 1_000, bottom: 3_000 }
  const preview = mountPreview({ getBoundingClientRect: () => bounds }, {
    window: {
      innerHeight: 800,
      addEventListener(name, listener, options) {
        if (name === 'scroll') assert.equal(options?.passive, true)
        listeners.set(name, listener)
      },
      removeEventListener(name, listener) {
        assert.equal(listeners.get(name), listener)
        listeners.delete(name)
      },
    },
  })
  assert.deepEqual(preview.calls.visibility[0], { refs: stripRefs, visible: false })
  bounds.top = 910
  listeners.get('scroll')()
  assert.deepEqual(preview.calls.visibility[1], { refs: stripRefs, visible: true })
  assert.match(renderToStaticMarkup(preview.render()), /<img/)
  bounds.bottom = -120
  listeners.get('resize')()
  assert.deepEqual(preview.calls.visibility[2], { refs: stripRefs, visible: false })
  preview.cleanup()
  assert.equal(listeners.size, 0)
  assert.deepEqual(preview.calls.visibility[3], { refs: stripRefs, visible: false })
})

await check('Gallery and strip can share an entry; only the combined visibility changes reach the cache', () => {
  const calls = []
  let galleryProps, draftProps
  const { CaptureGalleryClient } = compile('src/components/gallery/capture-gallery-client.tsx')({
    react, 'react/jsx-runtime': jsxRuntime, '@/lib/capture-gallery': galleryLib,
    'next/link': () => null,
    '@/components/wizard/steps/pick-step': { PickStep: () => null },
    '@/components/wizard/steps/style-step': { StyleStep: () => null },
    '@/components/wizard/steps/decorate-step': { DecorateStep: () => null },
    '@/components/wizard/steps/done-step': { DoneStep: () => null },
    '@/hooks/use-capture-gallery': { useCaptureGallery: () => ({ gallery }) },
    '@/hooks/use-capture-gallery-previews': {
      useCaptureGalleryPreviews: () => ({ entries, setVisible: (refs, visible) => calls.push({ refs: [...refs], visible }) }),
    },
    './capture-gallery': {
      CaptureGallery: (props) => { galleryProps = props; return null },
      CaptureGalleryShell: ({ children }) => children,
    },
    './composition-draft': { CompositionDraft: (props) => { draftProps = props; return null } },
  })
  renderToStaticMarkup(react.createElement(CaptureGalleryClient, { code: 'MOON-47', initialResult: { status: 'ready', gallery } }))
  assert.equal(draftProps.preview.entries, galleryProps.entries)
  assert.equal(draftProps.preview.photos, gallery.photos)
  const pair = canonicalRefs.slice(0, 2)
  galleryProps.onVisible(pair, true)
  draftProps.preview.onVisible(stripRefs, true)
  galleryProps.onVisible(pair, false)
  draftProps.preview.onVisible(stripRefs, true)
  assert.deepEqual(calls, [{ refs: pair, visible: true }, { refs: stripRefs.slice(2), visible: true }])
  galleryProps.onVisible(pair, true)
  draftProps.preview.onVisible(stripRefs, false)
  galleryProps.onVisible(pair, false)
  assert.deepEqual(calls.slice(2), [{ refs: stripRefs.slice(2), visible: false }, { refs: pair, visible: false }])
})

await check('The editor previews current local settings through save and conflict, and hides the strip without a draft', () => {
  let draft
  const { CompositionDraft } = compile('src/components/gallery/composition-draft.tsx')({
    react, 'react/jsx-runtime': jsxRuntime,
    '@/hooks/use-capture-composition': { useCaptureComposition: () => draft },
    '@/lib/photo-strip-finalization': finalization, '@/lib/photo-filters': photoFilters,
    './composition-strip-preview': previewModule, './composition-draft.module.css': {},
  })
  const render = () => renderToStaticMarkup(react.createElement(CompositionDraft, {
    preview: props, roomState: 'active', nowMs: FIXTURE_TIME_MS,
  }))
  draft = { config: null, status: 'loading' }
  assert.doesNotMatch(render(), /<figure/)
  for (const [status, label] of [['ready', 'Not saved'], ['saving', 'Saving…'], ['conflict', 'Conflict']]) {
    draft = { status, config, saved: false }
    const markup = render()
    assert.match(markup, new RegExp(`aria-live="polite"[^>]*><strong>${label}</strong>`))
    assert.match(markup, /background-color:#000000;color:#ffffff;--strip-filter:sepia/)
    assert.match(markup, /<figcaption dir="auto">After the show 😊<\/figcaption>/)
  }
  draft = { config: null, status: 'expired' }
  assert.doesNotMatch(render(), /<figure/)
})

await check('Pick keeps local choices on failed saves and can only open Style with four acknowledged picks', () => {
  const draft = {
    config: { ...config, selectedPhotos: Array.from({ length: 4 }, (_, slot) => ({ moment: slot + 1, position: 'A', slot })) },
    status: 'ready', saved: false, canEdit: true, canSave: true,
    edit(field, value) { assert.equal(field, 'selectedPhotos'); draft.config = { ...draft.config, [field]: value } },
    save() { saves++ },
  }
  let storageReads = 0
  const browserSetup = loadRoomSetup({}, { window: { sessionStorage: { getItem(key) {
    assert.equal(key, 'photobooth:setup:MOON-47')
    storageReads++
    return JSON.stringify({ boothId: 'meme', frameId: 'cream', sizeId: '4cut' })
  } } } })
  const client = loadCompositionClient({ ...compositionClientMocks, '@/lib/room-setup': browserSetup })
  let saves = 0
  let announcement = null
  let navigating = false
  const routes = []
  const { PickStep } = compile('src/components/wizard/steps/pick-step.tsx')({
    react: {
      useEffect() {}, useRef: () => ({ current: null }), useState: () => [announcement, (value) => { announcement = value }],
      useTransition: () => [navigating, (action) => { navigating = true; action() }],
    },
    'next/navigation': { useRouter: () => ({ push: (href) => routes.push(href) }) },
    'react/jsx-runtime': jsxRuntime,
    '@/components/gallery/composition-strip-preview': previewModule,
    '@/hooks/use-capture-composition': { useCaptureComposition: () => draft },
    '@/lib/capture-composition': composition, '@/lib/capture-gallery': galleryLib,
    '@/lib/capture-composition-client': client,
    '../wizard-shell': { WizardShell: ({ children }) => children }, './pick-step.module.css': {},
  })
  const view = () => PickStep({ roomCode: 'MOON-47', gallery, entries, nowMs: FIXTURE_TIME_MS })
  const elements = (type, find) => findElements(view(), type, find)
  const button = (label) => elements('button', (props) => props['aria-label'] === label)[0]
  const cta = () => elements('button', (props) => props.type === 'submit')[0]
  const submit = () => elements('form')[0].onSubmit({ preventDefault() {} })
  assert.equal(elements('button', (props) => 'data-pick-photo' in props).length, 12)
  assert.equal(button('Moment 1, partner')['aria-pressed'], true)
  assert.match(renderToStaticMarkup(view()), /background-color:#f2e3c6;[^>]*--strip-width:220px/)
  button('Move down: Moment 1, partner').onClick()
  assert.equal(draft.config.selectedPhotos[0].slot, 1)
  button('Moment 6, you').onClick()
  assert.equal(announcement.text, 'Swapped moment 1')
  assert.equal(button('Moment 1, partner')['aria-pressed'], false)
  assert.equal(draft.config.selectedPhotos.find(({ moment }) => moment === 6).slot, 1)
  assert.equal(cta().children, 'Save selection')
  submit()
  assert.deepEqual(routes, [])
  Object.assign(draft, { status: 'retryable' })
  assert.equal(cta().children, 'Save selection')
  assert.equal(draft.config.selectedPhotos.find(({ moment }) => moment === 6).slot, 1)
  button('Moment 6, you').onClick()
  assert.equal(draft.config.selectedPhotos.length, 3)
  assert.equal(cta().disabled, true)
  submit()
  assert.equal(saves, 1)
  button('Moment 1, you').onClick()
  assert.equal(draft.config.selectedPhotos.find(({ moment }) => moment === 1).slot, 3)

  Object.assign(draft, { status: 'conflict', canEdit: false, canSave: false, loadLatest() {
    draft.status = 'ready'
    draft.saved = true
    draft.canEdit = true
    draft.config = { ...draft.config, boothId: 'birthday', sizeId: 'polaroid', frameId: 'slate', backgroundColor: '#6b7280' }
  } })
  const conflict = renderToStaticMarkup(view())
  assert.match(conflict, /aria-live="polite"[^>]*><strong>Partner changed the strip —<\/strong>/)
  assert.match(conflict, /<button[^>]+>Load latest<\/button>/)
  submit()
  assert.deepEqual(routes, [])
  const loadLatest = elements('button', (props) => props.children === 'Load latest')[0]
  const readsBeforeLatest = storageReads
  loadLatest.onClick()
  assert.match(renderToStaticMarkup(view()), /background-color:#6b7280;[^>]*--strip-width:260px/)
  assert.equal(storageReads, readsBeforeLatest)
  assert.equal(cta().children, 'Continue to filters')
  submit()
  assert.deepEqual(routes, ['/room/MOON-47/gallery?step=style'])
  assert.equal(cta().disabled, true)
  assert.equal(button('Moment 1, you').disabled, true)
  assert.equal(saves, 1)
})

await check('Style previews filters and only opens Decorate with a saved filter and four acknowledged picks', async () => {
  const savedConfig = { ...config, photoFilter: 'original', boothId: 'classic', sizeId: '4cut', frameId: 'pink' }
  const draft = { config: savedConfig, savedConfig, status: 'ready', canEdit: true, saved: true, canSave: false }
  const edits = []
  const routes = []
  let finishSave, columns = 2, focused, saves = 0, navigating = false
  draft.edit = (field, value) => {
    edits.push({ field, value })
    Object.assign(draft, { config: { ...draft.config, [field]: value }, saved: false, canSave: true })
  }
  draft.save = () => { saves++; return new Promise((resolve) => { finishSave = resolve }) }
  const { StepRail } = compile('src/components/wizard/step-rail.tsx')({ 'react/jsx-runtime': jsxRuntime, './wizard-shell.module.css': {} })
  const { WizardShell } = compile('src/components/wizard/wizard-shell.tsx')({
    'react/jsx-runtime': jsxRuntime, './step-rail': { StepRail }, './wizard-shell.module.css': {},
    './back-pill': { BackPill: ({ href, label }) => react.createElement('a', { href }, label) },
    './timer-pill': { TimerPill: () => null },
  })
  class FilterButton {
    constructor(index) { this.index = index }
    matches() { return true }
    focus() { focused = this.index }
  }
  const { StyleStep } = compile('src/components/wizard/steps/style-step.tsx')({
    react: {
      useEffect() {}, useRef: () => ({ current: null }),
      useTransition: () => [navigating, (action) => { navigating = true; action() }],
    },
    'next/link': ({ href, children }) => react.createElement('a', { href }, children),
    'next/navigation': { useRouter: () => ({ push: (href) => routes.push(href) }) },
    'react/jsx-runtime': jsxRuntime,
    '@/components/gallery/composition-strip-preview': previewModule,
    '@/hooks/use-capture-composition': { useCaptureComposition: () => draft },
    '@/lib/capture-composition': composition, '@/lib/capture-gallery': galleryLib,
    '@/lib/capture-composition-client': loadCompositionClient(compositionClientMocks), '@/lib/photo-filters': photoFilters,
    '../wizard-shell': { WizardShell }, './style-step.module.css': { check: 'filter-check' },
  }, { HTMLButtonElement: FilterButton, getComputedStyle: () => ({ gridTemplateColumns: Array(columns).fill('160px').join(' ') }) })
  const view = (overrides) => StyleStep({ roomCode: 'MOON-47', gallery, entries, nowMs: FIXTURE_TIME_MS, ...overrides })
  const render = (overrides) => renderToStaticMarkup(view(overrides))
  const cards = () => findElements(view(), 'button', (props) => 'data-photo-filter' in props)
  const cta = () => findElements(view(), 'button', (props) => props.type === 'submit')[0]
  const submit = () => findElements(view(), 'form')[0].onSubmit({ preventDefault() {} })

  const ready = render({ entries: { ...entries, [galleryLib.galleryPhotoKey(canonicalRefs[7])]: {
    ...entries[galleryLib.galleryPhotoKey(canonicalRefs[0])], url: 'https://storage.example.invalid/preview/not-first',
  } } })
  assert.match(ready, /<h1 id="style-title">Pick a filter<\/h1><p>It changes the whole strip, for both of you\.<\/p>/)
  assert.match(ready, /href="\/room\/MOON-47\/gallery\?step=pick">Back to Pick/)
  assert.match(ready, /aria-current="step" data-state="current"[^]*?Style<\/span>/)
  assert.equal([...ready.matchAll(/data-state="complete"/g)].length, 3)
  assert.match(ready, /background-color:#f7a8c4;[^>]*--strip-filter:none;[^>]*--strip-width:220px/)
  assert.equal([...ready.matchAll(/<img /g)].length, 8)
  assert.equal([...ready.matchAll(/referrerPolicy="no-referrer"/gi)].length, 8)
  assert.equal([...ready.matchAll(/src="https:\/\/storage\.example\.invalid\/preview\/ready"/g)].length, 8)
  assert.doesNotMatch(ready, /not-first|expired|\/_next\/image/)
  assert.doesNotMatch(render({ nowMs: FIXTURE_TIME_MS + 60_000 }), /<img /)
  assert.match(ready, /data-photo-filter="original" aria-pressed="true"[^]*?class="filter-check"/)
  assert.match(ready, /data-photo-filter="tower" aria-pressed="false"[^]*?style="filter:sepia\(10%\) saturate\(120%\) hue-rotate\(8deg\) brightness\(108%\)"[^]*?Tower Glow/)
  assert.match(ready, /<strong>Saved<\/strong>/)
  assert.equal(cta().children, 'Continue to decorations')
  assert.equal(cta().disabled, false)
  await submit()
  assert.deepEqual(routes, ['/room/MOON-47/gallery?step=decorate'])
  assert.equal(saves, 0)
  navigating = false
  routes.length = 0

  const grid = findElements(view(), 'ul')[0]
  const focusable = Array.from({ length: 8 }, (_, index) => new FilterButton(index))
  function keyDown(index, key) {
    let prevented = false
    grid.onKeyDown({ target: focusable[index], key, currentTarget: { querySelectorAll: () => focusable },
      preventDefault() { prevented = true },
    })
    return prevented
  }
  assert.equal(keyDown(0, 'ArrowDown'), true)
  assert.equal(focused, 2)
  columns = 3
  keyDown(0, 'ArrowDown')
  assert.equal(focused, 3)
  keyDown(3, 'ArrowRight')
  assert.equal(focused, 4)
  assert.equal(keyDown(0, 'Tab'), false)

  const legacyConfig = { ...savedConfig, photoFilter: 'warm' }
  Object.assign(draft, { config: legacyConfig, savedConfig: legacyConfig })
  assert.equal(cards().length, 9)
  assert.match(render(), /data-photo-filter="warm" aria-pressed="true"/)
  cards().find((card) => card['data-photo-filter'] === 'mono').onClick()
  assert.deepEqual(edits, [{ field: 'photoFilter', value: 'mono' }])
  assert.match(render(), /--strip-filter:grayscale\(100%\)/)
  assert.match(render(), /<strong>Not saved<\/strong>/)
  assert.equal(cta().disabled, false)
  const rejected = submit()
  assert.equal(saves, 1)
  assert.deepEqual(routes, [])

  Object.assign(draft, { status: 'saving', canEdit: false, canSave: false })
  assert.match(render(), /<strong>Saving…<\/strong>/)
  assert.equal(cta().disabled, true)
  Object.assign(draft, { status: 'conflict', loadLatest() {
    Object.assign(draft, { status: 'ready', config: savedConfig, savedConfig, saved: true, canEdit: true, loadLatest: undefined })
  } })
  finishSave(false)
  await rejected
  assert.deepEqual(routes, [])
  assert.match(render(), /Partner changed the strip —/)
  assert.match(render(), /<button[^>]+>Load latest<\/button>/)
  assert.match(render(), /--strip-filter:grayscale\(100%\)/)
  findElements(view(), 'button', (props) => props.children === 'Load latest')[0].onClick()
  assert.equal(cards().length, 8)
  assert.match(render(), /data-photo-filter="original" aria-pressed="true"/)
  assert.equal(cta().disabled, false)

  Object.assign(draft, { savedConfig: null, saved: false, canSave: true }) // Revision zero suggests four picks without saving them.
  const unsaved = render()
  assert.match(unsaved, /Go back to Pick and save four photos to try filters\./)
  assert.doesNotMatch(unsaved, /<img |aria-pressed="true"/)
  assert.ok(cards().every((card) => card.disabled))
  assert.equal(cta().disabled, true)
  await submit()
  assert.equal(saves, 1)

  draft.savedConfig = savedConfig
  cards().find((card) => card['data-photo-filter'] === 'tower').onClick()
  const accepted = submit()
  assert.equal(saves, 2)
  assert.deepEqual(routes, [])
  finishSave(true)
  await accepted
  assert.deepEqual(routes, ['/room/MOON-47/gallery?step=decorate'])
  assert.equal(cta().disabled, true)
  assert.ok(cards().every((card) => card.disabled))

  Object.assign(draft, { status: 'composition_locked', canEdit: false, canSave: false })
  const locked = render()
  assert.match(locked, /This strip is read-only\./)
  assert.match(locked, /href="\/room\/MOON-47\/gallery\?step=done">View final strip<\/a>/)
  assert.equal(cta(), undefined)
})

console.log(`\n${passed} capture-strip-preview test groups passed. Node helpers, static markup and mocked visibility/callbacks only; no browser, Postgres or Storage execution.`)
