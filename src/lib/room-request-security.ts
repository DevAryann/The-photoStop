import 'server-only'
import { NextResponse } from 'next/server'
import { hasValidWebRtcOrigin } from '@/lib/webrtc-origin'

// P1a request budgets. Signaling and gallery retain their established limits.
export const ROOM_REQUEST_BYTE_LIMITS = {
  join: 2 * 1024,
  readiness: 2 * 1024,
  classicPhotos: 4 * 1024,
  finalize: 16 * 1024,
  captureImage: 16 * 1024,
  signaling: 110 * 1024,
  galleryPreviews: 16 * 1024,
  composition: 16 * 1024,
} as const

export const ROOM_PRIVATE_RESPONSE_HEADERS = {
  'Cache-Control': 'private, no-store, max-age=0',
  Vary: 'Cookie',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
} as const

const REQUEST_FAILURES = {
  origin_not_allowed: { status: 403, message: 'Request origin is not allowed' },
  json_required: { status: 415, message: 'Content-Type must be application/json' },
  payload_too_large: { status: 413, message: 'Request payload is too large' },
  invalid_request: { status: 400, message: 'Invalid request' },
  body_not_allowed: { status: 400, message: 'Request body must be empty' },
} as const

export class RoomRequestError extends Error {
  readonly status: number
  constructor(readonly code: keyof typeof REQUEST_FAILURES) {
    super(REQUEST_FAILURES[code].message)
    this.status = REQUEST_FAILURES[code].status
  }
}

export function roomJsonNoStore(
  body: unknown,
  init?: { status?: number; headers?: Record<string, string> }
) {
  return NextResponse.json(body, {
    status: init?.status,
    headers: { ...ROOM_PRIVATE_RESPONSE_HEADERS, ...init?.headers },
  })
}

export function roomRequestErrorResponse(error: unknown) {
  const failure = error instanceof RoomRequestError
    ? error
    : new RoomRequestError('invalid_request')
  return roomJsonNoStore({ error: failure.message, code: failure.code }, { status: failure.status })
}

/** Preserve the strict request-URL policy and the existing dev-only tunnel exception. */
export function hasValidRoomMutationOrigin(request: Request): boolean {
  // All covered endpoints are browser mutations: no missing-Origin escape hatch.
  return request.headers.get('origin') !== null && hasValidWebRtcOrigin(request)
}

function requireOrigin(request: Request) {
  if (!hasValidRoomMutationOrigin(request)) throw new RoomRequestError('origin_not_allowed')
}

export function hasOnlyRoomRequestFields(
  value: unknown,
  fields: readonly string[]
): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).every((key) => fields.includes(key))
}

// Cancellation is best effort. Never let a rejecting/hanging underlying cancel
// mask a rejection, hold up the response, or produce an unhandled rejection.
function cancelStream(cancel: () => Promise<void>) {
  try {
    void cancel().catch(() => {})
  } catch {
    // A locked/already-failed stream still receives the same bounded error.
  }
}

async function readRequestBytes(request: Request, maximumBytes: number) {
  const length = request.headers.get('content-length')
  if (length && /^\d+$/.test(length) && Number(length) > maximumBytes) {
    if (request.body) cancelStream(() => request.body!.cancel())
    throw new RoomRequestError('payload_too_large')
  }
  if (request.signal.aborted) {
    if (request.body) cancelStream(() => request.body!.cancel())
    throw new RoomRequestError('invalid_request')
  }
  if (!request.body) return new Uint8Array(0)

  let reader: ReadableStreamDefaultReader<Uint8Array>
  try {
    reader = request.body.getReader()
  } catch {
    throw new RoomRequestError('invalid_request')
  }
  const onAbort = () => cancelStream(() => reader.cancel())
  request.signal.addEventListener('abort', onAbort, { once: true })
  // One bounded allocation avoids retaining arbitrarily many tiny chunks.
  const bytes = new Uint8Array(maximumBytes)
  let size = 0
  try {
    while (true) {
      if (request.signal.aborted) throw new RoomRequestError('invalid_request')
      const { done, value } = await reader.read()
      if (request.signal.aborted) throw new RoomRequestError('invalid_request')
      if (done) break
      if (value.byteLength > maximumBytes - size) {
        throw new RoomRequestError('payload_too_large')
      }
      bytes.set(value, size)
      size += value.byteLength
    }
    return bytes.subarray(0, size)
  } catch (error) {
    cancelStream(() => reader.cancel())
    throw error instanceof RoomRequestError ? error : new RoomRequestError('invalid_request')
  } finally {
    request.signal.removeEventListener('abort', onAbort)
    reader.releaseLock()
  }
}

/** Explicitly used by the three bodyless mutations; JSON is not required. */
export async function requireEmptyRoomMutation(request: Request) {
  requireOrigin(request)
  try {
    await readRequestBytes(request, 0)
  } catch (error) {
    if (error instanceof RoomRequestError && error.code === 'payload_too_large') {
      throw new RoomRequestError('body_not_allowed')
    }
    throw error
  }
}

/** Byte-bounded object JSON; endpoint validators retain required/value semantics. */
export async function readRoomMutationJson(
  request: Request,
  maximumBytes: number,
  allowedFields?: readonly string[]
): Promise<Record<string, unknown>> {
  requireOrigin(request)
  const mediaType = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  if (mediaType !== 'application/json') throw new RoomRequestError('json_required')
  const bytes = await readRequestBytes(request, maximumBytes)
  try {
    const body: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
    if (!body || typeof body !== 'object' || Array.isArray(body) ||
      (allowedFields && !hasOnlyRoomRequestFields(body, allowedFields))) {
      throw new RoomRequestError('invalid_request')
    }
    return body as Record<string, unknown>
  } catch {
    throw new RoomRequestError('invalid_request')
  }
}

type DiagnosticEndpoint =
  | 'create' | 'join' | 'end' | 'finalize' | 'photos'
  | 'capture_session' | 'capture_image' | 'signaling' | 'gallery' | 'authorization'
  | 'composition'
type DiagnosticCategory =
  | 'database_failure' | 'invalid_database_result' | 'broadcast_failure'
  | 'storage_failure' | 'cleanup_failure' | 'origin_rejected'
  | 'creation_failed' | 'verification_completed' | 'unexpected_failure'

/** Keep thrown provider/adapter failures private too; never retry a mutation. */
export async function runRoomMutationSafely(
  endpoint: DiagnosticEndpoint,
  mutation: () => Promise<Response>
): Promise<Response> {
  try {
    return await mutation()
  } catch (error) {
    if (error instanceof RoomRequestError) return roomRequestErrorResponse(error)
    logRoomDiagnostic(endpoint, 'unexpected_failure')
    return roomJsonNoStore(
      { error: 'The request could not be completed. Please try again.' },
      { status: 503 }
    )
  }
}

/** Only static categories: never pass request values, identifiers, or provider errors. */
export function logRoomDiagnostic(
  endpoint: DiagnosticEndpoint,
  category: DiagnosticCategory,
  level: 'error' | 'warn' | 'info' = 'error'
) {
  console[level]('[Room Security]', { endpoint, category })
}
