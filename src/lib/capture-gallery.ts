import {
  CAPTURE_MOMENT_COUNT,
  isCaptureSessionPosition,
  type CaptureSessionPosition,
  type SynchronizedCaptureState,
} from '@/lib/capture-session'
import { MAX_SHARED_PHOTO_BYTES } from '@/lib/shared-photos'
import { isUuid } from '@/lib/webrtc-signaling'

export const CAPTURE_GALLERY_PHOTO_COUNT = CAPTURE_MOMENT_COUNT * 2
export const GALLERY_PREVIEW_TTL_SECONDS = 300
export const GALLERY_PREVIEW_SAFETY_MS = 2_000
export const GALLERY_RETRY_COOLDOWN_MS = 2_000
export const GALLERY_POLL_INTERVAL_MS = 10_000

/** Correlation only. Neither field grants access to a photograph. */
export interface GalleryPhotoRef {
  attemptId: string
  position: CaptureSessionPosition
}

export interface CaptureGalleryPhoto {
  ref: GalleryPhotoRef
  captureIndex: number
  capturedAt: string
  widthPx: number
  heightPx: number
  fileSizeBytes: number
}

export interface CaptureGalleryAccess {
  roomState: 'waiting' | 'active' | 'ended'
  expiresAt: string
  serverTimeMs: number
}

export interface CaptureGallerySnapshot extends CaptureGalleryAccess {
  sessionId: string
  captureRevision: number
  participantPosition: CaptureSessionPosition
  isHost: boolean
  participants: Array<{ position: CaptureSessionPosition; label: string }>
  photos: CaptureGalleryPhoto[]
}

export type CaptureGalleryResponse =
  | { status: 'ready'; gallery: CaptureGallerySnapshot }
  | (CaptureGalleryAccess & {
      status: 'empty' | 'not_ready'
      sessionId: string | null
    })

export interface CaptureGalleryFailure {
  error: string
  code: string
}

export type CaptureGalleryPreview =
  | {
      ref: GalleryPhotoRef
      status: 'ready'
      url: string
      expiresAt: string
      mimeType: 'image/jpeg'
    }
  | { ref: GalleryPhotoRef; status: 'unavailable' }

export interface CaptureGalleryPreviewResponse {
  sessionId: string
  serverTimeMs: number
  previews: CaptureGalleryPreview[]
}

export class CaptureGalleryRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string
  ) {
    super(message)
    this.name = 'CaptureGalleryRequestError'
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function hasOnlyKeys(value: Record<string, unknown>, keys: string[]) {
  return Object.keys(value).every((key) => keys.includes(key))
}

function isTimestamp(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value))
}

export function galleryPhotoKey(ref: GalleryPhotoRef) {
  return `${ref.attemptId}:${ref.position}`
}

export function isGalleryPhotoRef(value: unknown): value is GalleryPhotoRef {
  return (
    isRecord(value) &&
    hasOnlyKeys(value, ['attemptId', 'position']) &&
    isUuid(value.attemptId) &&
    isCaptureSessionPosition(value.position)
  )
}

export function parseGalleryPreviewRequest(value: unknown): {
  sessionId: string
  photoRefs: GalleryPhotoRef[]
} | null {
  if (
    !isRecord(value) ||
    !hasOnlyKeys(value, ['sessionId', 'photoRefs']) ||
    !isUuid(value.sessionId) ||
    !Array.isArray(value.photoRefs) ||
    value.photoRefs.length < 1 ||
    value.photoRefs.length > CAPTURE_GALLERY_PHOTO_COUNT ||
    !value.photoRefs.every(isGalleryPhotoRef)
  ) return null

  const refs = value.photoRefs as GalleryPhotoRef[]
  if (new Set(refs.map(galleryPhotoKey)).size !== refs.length) return null
  return { sessionId: value.sessionId, photoRefs: refs }
}

function isAccess(value: Record<string, unknown>) {
  return (
    (value.roomState === 'waiting' || value.roomState === 'active' || value.roomState === 'ended') &&
    isTimestamp(value.expiresAt) &&
    typeof value.serverTimeMs === 'number' &&
    Number.isFinite(value.serverTimeMs)
  )
}

function isGalleryPhoto(value: unknown): value is CaptureGalleryPhoto {
  if (!isRecord(value)) return false
  return (
    isGalleryPhotoRef(value.ref) &&
    Number.isInteger(value.captureIndex) &&
    Number(value.captureIndex) >= 1 &&
    Number(value.captureIndex) <= CAPTURE_MOMENT_COUNT &&
    isTimestamp(value.capturedAt) &&
    Number.isSafeInteger(value.widthPx) && Number(value.widthPx) > 0 &&
    Number.isSafeInteger(value.heightPx) && Number(value.heightPx) > 0 &&
    Number.isSafeInteger(value.fileSizeBytes) &&
    Number(value.fileSizeBytes) > 0 && Number(value.fileSizeBytes) <= MAX_SHARED_PHOTO_BYTES
  )
}

