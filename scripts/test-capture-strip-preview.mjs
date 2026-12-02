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

const galleryLib = compile('src/lib/capture-gallery.ts')({
  '@/lib/capture-session': compile('src/lib/capture-session.ts')(),
  '@/lib/shared-photos': compile('src/lib/shared-photos.ts')(),
  '@/lib/webrtc-signaling': compile('src/lib/webrtc-signaling.ts')(),
})
const finalization = compile('src/lib/photo-strip-finalization.ts')()
const helpers = compile('src/lib/capture-strip-preview.ts')()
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
const readyUrl = 'https://storage.example.invalid/preview/ready'
const expiredUrl = 'https://storage.example.invalid/preview/expired'
const entries = {
  [galleryLib.galleryPhotoKey(canonicalRefs[0])]: { url: readyUrl, expiresAtMs: FIXTURE_TIME_MS + 60_000, status: 'ready', generation: 1 },
  [galleryLib.galleryPhotoKey(canonicalRefs[1])]: { status: 'unavailable', generation: 2 },
  [galleryLib.galleryPhotoKey(canonicalRefs[2])]: { url: expiredUrl, expiresAtMs: FIXTURE_TIME_MS, status: 'ready', generation: 1 },
}
const config = {
  backgroundColor: '#000000', stripStyle: 'polaroid', photoFilter: 'warm', caption: '  After  the\n show 😊  ',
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
function check(name, test) {
  test()
  passed += 1
  console.log(`PASS ${name}`)
}

check('All twelve slots follow the validated gallery order and use snapshot participant labels', () => {
  assert.ok(galleryLib.isCaptureGalleryResponse({ status: 'ready', gallery }))
  const slots = helpers.getStripPreviewSlots(gallery)
  assert.equal(slots.length, 12)
  for (const [index, { photo, label }] of slots.entries()) {
    assert.equal(photo, gallery.photos[index])
    assert.equal(label, `Moment ${Math.floor(index / 2) + 1}, ${index % 2 === 0 ? 'Alex' : 'Sam'}`)
  }
})

check('All supported filters match the classic CSS values, and each frame has its preset spacing', () => {
  const classic = source('src/components/editor/photo-strip-editor.tsx')
  const filterMap = classic.match(/const PHOTO_FILTER_CSS[^\n]+\n([\s\S]*?)\n}/)?.[1]
  assert.ok(filterMap)
  assert.deepEqual(Object.keys(helpers.STRIP_PREVIEW_FILTERS), [...finalization.FINALIZED_PHOTO_FILTERS])
  for (const filter of finalization.FINALIZED_PHOTO_FILTERS) {
    const value = filterMap.match(new RegExp(`^\\s*${filter}: '([^']+)'`, 'm'))?.[1]
    assert.equal(helpers.STRIP_PREVIEW_FILTERS[filter], value)
  }
  const { plain, polaroid, retro } = helpers.STRIP_PREVIEW_STYLES
  assert.deepEqual(Object.keys(helpers.STRIP_PREVIEW_STYLES), [...finalization.FINALIZED_STRIP_STYLES])
  assert.equal(plain.border + plain.photoBorder + plain.footer, 0)
  assert.equal(polaroid.border + polaroid.photoBorder, 0)
  assert.ok(polaroid.gap > plain.gap && polaroid.footer > plain.footer)
  assert.ok(retro.inset > plain.inset && retro.border > 0 && retro.photoBorder > 0)
})

check('Caption whitespace is collapsed for display and every background gets the classic caption color', () => {
  assert.equal(helpers.normalizeStripPreviewCaption('\t Café\n\u00A0東京  😊 \r\n'), 'Café 東京 😊')
  assert.equal(helpers.normalizeStripPreviewCaption('  \n\u00A0\t '), '')
  for (const color of finalization.FINALIZED_BACKGROUND_COLORS) {
    assert.equal(helpers.getStripPreviewCaptionColor(color), color === '#000000' ? '#ffffff' : '#1a1a1a')
  }
})

