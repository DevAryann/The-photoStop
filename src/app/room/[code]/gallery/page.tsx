import type { Metadata } from 'next'
import { CaptureGalleryClient } from '@/components/gallery/capture-gallery-client'
import { authorizeGalleryRequest, galleryFailure } from '@/lib/capture-gallery-api'
import { loadCaptureGallery } from '@/lib/capture-gallery-server'
import type { CaptureGalleryFailure, CaptureGalleryResponse } from '@/lib/capture-gallery'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Our six moments · Photobooth', robots: { index: false, follow: false }, referrer: 'no-referrer' }

/** The capability guard and completed source resolver are shared with the API. */
export default async function GalleryPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  let initialResult: CaptureGalleryResponse | null = null
  let initialFailure: CaptureGalleryFailure | null = null
  try {
    const options = await authorizeGalleryRequest(code)
    const { response } = await loadCaptureGallery(options)
    initialResult = response
  } catch (error) {
    initialFailure = galleryFailure(error).failure
  }
  return <CaptureGalleryClient code={code} initialResult={initialResult} initialFailure={initialFailure} />
}
