import 'server-only'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { CaptureGalleryRequestError, type CaptureGalleryFailure } from '@/lib/capture-gallery'
import { authorizeRoomCapability } from '@/lib/room-validation'

const MAX_GALLERY_REQUEST_BYTES = 16 * 1024
export const GALLERY_NO_STORE_HEADERS = {
  'Cache-Control': 'private, no-store, max-age=0',
  Vary: 'Cookie',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
}

export function galleryJson(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: GALLERY_NO_STORE_HEADERS })
}

export function galleryFailure(error: unknown): { failure: CaptureGalleryFailure; status: number } {
  if (error instanceof CaptureGalleryRequestError) {
    return { failure: { error: error.message, code: error.code }, status: error.status }
  }
  // Do not log credentials, image refs, object paths, URLs, or provider errors.
  console.error('[Capture Gallery] Request failed unexpectedly')
  return {
    failure: { error: 'Your photos could not be loaded. Please try again.', code: 'gallery_load_failed' },
    status: 503,
  }
}

export function galleryErrorResponse(error: unknown) {
  const { failure, status } = galleryFailure(error)
  return galleryJson(failure, status)
}

export async function authorizeGalleryRequest(code: string) {
  const capability = (await cookies()).get('session_capability')?.value
  const access = capability ? await authorizeRoomCapability(code, capability) : null
  if (!access || !capability) {
    throw new CaptureGalleryRequestError('Room access is unavailable.', 401, 'room_access_denied')
  }
  return { roomCode: code, capability, access }
}

export async function readGalleryJson(request: Request): Promise<unknown> {
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new CaptureGalleryRequestError('Content-Type must be application/json.', 415, 'json_required')
  }
  if (Number(request.headers.get('content-length')) > MAX_GALLERY_REQUEST_BYTES) {
    throw new CaptureGalleryRequestError('The preview request is too large.', 413, 'payload_too_large')
  }
  if (!request.body) throw new CaptureGalleryRequestError('Invalid preview request.', 400, 'invalid_request')
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_GALLERY_REQUEST_BYTES) {
        await reader.cancel()
        throw new CaptureGalleryRequestError('The preview request is too large.', 413, 'payload_too_large')
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as unknown
  } catch {
    throw new CaptureGalleryRequestError('Invalid preview request.', 400, 'invalid_request')
  }
}
