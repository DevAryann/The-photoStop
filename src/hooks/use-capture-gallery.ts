'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  CaptureGalleryRequestError,
  GALLERY_POLL_INTERVAL_MS,
  GALLERY_RETRY_COOLDOWN_MS,
  isCaptureGalleryResponse,
  type CaptureGalleryFailure,
  type CaptureGalleryResponse,
} from '@/lib/capture-gallery'
import { readGalleryResponse } from '@/lib/capture-gallery-client'

export type CaptureGalleryLoadStatus = 'loading' | 'ready' | 'empty' | 'not_ready' | 'unavailable' | 'error'
interface GalleryViewState {
  result: CaptureGalleryResponse | null
  status: CaptureGalleryLoadStatus
  error: CaptureGalleryFailure | null
  nowMs: number
  isRefreshing: boolean
}

function accessOf(result: CaptureGalleryResponse | null) {
  return result?.status === 'ready' ? result.gallery : result
}

function failureStatus(code: string): CaptureGalleryLoadStatus {
  return ['room_access_denied', 'gallery_integrity_error', 'session_changed'].includes(code) ? 'unavailable' : 'error'
}

function sameSources(previous: CaptureGalleryResponse, next: CaptureGalleryResponse) {
  if (previous.status !== 'ready' || next.status !== 'ready') return false
  return previous.gallery.photos.every((photo, index) => {
    const other = next.gallery.photos[index]
    return photo.ref.attemptId === other.ref.attemptId && photo.ref.position === other.ref.position &&
      photo.captureIndex === other.captureIndex && photo.capturedAt === other.capturedAt &&
      photo.widthPx === other.widthPx && photo.heightPx === other.heightPx && photo.fileSizeBytes === other.fileSizeBytes
  })
}

