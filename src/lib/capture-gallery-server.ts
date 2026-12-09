import 'server-only'
import { hashCapability } from '@/lib/capability'
import {
  CaptureGalleryRequestError,
  CAPTURE_GALLERY_PHOTO_COUNT,
  galleryPhotoKey,
  getGalleryPreviewTtlSeconds,
  type CaptureGalleryPhoto,
  type CaptureGalleryPreviewResponse,
  type CaptureGalleryResponse,
  type GalleryPhotoRef,
} from '@/lib/capture-gallery'
import { CAPTURE_MOMENT_COUNT, isCaptureSessionPosition } from '@/lib/capture-session'
import type { AuthorizedRoomCapability } from '@/lib/room-validation'
import { MAX_SHARED_PHOTO_BYTES, SHARED_PHOTO_BUCKET } from '@/lib/shared-photos'
import { createAdminClient } from '@/lib/supabase/admin'
import { isUuid } from '@/lib/webrtc-signaling'

interface GallerySessionRow {
  id: string
  opaque_id: string
  room_id: string
  is_current: boolean
  phase: string
  revision: number
}
interface GalleryMemberRow { session_id: string; room_id: string; participant_id: string; position: string }
interface GalleryMomentRow { id: string; session_id: string; capture_index: number }
interface GalleryAttemptRow { id: string; opaque_id: string; session_id: string; moment_id: string; result_state: string }
interface GalleryImageRow {
  session_id: string
  attempt_id: string
  participant_id: string
  storage_path: string
  upload_status: string
  width_px: number | null
  height_px: number | null
  file_size_bytes: number | string | null
  captured_at: string | null
}
interface GallerySource { photo: CaptureGalleryPhoto; storagePath: string }

/** Validate history instead of silently choosing the latest complete attempt. */
export function resolveCaptureGallerySources({
  session, members, moments, attempts, images, roomId, participantId,
}: {
  session: GallerySessionRow
  members: GalleryMemberRow[]
  moments: GalleryMomentRow[]
  attempts: GalleryAttemptRow[]
  images: GalleryImageRow[]
  roomId: string
  participantId: string
}): { participantPosition: 'A' | 'B'; sources: GallerySource[] } | null {
  if (
    session.room_id !== roomId || !session.is_current || session.phase !== 'completed' ||
    !isUuid(session.id) || !isUuid(session.opaque_id) ||
    !Number.isSafeInteger(session.revision) || session.revision < 1 ||
    members.length !== 2 || moments.length !== CAPTURE_MOMENT_COUNT ||
    members.some((member) => member.session_id !== session.id || member.room_id !== roomId ||
      !isUuid(member.participant_id) || !isCaptureSessionPosition(member.position)) ||
    new Set(members.map((member) => member.position)).size !== 2 ||
    new Set(members.map((member) => member.participant_id)).size !== 2
  ) return null

  const participantPosition = members.find((member) => member.participant_id === participantId)?.position
  if (!isCaptureSessionPosition(participantPosition)) return null
  const orderedMoments = [...moments].sort((a, b) => a.capture_index - b.capture_index)
  if (new Set(moments.map((moment) => moment.id)).size !== CAPTURE_MOMENT_COUNT || orderedMoments.some((moment, index) =>
    !isUuid(moment.id) || moment.session_id !== session.id || moment.capture_index !== index + 1
  )) return null

  const completeAttempts = attempts.filter((attempt) => attempt.result_state === 'complete')
  if (
    completeAttempts.length !== CAPTURE_MOMENT_COUNT ||
    new Set(completeAttempts.map((attempt) => attempt.id)).size !== CAPTURE_MOMENT_COUNT ||
    new Set(completeAttempts.map((attempt) => attempt.opaque_id)).size !== CAPTURE_MOMENT_COUNT ||
    completeAttempts.some((attempt) => attempt.session_id !== session.id ||
      !isUuid(attempt.id) || !isUuid(attempt.opaque_id))
  ) return null

  const sources: GallerySource[] = []
  for (const moment of orderedMoments) {
    const completed = completeAttempts.filter((attempt) => attempt.moment_id === moment.id)
    if (completed.length !== 1) return null
    const attempt = completed[0]
    const pair = images.filter((image) => image.attempt_id === attempt.id)
    if (pair.length !== 2) return null
    for (const position of ['A', 'B'] as const) {
      const member = members.find((candidate) => candidate.position === position)!
      const owned = pair.filter((image) => image.participant_id === member.participant_id)
      if (owned.length !== 1) return null
      const image = owned[0]
      const size = typeof image.file_size_bytes === 'string' ? Number(image.file_size_bytes) : image.file_size_bytes
      const prefix = `capture-sessions/${session.opaque_id}/`
      if (
        image.session_id !== session.id || image.upload_status !== 'verified' ||
        !Number.isSafeInteger(image.width_px) || Number(image.width_px) <= 0 ||
        !Number.isSafeInteger(image.height_px) || Number(image.height_px) <= 0 ||
        !Number.isSafeInteger(size) || Number(size) <= 0 || Number(size) > MAX_SHARED_PHOTO_BYTES ||
        typeof image.captured_at !== 'string' || !Number.isFinite(Date.parse(image.captured_at)) ||
        typeof image.storage_path !== 'string' || !image.storage_path.startsWith(prefix) ||
        !image.storage_path.endsWith('.jpg') || !isUuid(image.storage_path.slice(prefix.length, -4))
      ) return null
      sources.push({
        photo: {
          ref: { attemptId: attempt.opaque_id, position },
          captureIndex: moment.capture_index,
          capturedAt: image.captured_at,
          widthPx: image.width_px!,
          heightPx: image.height_px!,
          fileSizeBytes: Number(size),
        },
        storagePath: image.storage_path,
      })
    }
  }
  if (new Set(sources.map((source) => source.storagePath)).size !== CAPTURE_GALLERY_PHOTO_COUNT) return null
  return { participantPosition, sources }
}

