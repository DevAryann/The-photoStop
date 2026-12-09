'use client'

import Link from 'next/link'
import { Fragment, useCallback, useEffect, useRef } from 'react'
import { useCaptureGallery } from '@/hooks/use-capture-gallery'
import { useCaptureGalleryPreviews } from '@/hooks/use-capture-gallery-previews'
import { galleryPhotoKey, type CaptureGalleryFailure, type CaptureGalleryResponse, type GalleryPhotoRef } from '@/lib/capture-gallery'
import { DecorateStep } from '@/components/wizard/steps/decorate-step'
import { DoneStep } from '@/components/wizard/steps/done-step'
import { PickStep } from '@/components/wizard/steps/pick-step'
import { StyleStep } from '@/components/wizard/steps/style-step'
import { CaptureGallery, CaptureGalleryLoading, CaptureGalleryShell, CaptureGalleryState } from './capture-gallery'
import { CompositionDraft } from './composition-draft'

/** Intentionally outside RoomClient, PhotoStripProvider, camera and WebRTC. */
interface CaptureGalleryClientProps {
  code: string
  initialResult: CaptureGalleryResponse | null
  initialFailure?: CaptureGalleryFailure | null
  step?: 'pick' | 'style' | 'decorate' | 'done' | 'gallery' | 'default'
}

export function CaptureGalleryClient(props: CaptureGalleryClientProps) {
  // Route changes must never briefly render another room's in-memory images.
  const result = props.initialResult
  const identity = result?.status === 'ready'
    ? `${result.gallery.sessionId}:${result.gallery.participantPosition}`
    : result?.sessionId ?? props.initialFailure?.code ?? 'loading'
  return <CaptureGallerySession key={`${props.code}:${identity}`} {...props} />
}

function CaptureGallerySession({ code, initialResult, initialFailure = null, step }: CaptureGalleryClientProps) {
  const state = useCaptureGallery(code, initialResult, initialFailure)
  const previews = useCaptureGalleryPreviews(code, state.gallery, state.getServerNow, state.loseAccess, state.retry)
  const { setVisible } = previews
  const visibleKeys = useRef({ gallery: new Set<string>(), strip: new Set<string>() })

  // The cache tracks one visibility flag per photo, so keep demand while either view needs it.
  const setViewVisible = useCallback((view: 'gallery' | 'strip', refs: GalleryPhotoRef[], visible: boolean) => {
    const current = visibleKeys.current[view]
    const other = visibleKeys.current[view === 'gallery' ? 'strip' : 'gallery']
    const changed = refs.filter((ref) => {
      const key = galleryPhotoKey(ref)
      if (current.has(key) === visible) return false
      if (visible) current.add(key)
      else current.delete(key)
      return !other.has(key)
    })
    if (changed.length) setVisible(changed, visible)
  }, [setVisible])
  const setGalleryVisible = useCallback((refs: GalleryPhotoRef[], visible: boolean) => {
    setViewVisible('gallery', refs, visible)
  }, [setViewVisible])
  const setStripVisible = useCallback((refs: GalleryPhotoRef[], visible: boolean) => {
    setViewVisible('strip', refs, visible)
  }, [setViewVisible])

  const ready = state.gallery !== null
  useEffect(() => {
    if (step !== 'default' || !ready) return
    // The existing completed-room link has no step. Keep its authorized snapshot on handoff.
    const url = new URL(window.location.href)
    url.searchParams.set('step', 'pick')
    window.history.replaceState(null, '', url)
  }, [ready, step])

  const { gallery } = state
  if (gallery && (step === 'default' || step === 'pick' || step === 'style' || step === 'decorate' || step === 'done')) {
    const stepProps = {
      roomCode: code, gallery, nowMs: state.nowMs, getServerNow: state.getServerNow, onAccessLost: state.loseAccess,
      entries: previews.entries, onStripVisible: setStripVisible, onRetryPhoto: previews.retryPhoto, onImageFailed: previews.imageFailed,
    }
    if (step === 'style') return <StyleStep key={gallery.sessionId} {...stepProps} onSampleVisible={setGalleryVisible} />
    if (step === 'decorate') return <DecorateStep key={gallery.sessionId} {...stepProps} />
    if (step === 'done') return <DoneStep key={gallery.sessionId} {...stepProps} />
    return <PickStep
      key={gallery.sessionId} {...stepProps} onPhotosVisible={setGalleryVisible}
      galleryError={state.error} isRefreshing={state.isRefreshing} onRetryGallery={state.retry}
    />
  }

  return <CaptureGalleryShell code={code}>
    {state.gallery ? <Fragment key={state.gallery.sessionId}>
      <Link href={`/room/${encodeURIComponent(code)}/gallery?step=pick`} prefetch={false} className="booth-button mt-4">
        Pick your 4
      </Link>
      <CaptureGallery
        gallery={state.gallery} nowMs={state.nowMs} entries={previews.entries}
        error={state.error} isRefreshing={state.isRefreshing} onRetry={() => void state.retry()}
        onVisible={setGalleryVisible} onSelectPhoto={previews.selectPhoto}
        onRetryPhoto={previews.retryPhoto} onImageFailed={previews.imageFailed}
      />
      <CompositionDraft
        roomCode={code} sessionId={state.gallery.sessionId} roomState={state.gallery.roomState}
        expiresAt={state.gallery.expiresAt} nowMs={state.nowMs} getServerNow={state.getServerNow}
        onAccessLost={state.loseAccess}
        preview={{
          photos: state.gallery.photos, participants: state.gallery.participants, entries: previews.entries,
          onVisible: setStripVisible, onRetryPhoto: previews.retryPhoto, onImageFailed: previews.imageFailed,
        }}
      />
    </Fragment> : state.status === 'loading' ? <CaptureGalleryLoading /> : <CaptureGalleryState
      code={code} status={state.status} failure={state.error} busy={state.isRefreshing} onRetry={() => void state.retry()}
    />}
  </CaptureGalleryShell>
}
