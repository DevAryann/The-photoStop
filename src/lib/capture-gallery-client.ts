import { CaptureGalleryRequestError } from '@/lib/capture-gallery'

/** All gallery requests use same-origin cookies; no credentials live in JS. */
export async function readGalleryResponse(response: Response): Promise<unknown> {
  const body = await response.json().catch(() => null) as {
    error?: unknown
    code?: unknown
  } | null
  if (!response.ok) {
    throw new CaptureGalleryRequestError(
      typeof body?.error === 'string' ? body.error : 'Your photos could not be loaded. Please retry.',
      response.status,
      typeof body?.code === 'string' ? body.code : 'gallery_load_failed'
    )
  }
  return body
}
