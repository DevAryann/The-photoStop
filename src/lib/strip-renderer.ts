import { CAPTURE_COMPOSITION_SLOT_COUNT, type CaptureCompositionConfigV2, type CaptureCompositionSetup } from '@/lib/capture-composition'
import { PHOTO_FILTER_CSS } from '@/lib/photo-filters'
import { FINALIZED_CAPTION_MAX_LENGTH, type PhotoStripStyle } from '@/lib/photo-strip-finalization'
import { ROOM_FRAME_COLORS } from '@/lib/room-setup'

export const STRIP_STYLE_METRICS = {
  plain: { gap: 6, inset: 8, footer: 0, border: 0, photoBorder: 0 },
  polaroid: { gap: 8, inset: 8, footer: 24, border: 0, photoBorder: 0 },
  retro: { gap: 6, inset: 12, footer: 0, border: 3, photoBorder: 2 },
} satisfies Record<PhotoStripStyle, { gap: number; inset: number; footer: number; border: number; photoBorder: number }>

const FOUR_CUT = { width: 220, mobileWidth: 208, footer: 28 }
export const STRIP_SIZE_METRICS = {
  '4cut': FOUR_CUT,
  // Reserved sizes retain the existing four-slot fallback.
  '2x2': FOUR_CUT,
  '2cut': FOUR_CUT,
  polaroid: { width: 260, mobileWidth: 220, footer: 32 },
} satisfies Record<CaptureCompositionSetup['sizeId'], typeof FOUR_CUT>

export const STRIP_EXPORT_WIDTH = 1200
export const STRIP_EXPORT_SCALE = STRIP_EXPORT_WIDTH / FOUR_CUT.width
export const STRIP_EXPORT_MAX_HEIGHT = 4096

// Four corners, then four mid-edges, relative to the entire photo column.
export const STRIP_PREVIEW_ANCHORS = [
  { label: 'top left', left: '11%', top: '5%' },
  { label: 'top right', left: '89%', top: '5%' },
  { label: 'bottom left', left: '11%', top: '95%' },
  { label: 'bottom right', left: '89%', top: '95%' },
  { label: 'top center', left: '50%', top: '5%' },
  { label: 'right center', left: '89%', top: '50%' },
  { label: 'bottom center', left: '50%', top: '95%' },
  { label: 'left center', left: '11%', top: '50%' },
] as const

const PHOTO_ASPECT_RATIO = 4 / 3
const STRIP_INK = '#1a1a1a'
const STICKER = {
  minFontSize: 14,
  maxFontSize: 32,
  fontSizePercent: 14,
  fontFamily: '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif',
  shadowOffsetY: 1,
  shadowBlur: 3,
  shadowColor: 'rgb(20 20 30 / 40%)',
}

interface StripRect { x: number; y: number; width: number; height: number }