check('Cold markup exposes a labeled figure, ordered slots, a text caption and an unavailable-photo retry', () => {
  const markup = renderToStaticMarkup(react.createElement(previewModule.CompositionStripPreview, props))
  assert.match(markup, /<h3 id="([^"]+)">Strip preview<\/h3><figure aria-labelledby="\1"/)
  assert.match(markup, /<ol role="list">/)
  assert.equal([...markup.matchAll(/<li>/g)].length, 12)
  assert.match(markup, /<figcaption dir="auto">After the show 😊<\/figcaption>/)
  assert.match(markup, /<strong>Moment 1, Sam<\/strong><span>Photo unavailable<\/span><button type="button" aria-label="Retry photo: Moment 1, Sam">Retry photo<\/button>/)
  assert.doesNotMatch(markup, /<img|aria-live|role="status"/)

  const blankCaption = renderToStaticMarkup(react.createElement(previewModule.CompositionStripPreview, {
    ...props, config: { ...config, caption: ' \n ' },
  }))
  assert.doesNotMatch(blankCaption, /<figcaption/)
})

check('Observer demand gates cached images, preserves failed slots and unregisters on exit and unmount', () => {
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
  assert.deepEqual(preview.calls.visibility[0], { refs: canonicalRefs, visible: true })
  const [, figure] = preview.render().props.children
  const [list] = figure.props.children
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
  assert.equal(list.props.children.length, 12)
  assert.ok(!renderToStaticMarkup(figure).includes(expiredUrl))
  assert.doesNotMatch(renderToStaticMarkup(preview.render({ photos: [...gallery.photos] })), /<img/)

  notify(false)
  assert.doesNotMatch(renderToStaticMarkup(preview.render()), /<img/)
  assert.deepEqual(preview.calls.visibility[1], { refs: canonicalRefs, visible: false })
  notify(true)
  preview.cleanup()
  assert.ok(disconnected)
  assert.deepEqual(preview.calls.visibility[3], { refs: canonicalRefs, visible: false })
  notify(true)
  assert.equal(preview.calls.visibility.length, 4)
})

check('Without IntersectionObserver, scroll and resize gate demand and listeners are removed', () => {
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
  assert.deepEqual(preview.calls.visibility[0], { refs: canonicalRefs, visible: false })
  bounds.top = 910
  listeners.get('scroll')()
  assert.deepEqual(preview.calls.visibility[1], { refs: canonicalRefs, visible: true })
  assert.match(renderToStaticMarkup(preview.render()), /<img/)
  bounds.bottom = -120
  listeners.get('resize')()
  assert.deepEqual(preview.calls.visibility[2], { refs: canonicalRefs, visible: false })
  preview.cleanup()
  assert.equal(listeners.size, 0)
  assert.deepEqual(preview.calls.visibility[3], { refs: canonicalRefs, visible: false })
})

check('Gallery and strip can share an entry; only the combined visibility changes reach the cache', () => {
  const calls = []
  let galleryProps, draftProps
  const { CaptureGalleryClient } = compile('src/components/gallery/capture-gallery-client.tsx')({
    react, 'react/jsx-runtime': jsxRuntime, '@/lib/capture-gallery': galleryLib,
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
  draftProps.preview.onVisible(canonicalRefs, true)
  galleryProps.onVisible(pair, false)
  draftProps.preview.onVisible(canonicalRefs, true)
  assert.deepEqual(calls, [{ refs: pair, visible: true }, { refs: canonicalRefs.slice(2), visible: true }])
  galleryProps.onVisible(pair, true)
  draftProps.preview.onVisible(canonicalRefs, false)
  galleryProps.onVisible(pair, false)
  assert.deepEqual(calls.slice(2), [{ refs: canonicalRefs.slice(2), visible: false }, { refs: pair, visible: false }])
})

check('The editor previews current local settings through save and conflict, and hides the strip without a draft', () => {
  let draft
  const { CompositionDraft } = compile('src/components/gallery/composition-draft.tsx')({
    react, 'react/jsx-runtime': jsxRuntime,
    '@/hooks/use-capture-composition': { useCaptureComposition: () => draft },
    '@/lib/photo-strip-finalization': finalization,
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

console.log(`\n${passed} capture-strip-preview test groups passed. Node helpers, static markup and mocked visibility/callbacks only; no browser, Postgres or Storage execution.`)
