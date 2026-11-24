import { cookies } from 'next/headers'
import { authorizeRoomCapability } from '@/lib/room-validation'
import {
  getSharedPhotoPaths,
  isPhotoSetId,
  MAX_SHARED_PHOTO_BYTES,
  SHARED_PHOTO_BUCKET,
  SHARED_PHOTO_COUNT,
  SHARED_PHOTO_SIGNED_URL_TTL_SECONDS,
} from '@/lib/shared-photos'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  hasOnlyRoomRequestFields,
  logRoomDiagnostic,
  readRoomMutationJson,
  ROOM_REQUEST_BYTE_LIMITS,
  roomJsonNoStore as jsonNoStore,
  roomRequestErrorResponse,
  runRoomMutationSafely,
} from '@/lib/room-request-security'

interface RouteContext {
  params: Promise<{ code: string }>
}

interface UploadFileDescription {
  size: number
  mimeType: string
}

async function getAuthorizedRequest(code: string) {
  const cookieStore = await cookies()
  const capability = cookieStore.get('session_capability')?.value
  if (!capability) return null
  return authorizeRoomCapability(code, capability)
}

function isValidUploadDescription(value: unknown): value is UploadFileDescription {
  if (!hasOnlyRoomRequestFields(value, ['size', 'mimeType'])) return false
  const candidate = value as Partial<UploadFileDescription>
  return (
    candidate.mimeType === 'image/jpeg' &&
    typeof candidate.size === 'number' &&
    Number.isInteger(candidate.size) &&
    candidate.size > 0 &&
    candidate.size <= MAX_SHARED_PHOTO_BYTES
  )
}

async function broadcastPhotoSetReady(roomCode: string, photoSetId: string) {
  const supabase = createAdminClient()
  const channel = supabase.channel(`room:${roomCode}`)

  try {
    await channel.send({
      type: 'broadcast',
      event: 'photo_set_ready',
      payload: { photoSetId },
    })
  } finally {
    await supabase.removeChannel(channel)
  }
}

async function cleanupOlderPhotoSets(
  roomId: string,
  currentPhotoSetId: string,
  readyAt: string
) {
  const supabase = createAdminClient()
  const { data: olderSets, error } = await supabase
    .from('room_photo_sets')
    .select('id, storage_paths')
    .eq('room_id', roomId)
    .eq('status', 'ready')
    .neq('id', currentPhotoSetId)
    .lt('ready_at', readyAt)

  if (error || !olderSets?.length) return

  const oldPaths = olderSets.flatMap((photoSet) => photoSet.storage_paths as string[])
  // Delete the manifest first. The database trigger serializes this mutation
  // against finalization, so storage bytes selected as final can never be
  // removed in the gap between object cleanup and manifest cleanup.
  const { error: manifestError } = await supabase
    .from('room_photo_sets')
    .delete()
    .in('id', olderSets.map((photoSet) => photoSet.id))

  if (manifestError) {
    logRoomDiagnostic('photos', 'cleanup_failure')
    return
  }

  const { error: storageError } = await supabase.storage
    .from(SHARED_PHOTO_BUCKET)
    .remove(oldPaths)

  if (storageError) {
    // The inaccessible objects can be removed by a later storage cleanup job;
    // preserving database consistency is more important than eager deletion.
    logRoomDiagnostic('photos', 'cleanup_failure')
  }
}

/** Return the latest ready set using short-lived, read-only signed URLs. */
export async function GET(_request: Request, context: RouteContext) {
  const { code } = await context.params
  const access = await getAuthorizedRequest(code)
  if (!access) {
    return jsonNoStore({ error: 'Room access is unavailable' }, { status: 401 })
  }
  if (access.roomState === 'ended') {
    return jsonNoStore({ error: 'This room has ended' }, { status: 409 })
  }

  const supabase = createAdminClient()
  let photoSetQuery = supabase
    .from('room_photo_sets')
    .select('id, participant_id, storage_paths, ready_at')
    .eq('room_id', access.roomId)
    .eq('status', 'ready')

  photoSetQuery = access.finalization
    ? photoSetQuery.eq('id', access.finalization.photoSetId)
    : photoSetQuery
        .order('ready_at', { ascending: false })
        .order('id', { ascending: false })

  const { data: photoSet, error } = await photoSetQuery.limit(1).maybeSingle()

  if (error) {
    logRoomDiagnostic('photos', 'database_failure')
    return jsonNoStore({ error: 'Shared photos could not be loaded' }, { status: 503 })
  }

  if (!photoSet) {
    if (access.finalization) {
      logRoomDiagnostic('photos', 'invalid_database_result')
      return jsonNoStore(
        { error: 'The finalized strip could not be loaded. Please try again.' },
        { status: 503 }
      )
    }
    return jsonNoStore({ photoSet: null })
  }

  const storagePaths = photoSet.storage_paths as string[]
  const signedPhotos = await Promise.all(
    storagePaths.map(async (path) => {
      const { data, error: signedUrlError } = await supabase.storage
        .from(SHARED_PHOTO_BUCKET)
        .createSignedUrl(path, SHARED_PHOTO_SIGNED_URL_TTL_SECONDS)

      if (signedUrlError || !data?.signedUrl) {
        throw signedUrlError ?? new Error('Signed photo URL was not created')
      }

      return { url: data.signedUrl }
    })
  ).catch(() => {
    logRoomDiagnostic('photos', 'storage_failure')
    return null
  })

  if (!signedPhotos) {
    return jsonNoStore({ error: 'Shared photos could not be loaded' }, { status: 503 })
  }

  return jsonNoStore({
    photoSet: {
      id: photoSet.id,
      createdAt: photoSet.ready_at,
      isOwn: photoSet.participant_id === access.participantId,
      isFinalized: Boolean(access.finalization),
      renderConfig: access.finalization?.renderConfig ?? null,
      photos: signedPhotos,
    },
  })
}

