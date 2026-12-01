import { isPhotoStripRenderConfig, type PhotoStripRenderConfig } from '@/lib/photo-strip-finalization'
import { isUuid } from '@/lib/webrtc-signaling'

export interface CaptureCompositionRecord {
  status: 'ready' | 'not_ready' | 'revision_conflict'
  sessionId: string | null
  revision: number
  config: PhotoStripRenderConfig | null
  lockedAt: string | null
  expiresAt: string
}

const CONFIG_FIELDS = ['backgroundColor', 'stripStyle', 'photoFilter', 'stickers', 'caption']
const STICKER_FIELDS = ['id', 'emoji', 'slot']

export function isCaptureCompositionConfig(value: unknown): value is PhotoStripRenderConfig {
  return (
    isPhotoStripRenderConfig(value) &&
    !Array.isArray(value) &&
    Object.keys(value).length === CONFIG_FIELDS.length &&
    CONFIG_FIELDS.every((field) => Object.hasOwn(value, field)) &&
    // PostgreSQL jsonb requires valid Unicode and cannot store NUL.
    !value.caption.includes('\u0000') &&
    !/[\uD800-\uDFFF]/u.test(value.caption) &&
    [...value.stickers].every((sticker) => sticker && !Array.isArray(sticker) &&
      Object.keys(sticker).length === STICKER_FIELDS.length &&
      STICKER_FIELDS.every((field) => Object.hasOwn(sticker, field)))
  )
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
