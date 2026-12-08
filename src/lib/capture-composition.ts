import type { CaptureGalleryPhoto } from '@/lib/capture-gallery'
import { CAPTURE_MOMENT_COUNT, isCaptureSessionPosition, type CaptureSessionPosition } from '@/lib/capture-session'
import { isPhotoStripRenderConfig, type PhotoStripRenderConfig } from '@/lib/photo-strip-finalization'
import { BOOTH_IDS, FRAME_IDS, ROOM_FRAME_COLORS, SIZE_IDS } from '@/lib/room-setup'
import { isUuid } from '@/lib/webrtc-signaling'

export const CAPTURE_COMPOSITION_SLOT_COUNT = 4

const COMPOSITION_SETUP_IDS = {
  boothId: BOOTH_IDS,
  // The config reserves these two sizes; room setup only offers the ready sizes.
  sizeId: [...SIZE_IDS, '2x2', '2cut'],
  frameId: FRAME_IDS,
} as const

export type CaptureCompositionSetup = {
  [Field in keyof typeof COMPOSITION_SETUP_IDS]: (typeof COMPOSITION_SETUP_IDS)[Field][number]
}

export interface SelectedPhoto {
  moment: number
  position: CaptureSessionPosition
  slot: number
}

export interface CaptureCompositionConfigV2 extends PhotoStripRenderConfig, CaptureCompositionSetup {
  schemaVersion: 2
  selectedPhotos: SelectedPhoto[]
}

type CaptureCompositionConfig = PhotoStripRenderConfig | CaptureCompositionConfigV2

export interface CaptureCompositionRecord {
  status: 'ready' | 'not_ready' | 'revision_conflict'
  sessionId: string | null
  revision: number
  config: CaptureCompositionConfig | null
  lockedAt: string | null
  expiresAt: string
}

const CONFIG_FIELDS = ['backgroundColor', 'stripStyle', 'photoFilter', 'stickers', 'caption']
const CONFIG_V2_FIELDS = [...CONFIG_FIELDS, 'schemaVersion', 'boothId', 'sizeId', 'frameId', 'selectedPhotos']
const STICKER_FIELDS = ['id', 'emoji', 'slot']
const SELECTION_FIELDS = ['moment', 'position', 'slot']

export function isCaptureCompositionSetupId<Field extends keyof CaptureCompositionSetup>(
  field: Field, value: unknown,
): value is CaptureCompositionSetup[Field] {
  return typeof value === 'string' && COMPOSITION_SETUP_IDS[field].some((id) => id === value)
}

function isPhotoSelection(value: unknown): value is SelectedPhoto[] {
  if (!Array.isArray(value) || value.length !== CAPTURE_COMPOSITION_SLOT_COUNT) return false
  const pairs = new Set<string>()
  const slots = new Set<number>()
  for (const photo of value) {
    if (!photo || typeof photo !== 'object' || Array.isArray(photo) ||
      Object.keys(photo).length !== SELECTION_FIELDS.length ||
      !SELECTION_FIELDS.every((field) => Object.hasOwn(photo, field))) return false

    const { moment, position, slot } = photo as Partial<SelectedPhoto>
    if (typeof moment !== 'number' || !Number.isInteger(moment) || moment < 1 || moment > CAPTURE_MOMENT_COUNT ||
      !isCaptureSessionPosition(position) || typeof slot !== 'number' || !Number.isInteger(slot) ||
      slot < 0 || slot >= CAPTURE_COMPOSITION_SLOT_COUNT) return false

    const pair = `${moment}:${position}`
    if (pairs.has(pair) || slots.has(slot)) return false
    pairs.add(pair)
    slots.add(slot)
  }
  return true
}

export function isCaptureCompositionConfig(value: unknown): value is CaptureCompositionConfig {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const config = value as Partial<CaptureCompositionConfigV2>
  const versioned = 'schemaVersion' in config
  const fields = versioned ? CONFIG_V2_FIELDS : CONFIG_FIELDS
  if (Object.keys(config).length !== fields.length || !fields.every((field) => Object.hasOwn(config, field))) return false

  if (versioned && (
    config.schemaVersion !== 2 ||
    !isCaptureCompositionSetupId('boothId', config.boothId) ||
    !isCaptureCompositionSetupId('sizeId', config.sizeId) ||
    !isCaptureCompositionSetupId('frameId', config.frameId) ||
    config.backgroundColor !== ROOM_FRAME_COLORS[config.frameId] ||
    !isPhotoSelection(config.selectedPhotos)
  )) return false

  // The v2 frame already fixes the colour. Reuse the classic checks for the other render fields.
  const renderConfig = versioned ? { ...config, backgroundColor: ROOM_FRAME_COLORS.white } : config
  return isPhotoStripRenderConfig(renderConfig) &&
    // PostgreSQL jsonb requires valid Unicode and cannot store NUL.
    !renderConfig.caption.includes('\u0000') &&
    !/[\uD800-\uDFFF]/u.test(renderConfig.caption) &&
    [...renderConfig.stickers].every((sticker) => sticker && !Array.isArray(sticker) &&
      Object.keys(sticker).length === STICKER_FIELDS.length &&
      STICKER_FIELDS.every((field) => Object.hasOwn(sticker, field)))
}

export function findCaptureCompositionPhoto(photos: CaptureGalleryPhoto[], { moment, position }: SelectedPhoto) {
  return photos.find((photo) => photo.captureIndex === moment && photo.ref.position === position)
}

export function isCaptureCompositionRevision(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 2_147_483_647
}

export function isCaptureCompositionRecord(value: unknown): value is CaptureCompositionRecord {
  if (!value || typeof value !== 'object') return false
  const record = value as Partial<CaptureCompositionRecord>
  if (
    (record.status !== 'ready' && record.status !== 'not_ready' && record.status !== 'revision_conflict') ||
    (record.sessionId === null ? record.status !== 'not_ready' : !isUuid(record.sessionId)) ||
    !isCaptureCompositionRevision(record.revision) ||
    typeof record.expiresAt !== 'string' || !Number.isFinite(Date.parse(record.expiresAt))
  ) return false

  if (record.revision === 0) return record.config === null && record.lockedAt === null
  return record.status !== 'not_ready' && isCaptureCompositionConfig(record.config) && (
    record.lockedAt === null || (record.status === 'ready' && typeof record.lockedAt === 'string' &&
      Number.isFinite(Date.parse(record.lockedAt)))
  )
}