/** The print uses the vertical wizard preview's nominal CSS pixels as its drawing units. */
export function getStripLayout(
  sizeId: CaptureCompositionSetup['sizeId'],
  stripStyle: PhotoStripStyle,
  { gallery = false, captionLineCount = 0, showDate = false } = {},
) {
  const { width, mobileWidth, footer: sizeFooter } = STRIP_SIZE_METRICS[sizeId]
  const preset = STRIP_STYLE_METRICS[stripStyle]
  const { border, photoBorder } = preset
  const inset = preset.inset + (gallery ? 0 : 2)
  const gap = gallery ? preset.gap : 2
  const edge = inset + border
  const columnWidth = width - 2 * edge
  const imageWidth = columnWidth - 2 * photoBorder
  const imageHeight = imageWidth / PHOTO_ASPECT_RATIO
  const frameHeight = imageHeight + 2 * photoBorder
  const photos = Array.from({ length: CAPTURE_COMPOSITION_SLOT_COUNT }, (_, slot) => {
    const y = edge + slot * (frameHeight + gap)
    const frame: StripRect = { x: edge, y, width: columnWidth, height: frameHeight }
    const image: StripRect = { x: edge + photoBorder, y: y + photoBorder, width: imageWidth, height: imageHeight }
    return { slot, frame, image }
  })
  const columnHeight = photos.length * frameHeight + (photos.length - 1) * gap
  const footerY = edge + columnHeight
  const footerPadding = inset + (gallery ? preset.footer : 0)
  const minFooterHeight = gallery ? footerPadding : sizeFooter + (stripStyle === 'polaroid' ? 4 : 0)
  const captionPaddingTop = gallery ? gap + 4 : 4
  const captionPaddingInline = 4
  const captionFontSize = gallery ? 14 : 12
  const captionLineHeight = gallery ? 1.5 : 1.25
  const captionHeight = captionLineCount > 0
    ? captionPaddingTop + captionFontSize * captionLineHeight * captionLineCount
    : 0
  const captionFooterHeight = Math.max(minFooterHeight, footerPadding + captionHeight)
  const date = { paddingTop: 4, fontSize: 10, lineHeight: 1.2, fontWeight: 700 }
  const dateLineHeight = date.fontSize * date.lineHeight
  const dateHeight = showDate ? date.paddingTop + dateLineHeight : 0
  const footerHeight = captionFooterHeight + dateHeight

  return {
    width, mobileWidth, height: footerY + footerHeight + border,
    inset, gap, border, photoBorder, borderColor: STRIP_INK,
    radius: gallery ? 0 : 2,
    photoRadius: gallery ? 0 : 3,
    photoAspectRatio: PHOTO_ASPECT_RATIO,
    photoColumn: { x: edge, y: edge, width: columnWidth, height: columnHeight },
    photos,
    footer: { x: border, y: footerY, width: width - 2 * border, height: footerHeight },
    caption: {
      box: {
        x: edge + captionPaddingInline, y: footerY + captionPaddingTop,
        width: columnWidth - 2 * captionPaddingInline,
        height: Math.max(0, captionFooterHeight - footerPadding - captionPaddingTop),
      },
      paddingTop: captionPaddingTop, paddingInline: captionPaddingInline,
      fontSize: captionFontSize, lineHeight: captionLineHeight, fontWeight: gallery ? 500 : 700,
    },
    date: {
      ...date, height: dateHeight,
      y: footerY + captionFooterHeight - footerPadding + date.paddingTop + dateLineHeight / 2,
    },
    sticker: {
      ...STICKER,
      fontSize: Math.min(STICKER.maxFontSize, Math.max(STICKER.minFontSize, columnWidth * STICKER.fontSizePercent / 100)),
    },
    stickerAnchors: STRIP_PREVIEW_ANCHORS.map((anchor) => ({
      ...anchor,
      x: edge + columnWidth * Number.parseInt(anchor.left, 10) / 100,
      y: edge + columnHeight * Number.parseInt(anchor.top, 10) / 100,
    })),
  }
}

export function getStripCoverCrop(width: number, height: number): StripRect {
  const cropWidth = Math.min(width, height * PHOTO_ASPECT_RATIO)
  const cropHeight = Math.min(height, width / PHOTO_ASPECT_RATIO)
  return { x: (width - cropWidth) / 2, y: (height - cropHeight) / 2, width: cropWidth, height: cropHeight }
}

export function normalizeStripCaption(caption: string) {
  return caption.trim().replace(/\s+/g, ' ')
}

export function getStripCaptionColor(backgroundColor: string) {
  const color = backgroundColor.toLowerCase()
  return color === '#000000' || color === ROOM_FRAME_COLORS.black || color === ROOM_FRAME_COLORS.slate ? '#ffffff' : STRIP_INK
}

export function getStripDate(date: Date) {
  return date.toISOString().slice(0, 10)
}

export function getStripFilename(code: string, date: Date) {
  return `photobooth-${code}-${getStripDate(date)}.png`
}

function wrapCaption(text: string, maxWidth: number, measure: (text: string) => number) {
  if (!text) return []
  const lines: string[] = []
  const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null
  let line = ''
  for (const word of text.split(' ')) {
    const candidate = line ? `${line} ${word}` : word
    if (measure(candidate) <= maxWidth) {
      line = candidate
      continue
    }
    if (line) lines.push(line)
    line = ''
    // Split overlong words without cutting emoji or combining characters in half.
    const characters = segmenter ? Array.from(segmenter.segment(word), ({ segment }) => segment) : Array.from(word)
    for (const character of characters) {
      if (line && measure(line + character) > maxWidth) {
        lines.push(line)
        line = ''
      }
      line += character
    }
  }
  if (line) lines.push(line)
  return lines
}