interface LoadGalleryOptions {
  roomCode: string
  capability: string
  access: AuthorizedRoomCapability
  expectedSessionId?: string
}

function accessDenied(): never {
  throw new CaptureGalleryRequestError('Room access is unavailable.', 401, 'room_access_denied')
}

async function checkDatabaseAccess(
  supabase: ReturnType<typeof createAdminClient>,
  options: LoadGalleryOptions
) {
  const { data, error } = await supabase.rpc('get_synchronized_capture_server_time', {
    p_room_code: options.roomCode,
    p_capability_hash: hashCapability(options.capability),
  })
  if (error?.message?.includes('room_access_denied')) accessDenied()
  const serverTimeMs = Date.parse(String(data))
  if (error || !Number.isFinite(serverTimeMs)) {
    throw new CaptureGalleryRequestError('The gallery could not connect. Please try again.', 503, 'gallery_load_failed')
  }
  if (serverTimeMs >= Date.parse(options.access.expiresAt)) accessDenied()
  return serverTimeMs
}

/** Read-only: no creation RPC, camera lease, duplicate projection, or URL signing. */
export async function loadCaptureGallery(options: LoadGalleryOptions): Promise<{
  response: CaptureGalleryResponse
  sources: GallerySource[]
}> {
  const { access } = options
  const supabase = createAdminClient()
  const { data: session, error } = await supabase
    .from('room_capture_sessions')
    .select('id, opaque_id, room_id, is_current, phase, revision')
    .eq('room_id', access.roomId)
    .eq('is_current', true)
    .maybeSingle()
  if (error) throw new CaptureGalleryRequestError('Your photos could not be loaded. Please try again.', 503, 'gallery_load_failed')
  if (options.expectedSessionId && session?.opaque_id !== options.expectedSessionId) {
    await checkDatabaseAccess(supabase, options)
    throw new CaptureGalleryRequestError('The capture session changed. Reopen the gallery.', 409, 'session_changed')
  }
  if (!session || session.phase !== 'completed') {
    const serverTimeMs = await checkDatabaseAccess(supabase, options)
    return {
      response: {
        status: session ? 'not_ready' : 'empty',
        sessionId: session?.opaque_id ?? null,
        roomState: access.roomState,
        expiresAt: access.expiresAt,
        serverTimeMs,
      },
      sources: [],
    }
  }

  // Each table is queried once. Only completed attempts and their images are
  // needed; cancelled/partial history and capture polling previews stay separate.
  const [membersResult, momentsResult, attemptsResult] = await Promise.all([
    supabase.from('capture_session_members')
      .select('session_id, room_id, participant_id, position').eq('session_id', session.id),
    supabase.from('capture_moments')
      .select('id, session_id, capture_index').eq('session_id', session.id),
    supabase.from('capture_attempts')
      .select('id, opaque_id, session_id, moment_id, result_state')
      .eq('session_id', session.id).eq('result_state', 'complete'),
  ])
  if (membersResult.error || momentsResult.error || attemptsResult.error) {
    throw new CaptureGalleryRequestError('Your photos could not be loaded. Please try again.', 503, 'gallery_load_failed')
  }
  const members = (membersResult.data ?? []) as GalleryMemberRow[]
  if (!members.some((member) => member.participant_id === access.participantId)) accessDenied()
  const attempts = (attemptsResult.data ?? []) as GalleryAttemptRow[]
  const imageResult = attempts.length ? await supabase.from('capture_images')
    .select('session_id, attempt_id, participant_id, storage_path, upload_status, width_px, height_px, file_size_bytes, captured_at')
    .eq('session_id', session.id).in('attempt_id', attempts.map((attempt) => attempt.id))
    : { data: [], error: null }
  if (imageResult.error) throw new CaptureGalleryRequestError('Your photos could not be loaded. Please try again.', 503, 'gallery_load_failed')

  const resolved = resolveCaptureGallerySources({
    session, members, moments: (momentsResult.data ?? []) as GalleryMomentRow[],
    attempts, images: (imageResult.data ?? []) as GalleryImageRow[],
    roomId: access.roomId, participantId: access.participantId,
  })
  // This protected DB-clock check is intentionally after source collection.
  const serverTimeMs = await checkDatabaseAccess(supabase, options)
  if (!resolved) {
    console.error('[Capture Gallery] Completed source integrity check failed')
    throw new CaptureGalleryRequestError('This session’s photo pairs are unavailable. Please try again or start a new room.', 409, 'gallery_integrity_error')
  }
  return {
    response: {
      status: 'ready',
      gallery: {
        sessionId: session.opaque_id,
        captureRevision: session.revision,
        participantPosition: resolved.participantPosition,
        isHost: access.isHost,
        participants: [
          { position: 'A', label: 'Participant A' },
          { position: 'B', label: 'Participant B' },
        ],
        roomState: access.roomState,
        expiresAt: access.expiresAt,
        serverTimeMs,
        photos: resolved.sources.map((source) => source.photo),
      },
    },
    sources: resolved.sources,
  }
}

