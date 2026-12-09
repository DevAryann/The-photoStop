import {
  CAPTURE_COMPOSITION_SLOT_COUNT,
  isCaptureCompositionConfig,
  isCaptureCompositionRecord,
  isCaptureCompositionRevision,
  isCaptureCompositionSetupId,
  type CaptureCompositionConfigV2,
  type CaptureCompositionRecord,
  type CaptureCompositionSetup,
} from '@/lib/capture-composition'
import {
  FINALIZED_BACKGROUND_COLORS,
  FINALIZED_CAPTION_MAX_LENGTH,
  FINALIZED_PHOTO_FILTERS,
  FINALIZED_STRIP_STYLES,
  type PhotoStripRenderConfig,
} from '@/lib/photo-strip-finalization'
import { readRoomSetup, restoreRoomSetup, ROOM_FRAME_COLORS } from '@/lib/room-setup'

type DraftSnapshot = Pick<CaptureCompositionRecord, 'revision' | 'config'>
export type EditableCompositionConfig = Omit<CaptureCompositionConfigV2, 'schemaVersion' | keyof CaptureCompositionSetup>
  & Partial<CaptureCompositionSetup>

const DEFAULT_CONFIG: PhotoStripRenderConfig = {
  backgroundColor: ROOM_FRAME_COLORS.white,
  stripStyle: 'plain',
  photoFilter: 'original',
  caption: '',
  stickers: [],
}

// The older draft panel still offers these fixed presets as frame choices.
const LEGACY_BACKGROUND_FRAME_IDS = {
  '#ffffff': 'white', '#000000': 'black', '#faf8f3': 'cream', '#d4f1f0': 'mint', '#fde8e8': 'pink',
} as const satisfies Record<(typeof FINALIZED_BACKGROUND_COLORS)[number], CaptureCompositionSetup['frameId']>

function getGalleryRoomCode() {
  if (typeof window === 'undefined') return undefined
  const segment = /(?:^|\/)room\/([^/]+)\/gallery\/?$/.exec(window.location?.pathname)?.[1]
  try {
    return segment && decodeURIComponent(segment)
  } catch {
    return undefined
  }
}

export function resolveCaptureCompositionSetup(config: Partial<CaptureCompositionSetup>, roomCode?: string): CaptureCompositionSetup {
  const boothId = isCaptureCompositionSetupId('boothId', config.boothId) ? config.boothId : undefined
  const sizeId = isCaptureCompositionSetupId('sizeId', config.sizeId) ? config.sizeId : undefined
  const frameId = isCaptureCompositionSetupId('frameId', config.frameId) ? config.frameId : undefined
  if (boothId && sizeId && frameId) return { boothId, sizeId, frameId }

  // The gallery's room code keys the pre-shoot snapshot for unversioned drafts.
  const code = roomCode ?? getGalleryRoomCode()
  const setup = restoreRoomSetup(code ? readRoomSetup(code) : null, null, 'active')
  return { boothId: boothId ?? setup.boothId, sizeId: sizeId ?? setup.sizeId, frameId: frameId ?? setup.frameId }
}

export function createCaptureCompositionDraft(snapshot: DraftSnapshot, confirmed = snapshot.revision > 0) {
  const stored = snapshot.config ?? DEFAULT_CONFIG
  const { backgroundColor, stripStyle, photoFilter, caption, stickers } = stored
  const versioned = 'schemaVersion' in stored
  const selectedPhotos = versioned ? stored.selectedPhotos
    : Array.from({ length: CAPTURE_COMPOSITION_SLOT_COUNT }, (_, slot) => ({ moment: slot + 1, position: 'A' as const, slot }))
  const config: EditableCompositionConfig = {
    backgroundColor, stripStyle, photoFilter, caption, stickers, selectedPhotos,
    ...(versioned && { boothId: stored.boothId, sizeId: stored.sizeId, frameId: stored.frameId }),
  }
  // Revision zero suggests four photos, but those choices haven't been saved yet.
  const savedConfig = snapshot.config ? config : { ...config, selectedPhotos: [] }
  return { revision: snapshot.revision, savedConfig, config, confirmed }
}

export type CaptureCompositionDraft = ReturnType<typeof createCaptureCompositionDraft>

export function isCaptureCompositionDirty({ config, savedConfig }: CaptureCompositionDraft) {
  return config.boothId !== savedConfig.boothId || config.sizeId !== savedConfig.sizeId || config.frameId !== savedConfig.frameId ||
    config.backgroundColor !== savedConfig.backgroundColor || config.stripStyle !== savedConfig.stripStyle ||
    config.photoFilter !== savedConfig.photoFilter || config.caption !== savedConfig.caption ||
    config.stickers.length !== savedConfig.stickers.length ||
    config.stickers.some(({ id, emoji, slot }) => {
      const saved = savedConfig.stickers.find((sticker) => sticker.slot === slot)
      return !saved || id !== saved.id || emoji !== saved.emoji
    }) ||
    config.selectedPhotos.length !== savedConfig.selectedPhotos.length ||
    config.selectedPhotos.some(({ moment, position, slot }, index) => {
      const saved = savedConfig.selectedPhotos[index]
      return moment !== saved.moment || position !== saved.position || slot !== saved.slot
    })
}