function getCaptionLines(
  text: string,
  { box, fontSize, lineHeight }: ReturnType<typeof getStripLayout>['caption'],
  font: string,
  ctx: CanvasRenderingContext2D,
) {
  if (!text) return []
  if (!document.body || typeof document.createRange !== 'function') {
    ctx.font = font
    return wrapCaption(text, box.width, (value) => ctx.measureText(value).width)
  }

  // Use the preview's native line breaks at its nominal width (including CJK and hyphens).
  const lineStep = fontSize * lineHeight
  const measure = document.createElement('div')
  const node = document.createTextNode(text)
  measure.dir = 'auto'
  Object.assign(measure.style, {
    position: 'fixed', visibility: 'hidden', top: '0', left: '0',
    width: `${box.width}px`, font, lineHeight: `${lineStep}px`,
    whiteSpace: 'normal', overflowWrap: 'anywhere', textAlign: 'center',
    padding: '0', border: '0', margin: '0',
  })
  measure.append(node)
  document.body.append(measure)
  try {
    const range = document.createRange()
    const lines: string[] = []
    let lineTop: number | undefined
    let lineStart = 0
    let offset = 0
    for (const character of text) {
      const start = offset
      offset += character.length
      range.setStart(node, start)
      range.setEnd(node, offset)
      const { top, width } = range.getBoundingClientRect()
      if (!width) continue
      if (lineTop === undefined) {
        lineTop = top
      } else if (top > lineTop + lineStep / 2) {
        lines.push(text.slice(lineStart, start).trimEnd().replace(/\u00ad$/u, '-'))
        lineStart = start
        lineTop = top
      }
    }
    lines.push(text.slice(lineStart))
    return lines
  } finally {
    measure.remove()
  }
}

export interface StripPhotoSource {
  image: HTMLImageElement | ImageBitmap | null
  expiresAtMs: number
}

type StripRenderError =
  | { code: 'missing_photo' | 'image_decode_failed' | 'image_expired'; slot: number; retryable: true }
  | { code: 'canvas_tainted' | 'render_failed'; retryable: true }
  | { code: 'canvas_unavailable' | 'filter_unavailable'; retryable: false }

export type StripRenderResult = { ok: true; blob: Blob; scale: number } | ({ ok: false } & StripRenderError)
type StripPngConfig = Pick<CaptureCompositionConfigV2, 'sizeId' | 'stripStyle' | 'caption' | 'backgroundColor' | 'photoFilter' | 'stickers'>

function isSecurityError(error: unknown) {
  return error !== null && typeof error === 'object' && 'name' in error && error.name === 'SecurityError'
}

