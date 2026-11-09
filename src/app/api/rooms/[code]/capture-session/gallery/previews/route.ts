import {
  authorizeGalleryRequest, galleryErrorResponse, galleryJson, readGalleryJson,
} from '@/lib/capture-gallery-api'
import { CaptureGalleryRequestError, parseGalleryPreviewRequest } from '@/lib/capture-gallery'
import { createCaptureGalleryPreviews } from '@/lib/capture-gallery-server'
import { hasValidWebRtcOrigin } from '@/lib/webrtc-origin'

/** Narrow batches of private bearer URLs. Identity and paths come from the DB. */
export async function POST(request: Request, context: { params: Promise<{ code: string }> }) {
  try {
    if (!hasValidWebRtcOrigin(request)) {
      throw new CaptureGalleryRequestError('Request origin is not allowed.', 403, 'origin_not_allowed')
    }
    const body = parseGalleryPreviewRequest(await readGalleryJson(request))
    if (!body) throw new CaptureGalleryRequestError('Invalid preview request.', 400, 'invalid_request')
    const { code } = await context.params
    const options = await authorizeGalleryRequest(code)
    const previews = await createCaptureGalleryPreviews({
      ...options, expectedSessionId: body.sessionId, photoRefs: body.photoRefs,
    })
    return galleryJson(previews)
  } catch (error) {
    return galleryErrorResponse(error)
  }
}