// The hook uses the opaque session ID to check replies. Writes resolve the session on the server.
export function buildCaptureCompositionBody(_sessionId: string, draft: CaptureCompositionDraft) {
  const { config, savedConfig } = draft
  const { stripStyle, photoFilter, caption, selectedPhotos, stickers } = config
  const setup = resolveCaptureCompositionSetup(config)
  const legacyChoice = config.frameId === savedConfig.frameId && config.backgroundColor !== savedConfig.backgroundColor
    ? FINALIZED_BACKGROUND_COLORS.find((color) => color === config.backgroundColor)
    : undefined
  const frameId = legacyChoice ? LEGACY_BACKGROUND_FRAME_IDS[legacyChoice] : setup.frameId
  const bodyConfig: CaptureCompositionConfigV2 = {
    schemaVersion: 2,
    boothId: setup.boothId,
    sizeId: setup.sizeId,
    frameId,
    backgroundColor: ROOM_FRAME_COLORS[frameId],
    stripStyle: FINALIZED_STRIP_STYLES.includes(stripStyle) ? stripStyle : DEFAULT_CONFIG.stripStyle,
    photoFilter: FINALIZED_PHOTO_FILTERS.includes(photoFilter) ? photoFilter : DEFAULT_CONFIG.photoFilter,
    selectedPhotos: selectedPhotos.map(({ moment, position, slot }) => ({ moment, position, slot })),
    stickers: stickers.map(({ id, emoji, slot }) => ({ id, emoji, slot })),
    caption,
  }
  return {
    config: bodyConfig,
    expectedRevision: draft.revision,
  }
}

export function getCompositionCaptionError(caption: string) {
  if (caption.length > FINALIZED_CAPTION_MAX_LENGTH) return `Use up to ${FINALIZED_CAPTION_MAX_LENGTH} characters.`
  if (!isCaptureCompositionConfig({ ...DEFAULT_CONFIG, caption })) return 'Remove unsupported characters from the caption.'
  return null
}

export type CaptureCompositionReply =
  | ({ status: 'ready'; draft: DraftSnapshot } & ({ locked: false } | { locked: true; lockedAt: string }))
  | { status: 'conflict'; draft: DraftSnapshot }
  | { status: 'room_access_denied' | 'composition_locked' | 'composition_not_ready' | 'session_changed' |
      'invalid_render_config' | 'retryable' | 'unavailable' }

export type FinalizeCaptureCompositionReply = CaptureCompositionReply | { status: 'host_required' | 'revision_conflict' }

export function parseCaptureCompositionReply(
  status: number, body: unknown, sessionId: string, deadlineMs: number, expectedRevision?: number
): CaptureCompositionReply {
  if (status === 401) return { status: 'room_access_denied' }
  if (status === 503) return { status: 'retryable' }

  if (status === 200 && isCaptureCompositionRecord(body) && Object.keys(body).length === 6 &&
    body.status === 'ready' && body.sessionId === sessionId.toLowerCase() &&
    Date.parse(body.expiresAt) === deadlineMs &&
    (expectedRevision === undefined || (body.revision === expectedRevision + 1 && body.config && 'schemaVersion' in body.config))) {
    const draft = { revision: body.revision, config: body.config }
    return body.lockedAt === null ? { status: 'ready', draft, locked: false }
      : { status: 'ready', draft, locked: true, lockedAt: body.lockedAt }
  }

  if (body && typeof body === 'object' && !Array.isArray(body) && 'code' in body &&
    'error' in body && typeof body.error === 'string') {
    const { code } = body
    if (status === 409) {
      if (code === 'composition_locked' || code === 'composition_not_ready' || code === 'session_changed') {
        return { status: code }
      }
      if (code === 'revision_conflict' && expectedRevision !== undefined && Object.keys(body).length === 4 &&
        'revision' in body && 'config' in body) {
        const { revision, config } = body
        if (isCaptureCompositionRevision(revision) && revision !== expectedRevision &&
          ((revision === 0 && config === null) || (revision > 0 && isCaptureCompositionConfig(config)))) {
          return { status: 'conflict', draft: { revision, config } }
        }
      }
    }
    if (status === 400 && code === 'invalid_render_config' && expectedRevision !== undefined) return { status: code }
  }

  return { status: 'unavailable' }
}

export function parseFinalizeCaptureCompositionReply(
  status: number, body: unknown, sessionId: string, deadlineMs: number, expectedRevision: number
): FinalizeCaptureCompositionReply {
  const result = parseCaptureCompositionReply(status, body, sessionId, deadlineMs)
  if (status === 200) {
    return result.status === 'ready' && result.locked && result.draft.revision === expectedRevision && Date.parse(result.lockedAt) < deadlineMs
      ? result : { status: 'unavailable' }
  }
  if (body && typeof body === 'object' && 'code' in body && 'error' in body && typeof body.error === 'string') {
    if (status === 403 && body.code === 'host_required') return { status: 'host_required' }
    if (status === 409 && body.code === 'revision_conflict') return { status: 'revision_conflict' }
    if (status === 400 && body.code === 'invalid_render_config') return { status: 'invalid_render_config' }
  }
  return result
}