export async function createCaptureGalleryPreviews(
  options: LoadGalleryOptions & { expectedSessionId: string; photoRefs: GalleryPhotoRef[] }
): Promise<CaptureGalleryPreviewResponse> {
  const loaded = await loadCaptureGallery(options)
  if (loaded.response.status !== 'ready') {
    throw new CaptureGalleryRequestError('Your synchronized session is not complete yet.', 409, 'gallery_not_ready')
  }
  const gallery = loaded.response.gallery
  const byRef = new Map(loaded.sources.map((source) => [galleryPhotoKey(source.photo.ref), source]))
  const requested = options.photoRefs.map((ref) => byRef.get(galleryPhotoKey(ref)))
  // An opaque ID is not authorization. One foreign ref rejects the whole batch.
  if (requested.some((source) => !source)) accessDenied()
  const sources = requested as GallerySource[]
  const ttl = getGalleryPreviewTtlSeconds(gallery.expiresAt, gallery.serverTimeMs)
  if (ttl < 1) accessDenied()
  const usableExpiryMs = Math.min(Date.parse(gallery.expiresAt), gallery.serverTimeMs + ttl * 1_000)
  const supabase = createAdminClient()
  const { data, error } = await supabase.storage.from(SHARED_PHOTO_BUCKET)
    .createSignedUrls(sources.map((source) => source.storagePath), ttl)

  // Signing can cross expiry. Never deliver URLs on a stale capability check.
  const serverTimeMs = await checkDatabaseAccess(supabase, options)
  if (error) {
    throw new CaptureGalleryRequestError('Photo previews could not connect. Please retry.', 503, 'gallery_previews_failed')
  }
  if (usableExpiryMs <= serverTimeMs + 1_000) {
    throw new CaptureGalleryRequestError('Photo previews took too long to load. Please retry.', 503, 'gallery_previews_failed')
  }
  const byPath = new Map((data ?? []).map((entry) => [entry.path, entry]))
  return {
    sessionId: gallery.sessionId,
    serverTimeMs,
    previews: sources.map((source) => {
      const signed = byPath.get(source.storagePath)
      return !signed?.error && signed?.signedUrl ? {
        ref: source.photo.ref,
        status: 'ready' as const,
        url: signed.signedUrl,
        expiresAt: new Date(usableExpiryMs).toISOString(),
        mimeType: 'image/jpeg' as const,
      } : { ref: source.photo.ref, status: 'unavailable' as const }
    }),
  }
}