/** Sources are indexed by print slot. Use `image: null` for a failed decode and the gallery's clock for expiry. */
export async function renderStripPng(
  config: StripPngConfig,
  photos: readonly (StripPhotoSource | null | undefined)[],
  getServerNow: () => number,
  lockedDate?: Date,
): Promise<StripRenderResult> {
  const sources: { image: NonNullable<StripPhotoSource['image']>; crop: StripRect; expiresAtMs: number }[] = []
  const now = getServerNow()
  for (let slot = 0; slot < CAPTURE_COMPOSITION_SLOT_COUNT; slot++) {
    const source = photos[slot]
    if (!source) return { ok: false, code: 'missing_photo', slot, retryable: true }
    const { image, expiresAtMs } = source
    if (!Number.isFinite(expiresAtMs) || !(expiresAtMs > now)) return { ok: false, code: 'image_expired', slot, retryable: true }
    if (!image || ('complete' in image && !image.complete)) return { ok: false, code: 'image_decode_failed', slot, retryable: true }
    const width = 'naturalWidth' in image ? image.naturalWidth : image.width
    const height = 'naturalHeight' in image ? image.naturalHeight : image.height
    if (!(width > 0 && height > 0)) return { ok: false, code: 'image_decode_failed', slot, retryable: true }
    sources.push({ image, crop: getStripCoverCrop(width, height), expiresAtMs })
  }

  if (typeof document === 'undefined') return { ok: false, code: 'canvas_unavailable', retryable: false }
  try {
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) return { ok: false, code: 'canvas_unavailable', retryable: false }
    const filter = PHOTO_FILTER_CSS[config.photoFilter]
    // Older browsers can accept an expando property silently and export unfiltered pixels.
    if (filter !== 'none' && typeof ctx.filter !== 'string') return { ok: false, code: 'filter_unavailable', retryable: false }

    const baseLayout = getStripLayout(config.sizeId, config.stripStyle, { showDate: Boolean(lockedDate) })
    const caption = normalizeStripCaption(config.caption.slice(0, FINALIZED_CAPTION_MAX_LENGTH).replace(/[\uD800-\uDBFF]$/u, ''))
    const fontFamily = (document.body && document.defaultView?.getComputedStyle(document.body).fontFamily) || 'system-ui, sans-serif'
    const captionFont = `${baseLayout.caption.fontWeight} ${baseLayout.caption.fontSize}px ${fontFamily}`
    canvas.dir = 'auto'
    canvas.textContent = caption
    const lines = getCaptionLines(caption, baseLayout.caption, captionFont, ctx)
    const layout = lines.length ? getStripLayout(config.sizeId, config.stripStyle, {
      captionLineCount: lines.length, showDate: Boolean(lockedDate),
    }) : baseLayout
    const scale = Math.min(STRIP_EXPORT_WIDTH / layout.width, STRIP_EXPORT_MAX_HEIGHT / layout.height)
    canvas.width = Math.min(STRIP_EXPORT_WIDTH, Math.round(layout.width * scale))
    canvas.height = Math.min(STRIP_EXPORT_MAX_HEIGHT, Math.round(layout.height * scale))
    ctx.scale(scale, scale)

    ctx.beginPath()
    ctx.roundRect(0, 0, layout.width, layout.height, layout.radius)
    ctx.clip()
    ctx.fillStyle = layout.border ? layout.borderColor : config.backgroundColor
    ctx.fillRect(0, 0, layout.width, layout.height)
    if (layout.border) {
      ctx.fillStyle = config.backgroundColor
      ctx.fillRect(layout.border, layout.border, layout.width - 2 * layout.border, layout.height - 2 * layout.border)
    }

    for (const { slot, frame, image } of layout.photos) {
      const source = sources[slot]
      if (layout.photoBorder) {
        ctx.beginPath()
        ctx.roundRect(frame.x, frame.y, frame.width, frame.height, layout.photoRadius)
        ctx.fillStyle = layout.borderColor
        ctx.fill()
      }
      ctx.save()
      ctx.beginPath()
      ctx.roundRect(image.x, image.y, image.width, image.height, layout.photoRadius)
      ctx.clip()
      ctx.filter = filter
      const { x, y, width, height } = source.crop
      try {
        ctx.drawImage(source.image, x, y, width, height, image.x, image.y, image.width, image.height)
      } catch (error) {
        if (isSecurityError(error)) throw error
        return { ok: false, code: 'image_decode_failed', slot, retryable: true }
      } finally {
        ctx.restore()
      }
    }

    ctx.save()
    const { sticker, stickerAnchors } = layout
    ctx.font = `${sticker.fontSize}px ${sticker.fontFamily}`
    ctx.fillStyle = layout.borderColor
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.shadowOffsetY = sticker.shadowOffsetY * scale
    ctx.shadowBlur = sticker.shadowBlur * scale
    ctx.shadowColor = sticker.shadowColor
    for (const { slot, emoji } of config.stickers) {
      const { x, y } = stickerAnchors[slot]
      ctx.fillText(emoji, x, y)
    }
    ctx.restore()

    if (lines.length) {
      const { box, fontSize, lineHeight } = layout.caption
      const lineStep = fontSize * lineHeight
      const firstLineY = box.y + (box.height - (lines.length - 1) * lineStep) / 2
      ctx.font = captionFont
      ctx.fillStyle = getStripCaptionColor(config.backgroundColor)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      lines.forEach((line, index) => ctx.fillText(line, box.x + box.width / 2, firstLineY + index * lineStep, box.width))
    }

    if (lockedDate) {
      const { fontSize, fontWeight, y } = layout.date
      ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`
      ctx.fillStyle = getStripCaptionColor(config.backgroundColor)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(getStripDate(lockedDate), layout.width / 2, y)
    }

    if (ctx.isContextLost?.()) return { ok: false, code: 'render_failed', retryable: true }
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!blob?.size || blob.type !== 'image/png') return { ok: false, code: 'render_failed', retryable: true }
    const finishedAt = getServerNow()
    const expiredSlot = sources.findIndex(({ expiresAtMs }) => !(expiresAtMs > finishedAt))
    if (expiredSlot !== -1) return { ok: false, code: 'image_expired', slot: expiredSlot, retryable: true }
    return { ok: true, blob, scale }
  } catch (error) {
    return { ok: false, code: isSecurityError(error) ? 'canvas_tainted' : 'render_failed', retryable: true }
  }
}
