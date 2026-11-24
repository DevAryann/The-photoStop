import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { hashCapability } from '@/lib/capability'
import {
  broadcastCaptureState,
  loadSynchronizedCaptureState,
} from '@/lib/capture-session-server'
import { readJpegDimensions } from '@/lib/jpeg'
import { authorizeRoomCapability } from '@/lib/room-validation'
import { MAX_SHARED_PHOTO_BYTES, SHARED_PHOTO_BUCKET } from '@/lib/shared-photos'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  hasOnlyRoomRequestFields,
  logRoomDiagnostic,
  readRoomMutationJson,
  ROOM_PRIVATE_RESPONSE_HEADERS,
  ROOM_REQUEST_BYTE_LIMITS,
  roomRequestErrorResponse,
  runRoomMutationSafely,
} from '@/lib/room-request-security'
import { getActiveWebRtcMember } from '@/lib/webrtc-server'
import { isPositiveSignalNumber, isUuid } from '@/lib/webrtc-signaling'

interface RouteContext {
  params: Promise<{ code: string }>
}

const noStoreHeaders = ROOM_PRIVATE_RESPONSE_HEADERS
const IMAGE_TIMING_FIELDS = [
  'scheduledDeltaMs', 'monotonicLatenessMs', 'clockOffsetMs', 'clockRoundTripMs',
  'captureDurationMs', 'jpegEncodingMs', 'recovery', 'uploadCompletedAt',
] as const

function jsonNoStore(body: unknown, init?: { status?: number }) {
  return NextResponse.json(body, { ...init, headers: noStoreHeaders })
}

async function authorizeCaptureRequest(code: string) {
  const cookieStore = await cookies()
  const capability = cookieStore.get('session_capability')?.value
  const access = capability
    ? await authorizeRoomCapability(code, capability)
    : null
  return access && capability ? { access, capability } : null
}

function parseBaseBody(value: unknown) {
  if (!value || typeof value !== 'object') return null
  const body = value as {
    attemptId?: unknown
    clientId?: unknown
    generation?: unknown
  }
  if (
    !isUuid(body.attemptId) ||
    !isUuid(body.clientId) ||
    !isPositiveSignalNumber(body.generation)
  ) {
    return null
  }
  return {
    attemptId: body.attemptId,
    clientId: body.clientId,
    generation: body.generation,
  }
}

async function readJson(request: Request, allowedFields: readonly string[]) {
  try {
    return { body: await readRoomMutationJson(request, ROOM_REQUEST_BYTE_LIMITS.captureImage, allowedFields) }
  } catch (error) {
    return { error: roomRequestErrorResponse(error) }
  }
}

async function findOwnedImage(
  sessionId: string,
  participantId: string,
  attemptOpaqueId: string
) {
  const supabase = createAdminClient()
  const { data: attempt, error: attemptError } = await supabase
    .from('capture_attempts')
    .select('id, result_state')
    .eq('session_id', sessionId)
    .eq('opaque_id', attemptOpaqueId)
    .maybeSingle()
  if (
    attemptError ||
    !attempt ||
    (attempt.result_state !== 'pending' &&
      attempt.result_state !== 'partial' &&
      attempt.result_state !== 'complete')
  ) {
    return null
  }

  const { data: image, error: imageError } = await supabase
    .from('capture_images')
    .select('id, storage_path, upload_status')
    .eq('attempt_id', attempt.id)
    .eq('participant_id', participantId)
    .maybeSingle()
  return imageError || !image ? null : image
}

/** Reserve the caller's already-created opaque path and issue one signed token. */
export async function POST(request: Request, context: RouteContext) {
  return runRoomMutationSafely('capture_image', () => reserveCaptureImage(request, context))
}

