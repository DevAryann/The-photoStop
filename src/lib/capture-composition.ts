import type { CaptureGalleryPhoto } from '@/lib/capture-gallery'
import { CAPTURE_MOMENT_COUNT, isCaptureSessionPosition, type CaptureSessionPosition } from '@/lib/capture-session'
import { isPhotoStripRenderConfig, type PhotoStripRenderConfig } from '@/lib/photo-strip-finalization'
import { isUuid } from '@/lib/webrtc-signaling'

export const CAPTURE_COMPOSITION_SLOT_COUNT = 4

export interface SelectedPhoto {
  moment: number
  position: CaptureSessionPosition
  slot: number
}

export interface CaptureCompositionConfigV2 extends PhotoStripRenderConfig {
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
const STICKER_FIELDS = ['id', 'emoji', 'slot']
const SELECTION_FIELDS = ['moment', 'position', 'slot']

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
  if (!(
    isPhotoStripRenderConfig(value) &&
    !Array.isArray(value) &&
    CONFIG_FIELDS.every((field) => Object.hasOwn(value, field)) &&
    // PostgreSQL jsonb requires valid Unicode and cannot store NUL.
    !value.caption.includes('\u0000') &&
    !/[\uD800-\uDFFF]/u.test(value.caption) &&
    [...value.stickers].every((sticker) => sticker && !Array.isArray(sticker) &&
      Object.keys(sticker).length === STICKER_FIELDS.length &&
      STICKER_FIELDS.every((field) => Object.hasOwn(sticker, field)))
  )) return false

  const fieldCount = Object.keys(value).length
  if (!('schemaVersion' in value)) return fieldCount === CONFIG_FIELDS.length
  return value.schemaVersion === 2 && fieldCount === CONFIG_FIELDS.length + 2 &&
    Object.hasOwn(value, 'schemaVersion') && Object.hasOwn(value, 'selectedPhotos') &&
    'selectedPhotos' in value && isPhotoSelection(value.selectedPhotos)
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
