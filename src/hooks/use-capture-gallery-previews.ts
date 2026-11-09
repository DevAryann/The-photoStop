'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  CaptureGalleryRequestError,
  isCaptureGalleryPreviewResponse,
  galleryPhotoKey,
  type CaptureGallerySnapshot,
  type GalleryPhotoRef,
} from '@/lib/capture-gallery'
import { readGalleryResponse } from '@/lib/capture-gallery-client'
import { CaptureGalleryPreviewCache, type GalleryPreviewEntries } from '@/lib/capture-gallery-preview-cache'

export function useCaptureGalleryPreviews(
  roomCode: string,
  gallery: CaptureGallerySnapshot | null,
  getServerNow: () => number,
  onAccessLost: () => void,
  onMetadataInvalidated: () => Promise<void>
) {
  const [view, setView] = useState<{ sessionId: string | null; entries: GalleryPreviewEntries }>({ sessionId: null, entries: {} })
  const cacheRef = useRef<CaptureGalleryPreviewCache | null>(null)
  const visibleRef = useRef(new Map<string, GalleryPhotoRef>())
  const selectedRef = useRef<GalleryPhotoRef | null>(null)
  const sessionId = gallery?.sessionId ?? null
  const expiresAt = gallery?.expiresAt ?? null
  const photoRefs = useMemo(() => gallery?.photos.map((photo) => photo.ref) ?? [], [gallery?.photos])

  useEffect(() => {
    if (!sessionId) return
    let active = true
    const cache = new CaptureGalleryPreviewCache({
      sessionId, photoRefs, now: getServerNow,
      fetchPreviews: async (refs, signal) => {
        if (getServerNow() >= Date.parse(expiresAt!)) {
          throw new CaptureGalleryRequestError('Room access is unavailable.', 401, 'room_access_denied')
        }
        const response = await fetch(`/api/rooms/${encodeURIComponent(roomCode)}/capture-session/gallery/previews`, {
          method: 'POST', cache: 'no-store', credentials: 'same-origin', signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId, photoRefs: refs }),
        })
        const body = await readGalleryResponse(response)
        if (!isCaptureGalleryPreviewResponse(body)) throw new Error('Invalid photo preview response')
        return body
      },
      onChange: (entries) => { if (active) setView({ sessionId, entries }) },
      onAccessLost,
      onMetadataInvalidated: () => { void onMetadataInvalidated() },
    })
    cacheRef.current = cache
    cache.setVisible([...visibleRef.current.values()], true)
    cache.select(selectedRef.current)
    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible') cache.refreshVisible()
    }
    const recover = () => {
      if (document.visibilityState === 'visible') cache.refreshVisible(true)
    }
    const interval = window.setInterval(refreshIfVisible, 1_000)
    const pageHide = () => cache.pause()
    window.addEventListener('focus', recover)
    window.addEventListener('online', recover)
    window.addEventListener('pagehide', pageHide)
    document.addEventListener('visibilitychange', recover)
    return () => {
      active = false
      cache.dispose()
      if (cacheRef.current === cache) cacheRef.current = null
      window.clearInterval(interval)
      window.removeEventListener('focus', recover)
      window.removeEventListener('online', recover)
      window.removeEventListener('pagehide', pageHide)
      document.removeEventListener('visibilitychange', recover)
    }
  }, [expiresAt, getServerNow, onAccessLost, onMetadataInvalidated, photoRefs, roomCode, sessionId])

  useEffect(() => {
    // Only a newly authorized metadata response resumes a BFCache/conflict pause.
    if (gallery) cacheRef.current?.resume()
  }, [gallery])

  const setVisible = useCallback((refs: GalleryPhotoRef[], visible: boolean) => {
    for (const ref of refs) {
      if (visible) visibleRef.current.set(galleryPhotoKey(ref), ref)
      else visibleRef.current.delete(galleryPhotoKey(ref))
    }
    cacheRef.current?.setVisible(refs, visible)
  }, [])
  const selectPhoto = useCallback((ref: GalleryPhotoRef | null) => {
    selectedRef.current = ref
    cacheRef.current?.select(ref)
  }, [])
  const retryPhoto = useCallback((ref: GalleryPhotoRef) => cacheRef.current?.retry(ref), [])
  const imageFailed = useCallback((ref: GalleryPhotoRef, url: string) => cacheRef.current?.reportImageError(ref, url), [])

  return { entries: view.sessionId === sessionId ? view.entries : {}, setVisible, selectPhoto, retryPhoto, imageFailed }
}