async function reserveCaptureImage(request: Request, context: RouteContext) {
  const { code } = await context.params
  const parsedRequest = await readJson(request, ['attemptId', 'clientId', 'generation', 'size', 'mimeType'])
  if (parsedRequest.error) return parsedRequest.error
  const base = parseBaseBody(parsedRequest.body)
  const description = parsedRequest.body as { size?: unknown; mimeType?: unknown }
  if (
    !base ||
    description.mimeType !== 'image/jpeg' ||
    typeof description.size !== 'number' ||
    !Number.isInteger(description.size) ||
    description.size <= 0 ||
    description.size > MAX_SHARED_PHOTO_BYTES
  ) {
    return jsonNoStore({ error: 'Invalid image upload' }, { status: 400 })
  }

  const authorization = await authorizeCaptureRequest(code)
  if (!authorization) {
    return jsonNoStore({ error: 'Room access is unavailable' }, { status: 401 })
  }
  const active = await getActiveWebRtcMember(
    authorization.access,
    base.clientId,
    base.generation
  )
  if (!active) {
    return jsonNoStore(
      { error: 'This tab no longer owns the camera session', code: 'lease_lost' },
      { status: 409 }
    )
  }

  const image = await findOwnedImage(
    active.sessionId,
    active.participantId,
    base.attemptId
  )
  if (!image) {
    return jsonNoStore({ error: 'Capture image is unavailable' }, { status: 404 })
  }
  if (image.upload_status === 'verified') {
    return jsonNoStore({ status: 'verified' })
  }

  const supabase = createAdminClient()
  const { data, error } = await supabase.storage
    .from(SHARED_PHOTO_BUCKET)
    .createSignedUploadUrl(image.storage_path, { upsert: false })
  if (error || !data?.token) {
    logRoomDiagnostic('capture_image', 'storage_failure')
    return jsonNoStore({ error: 'Photo upload could not start' }, { status: 503 })
  }

  await supabase
    .from('capture_images')
    .update({ upload_status: 'uploading' })
    .eq('id', image.id)
    .in('upload_status', ['reserved', 'failed'])

  return jsonNoStore({
    status: 'upload',
    upload: { path: image.storage_path, token: data.token },
  })
}

/** Verify actual private object bytes and atomically advance the paired attempt. */
export async function PATCH(request: Request, context: RouteContext) {
  return runRoomMutationSafely('capture_image', () => verifyCaptureImage(request, context))
}