/** HTTP restores immutable sources and access; no camera, Presence, or lease. */
export function useCaptureGallery(
  roomCode: string,
  initialResult: CaptureGalleryResponse | null,
  initialFailure: CaptureGalleryFailure | null = null
) {
  const [state, setState] = useState<GalleryViewState>(() => ({
    result: initialResult,
    status: initialResult?.status ?? (initialFailure ? failureStatus(initialFailure.code) : 'loading'),
    error: initialFailure,
    nowMs: accessOf(initialResult)?.serverTimeMs ?? 0,
    isRefreshing: false,
  }))
  const resultRef = useRef(initialResult)
  const expectedSessionRef = useRef(
    initialResult?.status === 'ready' ? initialResult.gallery.sessionId : initialResult?.sessionId ?? null
  )
  const clockRef = useRef<{ serverTimeMs: number; monotonicMs: number } | null>(null)
  const mountedRef = useRef(false)
  const stoppedRef = useRef(initialFailure?.code === 'room_access_denied')
  const pausedRef = useRef(false)
  const generationRef = useRef(0)
  const requestRef = useRef<{ promise: Promise<void>; controller: AbortController; timeout: number } | null>(null)
  const stopMaintenanceRef = useRef<(() => void) | null>(null)
  const nextRequestAtRef = useRef(0)
  const lastRequestAtRef = useRef(-Infinity)
  const failuresRef = useRef(0)
  const failureCodeRef = useRef(initialFailure?.code ?? null)

  const getServerNow = useCallback(() => {
    const clock = clockRef.current
    return clock ? clock.serverTimeMs + Math.max(0, performance.now() - clock.monotonicMs) : 0
  }, [])

  const cancelRequest = useCallback(() => {
    const request = requestRef.current
    requestRef.current = null
    request?.controller.abort()
    if (request) window.clearTimeout(request.timeout)
  }, [])

  const loseAccess = useCallback(() => {
    stoppedRef.current = true
    generationRef.current += 1
    cancelRequest()
    stopMaintenanceRef.current?.()
    resultRef.current = null
    clockRef.current = null
    if (mountedRef.current) setState({
      result: null, status: 'unavailable', nowMs: 0, isRefreshing: false,
      error: { error: 'Room access is no longer available.', code: 'room_access_denied' },
    })
  }, [cancelRequest])

  const refresh = useCallback((force = false): Promise<void> => {
    if (!mountedRef.current || stoppedRef.current || pausedRef.current) return Promise.resolve()
    if (requestRef.current) return requestRef.current.promise
    const startedAt = performance.now()
    const access = accessOf(resultRef.current)
    if (access && getServerNow() >= Date.parse(access.expiresAt)) { loseAccess(); return Promise.resolve() }
    if (startedAt < lastRequestAtRef.current + GALLERY_RETRY_COOLDOWN_MS) return Promise.resolve()
    if (!force && failureCodeRef.current === 'session_changed') return Promise.resolve()
    if (!force && startedAt < nextRequestAtRef.current) return Promise.resolve()
    lastRequestAtRef.current = startedAt
    nextRequestAtRef.current = startedAt + GALLERY_RETRY_COOLDOWN_MS
    const controller = new AbortController()
    const generation = generationRef.current
    const timeout = window.setTimeout(() => controller.abort(), 12_000)
    setState((current) => ({ ...current, isRefreshing: true }))
    const promise = (async () => {
      try {
        const query = expectedSessionRef.current ? `?sessionId=${encodeURIComponent(expectedSessionRef.current)}` : ''
        const response = await fetch(
          `/api/rooms/${encodeURIComponent(roomCode)}/capture-session/gallery${query}`,
          { cache: 'no-store', credentials: 'same-origin', signal: controller.signal }
        )
        const result = await readGalleryResponse(response)
        if (!mountedRef.current || generation !== generationRef.current) return
        if (controller.signal.aborted) throw new Error('The gallery could not connect in time. Please retry.')
        if (!isCaptureGalleryResponse(result)) throw new Error('The gallery response was invalid. Please retry.')
        const nextSession = result.status === 'ready' ? result.gallery.sessionId : result.sessionId
        if (expectedSessionRef.current && nextSession !== expectedSessionRef.current) {
          throw new CaptureGalleryRequestError('The capture session changed. Reopen the gallery.', 409, 'session_changed')
        }
        expectedSessionRef.current = nextSession
        const previous = resultRef.current
        if (previous?.status === 'ready' && result.status === 'ready') {
          if (result.gallery.captureRevision < previous.gallery.captureRevision) return
          // Releasing a capture lease can change capture revision without
          // changing any completed sources. Keep the preview cache in that case.
          if (sameSources(previous, result)) {
            result.gallery.photos = previous.gallery.photos
          }
          if (result.gallery.participants.every((member, index) =>
            member.position === previous.gallery.participants[index].position &&
            member.label === previous.gallery.participants[index].label)) {
            result.gallery.participants = previous.gallery.participants
          }
        }
        const receivedAt = performance.now()
        // Using the whole round trip is conservative: slow transport shortens,
        // rather than extends, the local deadline. Device wall-clock skew is irrelevant.
        clockRef.current = {
          serverTimeMs: Math.max(getServerNow(), accessOf(result)!.serverTimeMs + receivedAt - startedAt),
          monotonicMs: receivedAt,
        }
        if (getServerNow() >= Date.parse(accessOf(result)!.expiresAt)) { loseAccess(); return }
        resultRef.current = result
        failuresRef.current = 0
        failureCodeRef.current = null
        setState({ result, status: result.status, error: null, nowMs: getServerNow(), isRefreshing: false })
      } catch (error) {
        if (!mountedRef.current || generation !== generationRef.current) return
        if (error instanceof CaptureGalleryRequestError && error.status === 401) { loseAccess(); return }
        const failure = {
          code: error instanceof CaptureGalleryRequestError ? error.code : 'gallery_load_failed',
          error: error instanceof Error && error.name !== 'AbortError'
            ? error.message : 'The gallery could not connect. Check your connection and retry.',
        }
        failuresRef.current += 1
        failureCodeRef.current = failure.code
        nextRequestAtRef.current = performance.now() + Math.min(30_000, 2_000 * 2 ** Math.min(failuresRef.current, 4))
        if (failureStatus(failure.code) === 'unavailable') resultRef.current = null
        setState((current) => ({
          ...current, result: resultRef.current,
          status: resultRef.current?.status ?? failureStatus(failure.code),
          error: failure, isRefreshing: false,
        }))
      } finally {
        window.clearTimeout(timeout)
        if (requestRef.current?.controller === controller) requestRef.current = null
        if (mountedRef.current && generation === generationRef.current) {
          setState((current) => current.isRefreshing ? { ...current, isRefreshing: false } : current)
        }
      }
    })()
    requestRef.current = { promise, controller, timeout }
    return promise
  }, [getServerNow, loseAccess, roomCode])

  useEffect(() => {
    mountedRef.current = true
    pausedRef.current = false
    if (stoppedRef.current) return () => { mountedRef.current = false }
    const initialAccess = accessOf(resultRef.current)
    if (initialAccess) {
      clockRef.current = { serverTimeMs: initialAccess.serverTimeMs, monotonicMs: performance.now() }
      nextRequestAtRef.current = performance.now() + GALLERY_RETRY_COOLDOWN_MS
    }
    // Server metadata is reused on hydration; do not query the same source twice.
    const initialTimer = !initialResult && !initialFailure ? window.setTimeout(() => void refresh(), 0) : null
    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    const pageHide = () => {
      pausedRef.current = true
      generationRef.current += 1
      cancelRequest()
      resultRef.current = null
      setState((current) => ({ ...current, result: null, status: 'loading', isRefreshing: false }))
    }
    const pageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return
      pausedRef.current = false
      void refresh(true)
    }
    const poll = window.setInterval(refreshIfVisible, GALLERY_POLL_INTERVAL_MS)
    const clockTick = window.setInterval(() => {
      if (stoppedRef.current || pausedRef.current) return
      const access = accessOf(resultRef.current)
      if (!access) return
      const nowMs = getServerNow()
      if (nowMs >= Date.parse(access.expiresAt)) { loseAccess(); return }
      if (document.visibilityState === 'visible') setState((current) => ({ ...current, nowMs }))
    }, 1_000)
    window.addEventListener('focus', refreshIfVisible)
    window.addEventListener('online', refreshIfVisible)
    window.addEventListener('pagehide', pageHide)
    window.addEventListener('pageshow', pageShow)
    document.addEventListener('visibilitychange', refreshIfVisible)
    const stopMaintenance = () => {
      if (initialTimer !== null) window.clearTimeout(initialTimer)
      window.clearInterval(poll)
      window.clearInterval(clockTick)
      window.removeEventListener('focus', refreshIfVisible)
      window.removeEventListener('online', refreshIfVisible)
      window.removeEventListener('pagehide', pageHide)
      window.removeEventListener('pageshow', pageShow)
      document.removeEventListener('visibilitychange', refreshIfVisible)
    }
    stopMaintenanceRef.current = stopMaintenance
    return () => {
      mountedRef.current = false
      generationRef.current += 1
      cancelRequest()
      stopMaintenance()
      if (stopMaintenanceRef.current === stopMaintenance) stopMaintenanceRef.current = null
    }
  }, [cancelRequest, getServerNow, initialFailure, initialResult, loseAccess, refresh])

  const retry = useCallback(() => {
    // Crossing to a new session requires an explicit user action, never a poll.
    if (failureCodeRef.current === 'session_changed') expectedSessionRef.current = null
    return refresh(true)
  }, [refresh])
  return { ...state, gallery: state.result?.status === 'ready' ? state.result.gallery : null, retry, loseAccess, getServerNow }
}