/** Reserve opaque object paths and return narrow signed upload tokens. */
export async function POST(request: Request, context: RouteContext) {
  return runRoomMutationSafely('photos', () => reservePhotoSet(request, context))
}

async function reservePhotoSet(request: Request, context: RouteContext) {
  let body: Record<string, unknown>
  try {
    body = await readRoomMutationJson(request, ROOM_REQUEST_BYTE_LIMITS.classicPhotos, ['publicationId', 'files'])
  } catch (error) {
    return roomRequestErrorResponse(error)
  }
  const { code } = await context.params
  const access = await getAuthorizedRequest(code)
  if (!access) {
    return jsonNoStore({ error: 'Room access is unavailable' }, { status: 401 })
  }
  if (access.roomState === 'ended') {
    return jsonNoStore({ error: 'This room has ended' }, { status: 409 })
  }
  if (access.finalization) {
    return jsonNoStore(
      { error: 'This strip is finalized and can no longer be replaced.' },
      { status: 409 }
    )
  }

  if (
    !isPhotoSetId(body.publicationId) ||
    !Array.isArray(body.files) ||
    body.files.length !== SHARED_PHOTO_COUNT ||
    !body.files.every(isValidUploadDescription)
  ) {
    return jsonNoStore({ error: 'Invalid photo set' }, { status: 400 })
  }

  const publicationId = body.publicationId
  const storagePaths = getSharedPhotoPaths(publicationId)
  const supabase = createAdminClient()
  const { data: existing, error: existingError } = await supabase
    .from('room_photo_sets')
    .select('room_id, participant_id, status, storage_paths')
    .eq('id', publicationId)
    .maybeSingle()

  if (existingError) {
    logRoomDiagnostic('photos', 'database_failure')
    return jsonNoStore({ error: 'Photo sharing could not start' }, { status: 503 })
  }

  if (existing) {
    if (
      existing.room_id !== access.roomId ||
      existing.participant_id !== access.participantId
    ) {
      return jsonNoStore({ error: 'Photo set is unavailable' }, { status: 409 })
    }

    if (existing.status === 'ready') {
      return jsonNoStore({ status: 'ready', photoSetId: publicationId })
    }
  } else {
    const { error: insertError } = await supabase.from('room_photo_sets').insert({
      id: publicationId,
      room_id: access.roomId,
      participant_id: access.participantId,
      status: 'uploading',
      storage_paths: storagePaths,
    })

    if (insertError) {
      if (insertError.message?.includes('room_ended')) {
        return jsonNoStore({ error: 'This room has ended' }, { status: 409 })
      }
      if (insertError.message?.includes('strip_finalized')) {
        return jsonNoStore(
          { error: 'This strip is finalized and can no longer be replaced.' },
          { status: 409 }
        )
      }
      logRoomDiagnostic('photos', 'database_failure')
      return jsonNoStore({ error: 'Photo sharing could not start' }, { status: 503 })
    }
  }

  const prefix = `photo-sets/${publicationId}`
  const { data: existingObjects, error: listError } = await supabase.storage
    .from(SHARED_PHOTO_BUCKET)
    .list(prefix, { limit: SHARED_PHOTO_COUNT + 1 })

  if (listError) {
    logRoomDiagnostic('photos', 'storage_failure')
    return jsonNoStore({ error: 'Photo sharing could not start' }, { status: 503 })
  }

  const existingPaths = new Set(
    (existingObjects ?? []).map((object) => `${prefix}/${object.name}`)
  )
  const missingUploads = storagePaths
    .map((path, index) => ({ path, index }))
    .filter((upload) => !existingPaths.has(upload.path))

  const uploads = await Promise.all(
    missingUploads.map(async ({ path, index }) => {
      const { data, error: signedUploadError } = await supabase.storage
        .from(SHARED_PHOTO_BUCKET)
        .createSignedUploadUrl(path, { upsert: false })

      if (signedUploadError || !data?.token) {
        throw signedUploadError ?? new Error('Signed upload token was not created')
      }

      return { path, token: data.token, index }
    })
  ).catch(() => {
    logRoomDiagnostic('photos', 'storage_failure')
    return null
  })

  if (!uploads) {
    return jsonNoStore({ error: 'Photo sharing could not start' }, { status: 503 })
  }

  return jsonNoStore({ status: 'upload', photoSetId: publicationId, uploads })
}

