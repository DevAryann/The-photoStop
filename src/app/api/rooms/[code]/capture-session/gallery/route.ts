import {
  authorizeGalleryRequest, galleryErrorResponse, galleryJson,
} from '@/lib/capture-gallery-api'
import { CaptureGalleryRequestError } from '@/lib/capture-gallery'
import { loadCaptureGallery } from '@/lib/capture-gallery-server'
import { isUuid } from '@/lib/webrtc-signaling'

/** Immutable metadata only. A read never signs images or creates capture rows. */
export async function GET(request: Request, context: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await context.params
    const options = await authorizeGalleryRequest(code)
    const query = new URL(request.url).searchParams
    const sessionId = query.get('sessionId')
    if (
      [...query.keys()].some((key) => key !== 'sessionId') ||
      query.getAll('sessionId').length > 1 || (sessionId !== null && !isUuid(sessionId))
    ) throw new CaptureGalleryRequestError('Invalid gallery request.', 400, 'invalid_request')
    const { response } = await loadCaptureGallery({
      ...options, ...(sessionId ? { expectedSessionId: sessionId } : {}),
    })
    return galleryJson(response)
  } catch (error) {
    return galleryErrorResponse(error)
  }
}
