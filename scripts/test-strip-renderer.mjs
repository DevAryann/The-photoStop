import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import * as react from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import * as jsxRuntime from 'react/jsx-runtime'
import ts from 'typescript'

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
function compile(path) {
  const { outputText } = ts.transpileModule(source(path), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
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

const composition = { CAPTURE_COMPOSITION_SLOT_COUNT: 4 }
const photoFilters = compile('src/lib/photo-filters.ts')()
const roomSetup = compile('src/lib/room-setup.ts')()
const finalization = compile('src/lib/photo-strip-finalization.ts')({ '@/lib/photo-filters': photoFilters })
const rendererMocks = {
  '@/lib/capture-composition': composition, '@/lib/photo-filters': photoFilters,
  '@/lib/room-setup': roomSetup, '@/lib/photo-strip-finalization': finalization,
}
const loadRenderer = compile('src/lib/strip-renderer.ts')
const renderer = loadRenderer(rendererMocks)
const { getStripLayout, getStripCoverCrop, getStripFilename, STRIP_EXPORT_WIDTH, STRIP_EXPORT_SCALE, STRIP_EXPORT_MAX_HEIGHT } = renderer
const helpers = compile('src/lib/capture-strip-preview.ts')({ ...rendererMocks, '@/lib/strip-renderer': renderer })
const { CompositionStripPreview, STRIP_STICKER_ANCHORS } = compile('src/components/gallery/composition-strip-preview.tsx')({
  react, 'react/jsx-runtime': jsxRuntime, '@/lib/capture-gallery': {},
  '@/lib/capture-strip-preview': helpers, './composition-strip-preview.module.css': { default: {} },
})

const NOW_MS = 1_765_000_000_000
const now = () => NOW_MS
const config = {
  schemaVersion: 2, boothId: 'classic', sizeId: '4cut', frameId: 'pink', backgroundColor: roomSetup.ROOM_FRAME_COLORS.pink,
  stripStyle: 'plain', photoFilter: 'original', caption: '', stickers: [],
  selectedPhotos: [
    { moment: 4, position: 'B', slot: 3 }, { moment: 1, position: 'A', slot: 0 },
    { moment: 2, position: 'A', slot: 2 }, { moment: 1, position: 'B', slot: 1 },
  ],
}
const photos = [
  { complete: true, naturalWidth: 1200, naturalHeight: 600 },
  { complete: true, naturalWidth: 600, naturalHeight: 1200 },
  { width: 800, height: 600 },
  { width: 800, height: 600 },
].map((image) => ({ image, expiresAtMs: NOW_MS + 10_000 }))
const png = new Blob(['test PNG payload'], { type: 'image/png' })

function fakeCanvas({ context = true, supportsFilter = true, glyphWidth = 7, encode = (done) => done(png), draw, captionDocument } = {}) {
  const calls = []
  const stack = []
  let path, clips = [], creations = 0
  const ctx = {
    filter: 'none', font: '10px sans-serif', fillStyle: '#000000',
    save() { stack.push({ filter: this.filter, font: this.font, fillStyle: this.fillStyle, clips }) },
    restore() {
      const { clips: previousClips, ...state } = stack.pop()
      clips = previousClips
      Object.assign(this, state)
    },
    scale(x, y) { calls.push({ kind: 'scale', x, y }) },
    beginPath() { path = undefined },
    roundRect(...rect) { path = rect },
    clip() { clips = [...clips, path] },
    fill() { calls.push({ kind: 'fill', path, fillStyle: this.fillStyle, filter: this.filter }) },
    fillRect(...rect) { calls.push({ kind: 'fillRect', rect, fillStyle: this.fillStyle, filter: this.filter }) },
    drawImage(image, ...rects) {
      calls.push({ kind: 'drawImage', image, rects, filter: this.filter, clips })
      draw?.(image)
    },
    fillText(text, x, y, maxWidth) {
      calls.push({ kind: 'fillText', text, x, y, maxWidth, font: this.font, fillStyle: this.fillStyle, filter: this.filter })
    },
    measureText(text) { return { width: [...text].length * glyphWidth } },
  }
  if (!supportsFilter) delete ctx.filter
  const canvas = {
    getContext(type) { assert.equal(type, '2d'); return context ? ctx : null },
    toBlob(done, type) {
      calls.push({ kind: 'encode', width: this.width, height: this.height, type })
      encode(done)
    },
  }
  const document = {
    ...captionDocument,
    createElement(type) {
      if (type !== 'canvas') return captionDocument.createElement(type)
      creations++
      return canvas
    },
  }
  const { renderStripPng } = loadRenderer(rendererMocks, { document })
  return { renderStripPng, calls, get creations() { return creations }, ofKind: (kind) => calls.filter((call) => call.kind === kind) }
}

function assertClose(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} should equal ${expected}`)
}

let passed = 0
async function check(name, test) {
  await test()
  passed++
  console.log(`PASS ${name}`)
}

await check('Wizard layout sums frame, inset, gaps and footer with four ordered 4:3 image rects', () => {
  for (const size of ['4cut', 'polaroid', '2x2', '2cut']) {
    for (const style of finalization.FINALIZED_STRIP_STYLES) {
      const layout = getStripLayout(size, style, { captionLineCount: 3 })
      const { width, height, inset, gap, border, photoBorder, photos, footer, caption } = layout
      const edge = border + inset
      assert.deepEqual(Array.from(photos, ({ slot }) => slot), [0, 1, 2, 3])
      let y = edge
      for (const { frame, image } of photos) {
        assert.equal(frame.x, edge)
        assert.equal(frame.y, y)
        assert.equal(frame.width + 2 * edge, width)
        assert.equal(frame.width - image.width, 2 * photoBorder)
        assert.equal(frame.height - image.height, 2 * photoBorder)
        assert.equal(image.x, frame.x + photoBorder)
        assert.equal(image.y, frame.y + photoBorder)
        assertClose(image.width / image.height, 4 / 3)
        y += frame.height + gap
      }
      assert.equal(footer.y, y - gap)
      assert.equal(height, edge + photos.reduce((sum, { frame }) => sum + frame.height, 0) + 3 * gap + footer.height + border)
      assert.equal(caption.box.y, footer.y + caption.paddingTop)
      assert.equal(caption.box.y + caption.box.height + inset, footer.y + footer.height)
      assert.equal(caption.box.width + 2 * caption.paddingInline, layout.photoColumn.width)
    }
  }
  assert.equal(getStripLayout('4cut', 'plain').height, 644)
  assert.equal(getStripLayout('polaroid', 'plain').width, 260)
  assert.equal(getStripLayout('2cut', 'plain').height, 644)
})

await check('The actual preview projects the same desktop and mobile metrics as the scaled export', async () => {
  for (const sizeId of ['4cut', 'polaroid']) {
    const print = { ...config, sizeId, stripStyle: 'retro', selectedPhotos: [] }
    const markup = renderToStaticMarkup(react.createElement(CompositionStripPreview, {
      config: print, photos: [], participants: [], entries: {}, nowMs: NOW_MS, decorating: true,
    }))
    const style = markup.match(/<figure[^>]* style="([^"]+)"/)[1]
    const metric = (name) => Number.parseFloat(style.match(new RegExp(`--${name}:([^;]+)`))[1])
    const layout = getStripLayout(sizeId, print.stripStyle)
    const width = metric('strip-width')
    assert.equal(width, layout.width)
    assert.equal(metric('strip-mobile-width'), layout.mobileWidth)
    assert.equal(metric('strip-footer'), layout.footer.height)
    const edge = metric('strip-border') + metric('strip-inset')
    const photoBorder = metric('photo-border')
    const photoHeight = (width - 2 * (edge + photoBorder)) / metric('photo-aspect-ratio') + 2 * photoBorder
    const previewHeight = edge + 4 * photoHeight + 3 * metric('strip-gap') + metric('strip-footer') + metric('strip-border')
    assertClose(previewHeight, layout.height)
    const canvas = fakeCanvas()
    const scale = STRIP_EXPORT_WIDTH / width
    assert.deepEqual({ ...await canvas.renderStripPng(print, photos, now) }, { ok: true, blob: png, scale })
    if (sizeId === '4cut') assert.equal(scale, STRIP_EXPORT_SCALE)
    assert.deepEqual(canvas.ofKind('scale'), [{ kind: 'scale', x: scale, y: scale }])
    assert.deepEqual(canvas.ofKind('encode'), [{ kind: 'encode', width: 1200, height: Math.round(previewHeight * scale), type: 'image/png' }])
  }
})

await check('Cover crop centers landscape and portrait sources at 4:3 without stretching', () => {
  assert.deepEqual({ ...getStripCoverCrop(1200, 600) }, { x: 200, y: 0, width: 800, height: 600 })
  assert.deepEqual({ ...getStripCoverCrop(600, 1200) }, { x: 0, y: 375, width: 600, height: 450 })
  assert.deepEqual({ ...getStripCoverCrop(800, 600) }, { x: 0, y: 0, width: 800, height: 600 })
})

await check('Eight unique sticker anchors keep their corner/mid-edge ordering and stay inside the photo column', () => {
  const { photoColumn: column, sticker, stickerAnchors } = getStripLayout('4cut', 'retro')
  const positions = [[11, 5], [89, 5], [11, 95], [89, 95], [50, 5], [89, 50], [50, 95], [11, 50]]
  assert.equal(stickerAnchors.length, finalization.MAX_FINALIZED_STICKERS)
  assert.equal(STRIP_STICKER_ANCHORS, renderer.STRIP_PREVIEW_ANCHORS)
  for (const [slot, [left, top]] of positions.entries()) {
    const anchor = stickerAnchors[slot]
    assert.equal(anchor.left, `${left}%`)
    assert.equal(anchor.top, `${top}%`)
    assertClose(anchor.x, column.x + column.width * left / 100)
    assertClose(anchor.y, column.y + column.height * top / 100)
    for (const [coordinate, start, length] of [[anchor.x, column.x, column.width], [anchor.y, column.y, column.height]]) {
      assert.ok(coordinate - sticker.fontSize / 2 > start && coordinate + sticker.fontSize / 2 < start + length)
    }
  }
})

await check('Canvas paints the frame and retro borders, filters only clipped photos, and draws stickers at their shared anchors', async () => {
  const print = {
    ...config, stripStyle: 'retro', photoFilter: 'film', caption: 'Good times',
    stickers: [{ id: '11111111-1111-4111-8111-111111111111', slot: 5, emoji: '✨' }],
  }
  const layout = getStripLayout(print.sizeId, print.stripStyle, { captionLineCount: 1 })
  const canvas = fakeCanvas()
  assert.equal((await canvas.renderStripPng(print, photos, now)).blob, png)
  assert.deepEqual(canvas.ofKind('fillRect').map(({ fillStyle }) => fillStyle), [layout.borderColor, print.backgroundColor])
  assert.equal(canvas.ofKind('fill').length, 4)
  const drawn = canvas.ofKind('drawImage')
  assert.deepEqual(drawn.map(({ image }) => image), photos.map(({ image }) => image))
  assert.deepEqual(drawn.map(({ rects }) => rects.slice(0, 4)), [[200, 0, 800, 600], [0, 375, 600, 450], [0, 0, 800, 600], [0, 0, 800, 600]])
  for (const [slot, call] of drawn.entries()) {
    const { x, y, width, height } = layout.photos[slot].image
    assert.deepEqual(call.rects.slice(4), [x, y, width, height])
    assert.deepEqual(call.clips.at(-1), [x, y, width, height, layout.photoRadius])
    assert.equal(call.filter, photoFilters.PHOTO_FILTER_CSS.film)
  }
  for (const call of canvas.calls.filter(({ kind }) => ['fill', 'fillRect', 'fillText'].includes(kind))) assert.equal(call.filter, 'none')
  const [sticker, caption] = canvas.ofKind('fillText')
  assert.equal(sticker.text, '✨')
  assert.equal(sticker.x, layout.stickerAnchors[5].x)
  assert.equal(sticker.y, layout.stickerAnchors[5].y)
  assert.ok(sticker.font.startsWith(`${layout.sticker.fontSize}px `))
  assert.equal(caption.text, 'Good times')
  assert.equal(caption.fillStyle, '#1a1a1a')
})

await check('Caption normalizes and wraps within its footer, stays at 80 code units and preserves contrast', async () => {
  const { black, slate } = roomSetup.ROOM_FRAME_COLORS
  const captionPrefix = '  After   today\n'
  for (const backgroundColor of [black, slate]) {
    const print = { ...config, backgroundColor, caption: `${captionPrefix}${'W'.repeat(90)}` }
    const canvas = fakeCanvas()
    assert.equal((await canvas.renderStripPng(print, photos, now)).ok, true)
    const lines = canvas.ofKind('fillText')
    const { caption: { box, fontSize, lineHeight } } = getStripLayout(print.sizeId, print.stripStyle, { captionLineCount: lines.length })
    assert.equal(lines[0].text, 'After today')
    assert.equal(lines.slice(1).map(({ text }) => text).join(''), 'W'.repeat(80 - captionPrefix.length))
    assert.equal(lines.length, 4)
    for (const [index, { text, x, y, maxWidth, fillStyle }] of lines.entries()) {
      assert.equal(x, box.x + box.width / 2)
      assert.equal(y, box.y + (index + 0.5) * fontSize * lineHeight)
      assert.equal(maxWidth, box.width)
      assert.ok(text.length * 7 <= maxWidth)
      assert.equal(fillStyle, '#ffffff')
    }
  }
  const canvas = fakeCanvas()
  assert.equal((await canvas.renderStripPng({ ...config, caption: `${'a'.repeat(79)}😊` }, photos, now)).ok, true)
  assert.equal(canvas.ofKind('fillText').map(({ text }) => text).join(''), 'a'.repeat(79))
})

await check('Canvas follows native caption line breaks, including within unspaced text', async () => {
  const caption = 'Our friends 今日はいい天気ですね happy photo booth memories together'
  const firstBreak = caption.indexOf('ね')
  const secondBreak = caption.indexOf('memories')
  const layout = getStripLayout('4cut', 'retro', { captionLineCount: 3 })
  const textNode = { textContent: caption }
  let removed = false
  const probe = {
    style: {},
    append(node) { assert.equal(node, textNode) },
    remove() { removed = true },
  }
  const captionDocument = {
    createElement(type) { assert.equal(type, 'div'); return probe },
    createTextNode(text) { assert.equal(text, caption); return textNode },
    body: { append(element) { assert.equal(element, probe) } },
    createRange() {
      let start
      return {
        setStart(node, offset) { assert.equal(node, textNode); start = offset },
        setEnd(node, offset) { assert.equal(node, textNode); assert.equal(offset, start + 1) },
        getBoundingClientRect() {
          const top = start >= secondBreak ? 30 : start >= firstBreak ? 15 : 0
          return { top, width: caption[start] === ' ' ? 0 : 8 }
        },
      }
    },
  }
  const canvas = fakeCanvas({ captionDocument })
  assert.equal((await canvas.renderStripPng({ ...config, stripStyle: 'retro', caption }, photos, now)).ok, true)
  assert.equal(probe.style.width, `${layout.caption.box.width}px`)
  assert.equal(probe.style.overflowWrap, 'anywhere')
  assert.equal(probe.dir, 'auto')
  assert.equal(removed, true)
  assert.deepEqual(canvas.ofKind('fillText').map(({ text }) => text), [
    'Our friends 今日はいい天気です', 'ね happy photo booth', 'memories together',
  ])
  assert.equal(canvas.ofKind('encode')[0].height, Math.round(layout.height * STRIP_EXPORT_SCALE))
})

await check('Export dimensions are capped uniformly and an unlocked strip draws no date', async () => {
  const blank = fakeCanvas()
  assert.equal((await blank.renderStripPng(config, photos, now)).ok, true)
  assert.deepEqual(blank.ofKind('encode'), [{ kind: 'encode', width: 1200, height: 3513, type: 'image/png' }])
  assert.deepEqual(blank.ofKind('fillText'), [])
  const long = fakeCanvas({ glyphWidth: 200 })
  const result = await long.renderStripPng({ ...config, caption: 'W'.repeat(80) }, photos, now)
  assert.equal(result.ok, true)
  const [{ width, height }] = long.ofKind('encode')
  assert.equal(height, STRIP_EXPORT_MAX_HEIGHT)
  assert.ok(width < STRIP_EXPORT_WIDTH)
  const [{ x, y }] = long.ofKind('scale')
  assert.equal(x, y)
  assert.equal(result.scale, x)
  assert.equal(Math.round(getStripLayout('4cut', 'plain', { captionLineCount: 80 }).height * x), height)
})

await check('Preview footer, Canvas text, and filename use the locked UTC date with or without a caption', async () => {
  const lockedAt = '2026-11-14T23:55:00-05:00'
  const date = new Date(lockedAt)
  for (const caption of ['', 'Together']) {
    const print = { ...config, caption, backgroundColor: roomSetup.ROOM_FRAME_COLORS.black, frameId: 'black' }
    const layout = getStripLayout(print.sizeId, print.stripStyle, { showDate: true, captionLineCount: Number(Boolean(caption)) })
    const markup = renderToStaticMarkup(react.createElement(CompositionStripPreview, {
      config: { ...print, selectedPhotos: [] }, photos: [], participants: [], entries: {}, nowMs: NOW_MS, lockedAt,
    }))
    assert.match(markup, /<figcaption>.*<time[^>]*datetime="2026-11-15">2026-11-15<\/time><\/figcaption>/i)
    assert.match(markup, /--strip-width:220px;--strip-mobile-width:220px/)
    const canvas = fakeCanvas()
    assert.equal((await canvas.renderStripPng(print, photos, now, date)).ok, true)
    const lines = canvas.ofKind('fillText')
    const last = lines.at(-1)
    assert.equal(lines.length, caption ? 2 : 1)
    assert.deepEqual([last.text, last.x, last.y, last.fillStyle], ['2026-11-15', layout.width / 2, layout.date.y, '#ffffff'])
    assert.equal(canvas.ofKind('encode')[0].height, Math.round(layout.height * STRIP_EXPORT_SCALE))
    assert.equal(getStripFilename('MOON-47', date), `photobooth-MOON-47-${last.text}.png`)
  }
})

await check('Filename uses the provided room code and a zero-padded UTC date', () => {
  assert.equal(getStripFilename('MOON-47', new Date('2026-02-03T00:05:00.000Z')), 'photobooth-MOON-47-2026-02-03.png')
  assert.equal(getStripFilename('STAR-18', new Date('2026-01-08T23:50:00-05:00')), 'photobooth-STAR-18-2026-01-09.png')
})

await check('Missing, sparse or failed photos return retryable slot errors before allocating a canvas', async () => {
  const canvas = fakeCanvas()
  for (const [sources, code, slot] of [
    [[], 'missing_photo', 0], [photos.slice(0, 3), 'missing_photo', 3], [[photos[0], , ...photos.slice(2)], 'missing_photo', 1],
    [[{ ...photos[0], image: null }, ...photos.slice(1)], 'image_decode_failed', 0],
    [[{ ...photos[0], image: { complete: false, naturalWidth: 800, naturalHeight: 600 } }, ...photos.slice(1)], 'image_decode_failed', 0],
    [[{ ...photos[0], image: { width: 0, height: 0 } }, ...photos.slice(1)], 'image_decode_failed', 0],
  ]) {
    assert.deepEqual({ ...(await canvas.renderStripPng(config, sources, now)) }, { ok: false, code, slot, retryable: true })
  }
  assert.equal(canvas.creations, 0)
})

await check('Signed previews must be unexpired both at draw and when PNG encoding finishes', async () => {
  const expiresAtMs = NOW_MS + 1
  const sources = [...photos.slice(0, 3), { ...photos[3], expiresAtMs }]
  const expected = { ok: false, code: 'image_expired', slot: 3, retryable: true }
  let serverTime = expiresAtMs
  const canvas = fakeCanvas()
  assert.deepEqual({ ...(await canvas.renderStripPng(config, sources, () => serverTime)) }, expected)
  assert.equal(canvas.creations, 0)

  serverTime = NOW_MS
  const expiresDuringEncode = fakeCanvas({ encode(done) { serverTime = expiresAtMs; done(png) } })
  assert.deepEqual({ ...(await expiresDuringEncode.renderStripPng(config, sources, () => serverTime)) }, expected)
  assert.equal(expiresDuringEncode.ofKind('encode').length, 1)
})

await check('No document, no 2D context and an unsupported photo filter fail without encoding', async () => {
  const expected = { ok: false, code: 'canvas_unavailable', retryable: false }
  assert.deepEqual({ ...(await renderer.renderStripPng(config, photos, now)) }, expected)
  const noContext = fakeCanvas({ context: false })
  assert.deepEqual({ ...(await noContext.renderStripPng(config, photos, now)) }, expected)
  assert.deepEqual(noContext.calls, [])
  const noFilter = fakeCanvas({ supportsFilter: false })
  assert.deepEqual({ ...(await noFilter.renderStripPng({ ...config, photoFilter: 'mono' }, photos, now)) }, {
    ok: false, code: 'filter_unavailable', retryable: false,
  })
  assert.deepEqual(noFilter.calls, [])
})

await check('Draw failure, canvas taint and failed PNG encoding never return a partial or blank Blob', async () => {
  const failedDraw = fakeCanvas({ draw(image) {
    if (image === photos[2].image) throw new DOMException('Decode failed', 'InvalidStateError')
  } })
  assert.deepEqual({ ...(await failedDraw.renderStripPng(config, photos, now)) }, { ok: false, code: 'image_decode_failed', slot: 2, retryable: true })
  assert.equal(failedDraw.ofKind('drawImage').length, 3)
  assert.deepEqual(failedDraw.ofKind('encode'), [])

  const tainted = fakeCanvas({ encode() { throw new DOMException('Tainted', 'SecurityError') } })
  assert.deepEqual({ ...(await tainted.renderStripPng(config, photos, now)) }, { ok: false, code: 'canvas_tainted', retryable: true })
  const failedEncode = fakeCanvas({ encode(done) { done(null) } })
  assert.deepEqual({ ...(await failedEncode.renderStripPng(config, photos, now)) }, { ok: false, code: 'render_failed', retryable: true })
})

console.log(`\n${passed} strip-renderer test groups passed. Node layout, static preview markup and mocked Canvas 2D only.`)
