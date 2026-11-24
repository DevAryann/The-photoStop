import 'server-only'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { CaptureGalleryRequestError, type CaptureGalleryFailure } from '@/lib/capture-gallery'
import { authorizeRoomCapability } from '@/lib/room-validation'
import {
  logRoomDiagnostic,
  readRoomMutationJson,
  ROOM_PRIVATE_RESPONSE_HEADERS,
  ROOM_REQUEST_BYTE_LIMITS,
  RoomRequestError,
} from '@/lib/room-request-security'

export const GALLERY_NO_STORE_HEADERS = ROOM_PRIVATE_RESPONSE_HEADERS

export function galleryJson(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: GALLERY_NO_STORE_HEADERS })
}

export function galleryFailure(error: unknown): { failure: CaptureGalleryFailure; status: number } {
  if (error instanceof CaptureGalleryRequestError) {
    return { failure: { error: error.message, code: error.code }, status: error.status }
  }
  // Do not log credentials, image refs, object paths, URLs, or provider errors.
  logRoomDiagnostic('gallery', 'unexpected_failure')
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
  try {
    return await readRoomMutationJson(request, ROOM_REQUEST_BYTE_LIMITS.galleryPreviews, ['sessionId', 'photoRefs'])
  } catch (error) {
    if (error instanceof RoomRequestError) {
      const message = error.code === 'payload_too_large'
        ? 'The preview request is too large.'
        : error.code === 'json_required'
          ? 'Content-Type must be application/json.'
          : error.code === 'origin_not_allowed'
            ? 'Request origin is not allowed.'
            : 'Invalid preview request.'
      throw new CaptureGalleryRequestError(message, error.status, error.code)
    }
    throw new CaptureGalleryRequestError('Invalid preview request.', 400, 'invalid_request')
  }
}
