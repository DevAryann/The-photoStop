'use client'

import { useCaptureGallery } from '@/hooks/use-capture-gallery'
import { useCaptureGalleryPreviews } from '@/hooks/use-capture-gallery-previews'
import type { CaptureGalleryFailure, CaptureGalleryResponse } from '@/lib/capture-gallery'
import { CaptureGallery, CaptureGalleryLoading, CaptureGalleryShell, CaptureGalleryState } from './capture-gallery'

/** Intentionally outside RoomClient, PhotoStripProvider, camera and WebRTC. */
interface CaptureGalleryClientProps {
  code: string
  initialResult: CaptureGalleryResponse | null
  initialFailure?: CaptureGalleryFailure | null
}

export function CaptureGalleryClient(props: CaptureGalleryClientProps) {
  // Route changes must never briefly render another room's in-memory images.
  const result = props.initialResult
  const identity = result?.status === 'ready'
    ? `${result.gallery.sessionId}:${result.gallery.participantPosition}`
    : result?.sessionId ?? props.initialFailure?.code ?? 'loading'
  return <CaptureGallerySession key={`${props.code}:${identity}`} {...props} />
}

function CaptureGallerySession({ code, initialResult, initialFailure = null }: CaptureGalleryClientProps) {
  const state = useCaptureGallery(code, initialResult, initialFailure)
  const previews = useCaptureGalleryPreviews(code, state.gallery, state.getServerNow, state.loseAccess, state.retry)
  return <CaptureGalleryShell code={code}>
    {state.gallery ? <CaptureGallery
      key={state.gallery.sessionId}
      gallery={state.gallery} nowMs={state.nowMs} entries={previews.entries}
      error={state.error} isRefreshing={state.isRefreshing} onRetry={() => void state.retry()}
      onVisible={previews.setVisible} onSelectPhoto={previews.selectPhoto}
      onRetryPhoto={previews.retryPhoto} onImageFailed={previews.imageFailed}
    /> : state.status === 'loading' ? <CaptureGalleryLoading /> : <CaptureGalleryState
      code={code} status={state.status} failure={state.error} busy={state.isRefreshing} onRetry={() => void state.retry()}
    />}
  </CaptureGalleryShell>
}
