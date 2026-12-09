import type { Metadata } from 'next'
import { CaptureGalleryClient } from '@/components/gallery/capture-gallery-client'
import { authorizeGalleryRequest, galleryFailure } from '@/lib/capture-gallery-api'
import { loadCaptureGallery } from '@/lib/capture-gallery-server'
import type { CaptureGalleryFailure, CaptureGalleryResponse } from '@/lib/capture-gallery'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ searchParams }: PageProps<'/room/[code]/gallery'>): Promise<Metadata> {
  const { step } = await searchParams
  const title = step === 'done' ? 'Your strip is ready' : step === 'decorate' ? 'Decorate'
    : step === 'style' ? 'Pick a filter' : step === 'gallery' ? 'Our six moments' : 'Pick your 4'
  return { title: `${title} · Photobooth`, robots: { index: false, follow: false }, referrer: 'no-referrer' }
}

/** The capability guard and completed source resolver are shared with the API. */
export default async function GalleryPage({ params, searchParams }: PageProps<'/room/[code]/gallery'>) {
  const { code } = await params
  const { step } = await searchParams
  let initialResult: CaptureGalleryResponse | null = null
  let initialFailure: CaptureGalleryFailure | null = null
  try {
    const options = await authorizeGalleryRequest(code)
    const { response } = await loadCaptureGallery(options)
    initialResult = response
  } catch (error) {
    initialFailure = galleryFailure(error).failure
  }
  return <CaptureGalleryClient
    code={code} initialResult={initialResult} initialFailure={initialFailure}
    step={step === 'gallery' || step === 'pick' || step === 'style' || step === 'decorate' || step === 'done' ? step : 'default'}
  />
}