export function isCaptureGalleryResponse(value: unknown): value is CaptureGalleryResponse {
  if (!isRecord(value)) return false
  if (value.status === 'empty' || value.status === 'not_ready') {
    return isAccess(value) && (value.sessionId === null || isUuid(value.sessionId))
  }
  if (value.status !== 'ready' || !isRecord(value.gallery)) return false
  const gallery = value.gallery
  if (
    !isAccess(gallery) ||
    !isUuid(gallery.sessionId) ||
    !Number.isSafeInteger(gallery.captureRevision) || Number(gallery.captureRevision) < 1 ||
    !isCaptureSessionPosition(gallery.participantPosition) ||
    typeof gallery.isHost !== 'boolean' ||
    !Array.isArray(gallery.participants) || gallery.participants.length !== 2 ||
    !gallery.participants.every((member, index) =>
      isRecord(member) && member.position === (index === 0 ? 'A' : 'B') &&
      typeof member.label === 'string' && member.label.length > 0 && member.label.length <= 64
    ) ||
    !Array.isArray(gallery.photos) || gallery.photos.length !== CAPTURE_GALLERY_PHOTO_COUNT ||
    !gallery.photos.every(isGalleryPhoto)
  ) return false

  const photos = gallery.photos as CaptureGalleryPhoto[]
  return (
    new Set(photos.map((photo) => galleryPhotoKey(photo.ref))).size === photos.length &&
    photos.every((photo, index) =>
      photo.captureIndex === Math.floor(index / 2) + 1 &&
      photo.ref.position === (index % 2 === 0 ? 'A' : 'B') &&
      photo.ref.attemptId === photos[index - (index % 2)].ref.attemptId
    ) &&
    new Set(photos.filter((_, index) => index % 2 === 0).map((photo) => photo.ref.attemptId)).size === CAPTURE_MOMENT_COUNT
  )
}

export function isCaptureGalleryPreviewResponse(value: unknown): value is CaptureGalleryPreviewResponse {
  if (
    !isRecord(value) || !isUuid(value.sessionId) ||
    typeof value.serverTimeMs !== 'number' || !Number.isFinite(value.serverTimeMs) ||
    !Array.isArray(value.previews) || value.previews.length < 1 ||
    value.previews.length > CAPTURE_GALLERY_PHOTO_COUNT
  ) return false

  const valid = value.previews.every((preview) => {
    if (!isRecord(preview) || !isGalleryPhotoRef(preview.ref)) return false
    if (preview.status === 'unavailable') return true
    if (
      preview.status !== 'ready' || preview.mimeType !== 'image/jpeg' ||
      !isTimestamp(preview.expiresAt) || typeof preview.url !== 'string'
    ) return false
    try {
      const url = new URL(preview.url)
      return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password
    } catch {
      return false
    }
  })
  return valid && new Set(
    (value.previews as CaptureGalleryPreview[]).map((preview) => galleryPhotoKey(preview.ref))
  ).size === value.previews.length
}

/** Clip new bearer URLs to the original deadline, never renew the room. */
export function getGalleryPreviewTtlSeconds(expiresAt: string, serverTimeMs: number) {
  const remainingMs = Date.parse(expiresAt) - serverTimeMs - GALLERY_PREVIEW_SAFETY_MS
  if (!Number.isFinite(remainingMs)) return 0
  return Math.max(0, Math.min(GALLERY_PREVIEW_TTL_SECONDS, Math.floor(remainingMs / 1_000)))
}

/** Short-lived URLs need a proportionately smaller renewal margin. */
export function galleryPreviewNeedsRefresh(expiresAtMs: number, issuedAtMs: number, nowMs: number) {
  const margin = Math.min(30_000, Math.max(0, (expiresAtMs - issuedAtMs) / 5))
  return nowMs >= expiresAtMs - margin
}

/** A handoff is offered only after authoritative completion and upload cleanup. */
export function canOpenCaptureGallery(state: SynchronizedCaptureState | null) {
  if (!state || state.phase !== 'completed' || state.completedMomentCount !== CAPTURE_MOMENT_COUNT) return false
  const moments = [...state.moments].sort((a, b) => a.captureIndex - b.captureIndex)
  return moments.length === CAPTURE_MOMENT_COUNT && moments.every((moment, index) =>
    moment.captureIndex === index + 1 && moment.status === 'complete' &&
    moment.attempt?.resultState === 'complete' && moment.attempt.photos.length === 2 &&
    ['A', 'B'].every((position) => moment.attempt!.photos.filter((photo) =>
      photo.position === position && photo.status === 'verified'
    ).length === 1)
  )
}