async function verifyCaptureImage(request: Request, context: RouteContext) {
  const requestStartedAt = new Date().toISOString()
  const { code } = await context.params
  const parsedRequest = await readJson(request, ['attemptId', 'clientId', 'generation', 'capturedAt', 'timing'])
  if (parsedRequest.error) return parsedRequest.error
  const base = parseBaseBody(parsedRequest.body)
  const details = parsedRequest.body as {
    capturedAt?: unknown
    timing?: unknown
  }
  const capturedAt =
    typeof details.capturedAt === 'string' ? Date.parse(details.capturedAt) : Number.NaN
  if (
    !base || !Number.isFinite(capturedAt) ||
    (details.timing !== undefined && !hasOnlyRoomRequestFields(details.timing, IMAGE_TIMING_FIELDS))
  ) {
    return jsonNoStore({ error: 'Invalid image verification' }, { status: 400 })
  }

  const authorization = await authorizeCaptureRequest(code)
  if (!authorization) {
    return jsonNoStore({ error: 'Room access is unavailable' }, { status: 401 })
  }
  const active = await getActiveWebRtcMember(
    authorization.access,
    base.clientId,
    base.generation
  )
  if (!active) {
    return jsonNoStore(
      { error: 'This tab no longer owns the camera session', code: 'lease_lost' },
      { status: 409 }
    )
  }

  const image = await findOwnedImage(
    active.sessionId,
    active.participantId,
    base.attemptId
  )
  if (!image) {
    return jsonNoStore({ error: 'Capture image is unavailable' }, { status: 404 })
  }

  const supabase = createAdminClient()
  let verificationMs = 0
  let databaseTransactionMs = 0
  let verificationStartedAt: string | null = null
  let verificationCompletedAt: string | null = null
  let databaseStartedAt: string | null = null
  let databaseCompletedAt: string | null = null
  let completionResult: string | null = null
  if (image.upload_status !== 'verified') {
    verificationStartedAt = new Date().toISOString()
    const verificationStarted = performance.now()
    const { data: blob, error: downloadError } = await supabase.storage
      .from(SHARED_PHOTO_BUCKET)
      .download(image.storage_path)
    if (downloadError || !blob) {
      return jsonNoStore(
        { error: 'The uploaded photo could not be verified. Retry the upload.' },
        { status: 409 }
      )
    }

    const bytes = new Uint8Array(await blob.arrayBuffer())
    const dimensions = readJpegDimensions(bytes)
    verificationMs = performance.now() - verificationStarted
    verificationCompletedAt = new Date().toISOString()
    if (
      !dimensions ||
      bytes.byteLength <= 0 ||
      bytes.byteLength > MAX_SHARED_PHOTO_BYTES
    ) {
      await supabase.storage.from(SHARED_PHOTO_BUCKET).remove([image.storage_path])
      await supabase
        .from('capture_images')
        .update({ upload_status: 'failed' })
        .eq('id', image.id)
      return jsonNoStore({ error: 'The uploaded file is not a valid JPEG photo.' }, { status: 400 })
    }

    const timing =
      details.timing && typeof details.timing === 'object'
        ? details.timing as Record<string, unknown>
        : {}
    const boundedNumber = (value: unknown, limit: number) =>
      typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= limit
        ? Math.round(value * 100) / 100
        : null
    const metadata = {
      scheduledDeltaMs: boundedNumber(timing.scheduledDeltaMs, 300_000),
      monotonicLatenessMs: boundedNumber(timing.monotonicLatenessMs, 300_000),
      clockOffsetMs: boundedNumber(timing.clockOffsetMs, 86_400_000),
      clockRoundTripMs: boundedNumber(timing.clockRoundTripMs, 60_000),
      captureDurationMs: boundedNumber(timing.captureDurationMs, 60_000),
      jpegEncodingMs: boundedNumber(timing.jpegEncodingMs, 60_000),
      recovery: timing.recovery === true,
      verifiedFromStoredBytes: true,
    }

    databaseStartedAt = new Date().toISOString()
    const databaseStarted = performance.now()
    const { data: completedState, error: completeError } = await supabase.rpc(
      'complete_synchronized_capture_upload',
      {
        p_room_code: code,
        p_capability_hash: hashCapability(authorization.capability),
        p_client_id: base.clientId,
        p_generation: base.generation,
        p_attempt_opaque_id: base.attemptId,
        p_width_px: dimensions.width,
        p_height_px: dimensions.height,
        p_file_size_bytes: bytes.byteLength,
        p_captured_at: new Date(capturedAt).toISOString(),
        p_capture_metadata: metadata,
      }
    )
    databaseTransactionMs = performance.now() - databaseStarted
    databaseCompletedAt = new Date().toISOString()
    completionResult = typeof completedState === 'string' ? completedState : null
    if (completeError) {
      logRoomDiagnostic('capture_image', 'database_failure')
      return jsonNoStore(
        { error: 'Photo stored, but verification could not finish. Retry verification.' },
        { status: 503 }
      )
    }
  }

  const stateLoadStarted = performance.now()
  const capture = await loadSynchronizedCaptureState({
    roomCode: code,
    capability: authorization.capability,
    access: authorization.access,
  })
  if (!capture) {
    return jsonNoStore({ error: 'Capture state could not be loaded' }, { status: 503 })
  }
  const stateLoadMs = performance.now() - stateLoadStarted

  const uploadCompletedAtValue =
    details.timing && typeof details.timing === 'object'
      ? (details.timing as Record<string, unknown>).uploadCompletedAt
      : null
  const uploadCompletedAt =
    typeof uploadCompletedAtValue === 'string'
      ? Date.parse(uploadCompletedAtValue)
      : Number.NaN
  const nextAttempt =
    capture.currentAttempt?.attemptId !== base.attemptId
      ? capture.currentAttempt
      : null
  const secondUploadToNextScheduleMs =
    completionResult === 'complete' &&
    nextAttempt &&
    Number.isFinite(uploadCompletedAt) &&
    Math.abs(uploadCompletedAt - Date.now()) <= 5 * 60 * 1000
      ? Math.max(0, Date.parse(nextAttempt.createdAt) - uploadCompletedAt)
      : null

  const serverPerformance = {
    requestStartedAt,
    verificationStartedAt,
    verificationCompletedAt,
    databaseStartedAt,
    databaseCompletedAt,
    responsePreparedAt: new Date().toISOString(),
    verificationMs: Math.round(verificationMs * 100) / 100,
    databaseTransactionMs: Math.round(databaseTransactionMs * 100) / 100,
    stateLoadMs: Math.round(stateLoadMs * 100) / 100,
    secondUploadToNextScheduleMs,
  }
  logRoomDiagnostic('capture_image', 'verification_completed', 'info')

  try {
    await broadcastCaptureState(code, capture)
  } catch {
    logRoomDiagnostic('capture_image', 'broadcast_failure')
  }

  return NextResponse.json(
    { status: 'verified', capture, performance: serverPerformance },
    {
      headers: {
        ...noStoreHeaders,
        'Server-Timing': [
          `image-verify;dur=${verificationMs.toFixed(2)}`,
          `capture-db;dur=${databaseTransactionMs.toFixed(2)}`,
          `capture-state;dur=${stateLoadMs.toFixed(2)}`,
        ].join(', '),
      },
    }
  )
}