/** Verify all four direct uploads, mark the set ready, and broadcast its ID. */
export async function PATCH(request: Request, context: RouteContext) {
  return runRoomMutationSafely('photos', () => completePhotoSet(request, context))
}

async function completePhotoSet(request: Request, context: RouteContext) {
  let body: Record<string, unknown>
  try {
    body = await readRoomMutationJson(request, ROOM_REQUEST_BYTE_LIMITS.classicPhotos, ['publicationId'])
  } catch (error) {
    return roomRequestErrorResponse(error)
  }
  const { code } = await context.params
  const access = await getAuthorizedRequest(code)
  if (!access) {
    return jsonNoStore({ error: 'Room access is unavailable' }, { status: 401 })
  }
  if (access.roomState === 'ended') {
    return jsonNoStore({ error: 'This room has ended' }, { status: 409 })
  }
  if (access.finalization) {
    return jsonNoStore(
      { error: 'This strip is finalized and can no longer be replaced.' },
      { status: 409 }
    )
  }

  if (!isPhotoSetId(body.publicationId)) {
    return jsonNoStore({ error: 'Invalid photo set' }, { status: 400 })
  }

  const publicationId = body.publicationId
  const supabase = createAdminClient()
  const { data: photoSet, error: lookupError } = await supabase
    .from('room_photo_sets')
    .select('room_id, participant_id, status, storage_paths, ready_at')
    .eq('id', publicationId)
    .maybeSingle()

  if (
    lookupError ||
    !photoSet ||
    photoSet.room_id !== access.roomId ||
    photoSet.participant_id !== access.participantId
  ) {
    return jsonNoStore({ error: 'Photo set is unavailable' }, { status: 404 })
  }

  if (photoSet.status === 'ready') {
    return jsonNoStore({ status: 'ready', photoSetId: publicationId })
  }

  const expectedPaths = photoSet.storage_paths as string[]
  const prefix = `photo-sets/${publicationId}`
  const { data: uploadedObjects, error: listError } = await supabase.storage
    .from(SHARED_PHOTO_BUCKET)
    .list(prefix, { limit: SHARED_PHOTO_COUNT + 1 })

  const uploadedPaths = new Set(
    (uploadedObjects ?? []).map((object) => `${prefix}/${object.name}`)
  )

  if (listError || !expectedPaths.every((path) => uploadedPaths.has(path))) {
    return jsonNoStore(
      { error: 'Not all photos finished uploading. Please retry.' },
      { status: 409 }
    )
  }

  const readyAt = new Date().toISOString()
  const { data: completedSet, error: updateError } = await supabase
    .from('room_photo_sets')
    .update({ status: 'ready', ready_at: readyAt })
    .eq('id', publicationId)
    .eq('status', 'uploading')
    .select('ready_at')
    .maybeSingle()

  if (updateError) {
    if (updateError.message?.includes('room_ended')) {
      return jsonNoStore({ error: 'This room has ended' }, { status: 409 })
    }
    if (updateError.message?.includes('strip_finalized')) {
      return jsonNoStore(
        { error: 'This strip is finalized and can no longer be replaced.' },
        { status: 409 }
      )
    }
    logRoomDiagnostic('photos', 'database_failure')
    return jsonNoStore({ error: 'Photos uploaded but could not be shared' }, { status: 503 })
  }

  const effectiveReadyAt = completedSet?.ready_at ?? photoSet.ready_at ?? readyAt

  try {
    await broadcastPhotoSetReady(code, publicationId)
  } catch {
    // The ready manifest remains authoritative. Initial load/reconnect polling
    // recovers a missed signal without uploading the images again.
    logRoomDiagnostic('photos', 'broadcast_failure')
  }

  try {
    await cleanupOlderPhotoSets(access.roomId, publicationId, effectiveReadyAt)
  } catch {
    logRoomDiagnostic('photos', 'cleanup_failure')
  }

  return jsonNoStore({ status: 'ready', photoSetId: publicationId })
}
