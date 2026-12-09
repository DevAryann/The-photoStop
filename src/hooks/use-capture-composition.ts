import { useCallback, useEffect, useRef, useState } from 'react'
import { GALLERY_POLL_INTERVAL_MS, type CaptureGalleryAccess } from '@/lib/capture-gallery'
import {
  buildCaptureCompositionBody,
  createCaptureCompositionDraft,
  getCompositionCaptionError,
  isCaptureCompositionDirty,
  parseCaptureCompositionReply,
  parseFinalizeCaptureCompositionReply,
  type CaptureCompositionDraft,
  type EditableCompositionConfig,
  type FinalizeCaptureCompositionReply,
} from '@/lib/capture-composition-client'

type DraftStatus = { status: 'loading' | 'ready' | 'saving' | 'finalizing' } |
  { status: 'composition_locked'; lockedAt: string } | Exclude<FinalizeCaptureCompositionReply, { status: 'ready' }>

type CompositionRequest = { kind: 'load' | 'watch' } | { kind: 'save'; draft: CaptureCompositionDraft } |
  { kind: 'finalize'; revision: number }

interface CaptureCompositionOptions {
  roomCode: string
  sessionId: string
  roomState: CaptureGalleryAccess['roomState']
  expiresAt: string
  nowMs: number
  getServerNow: () => number
  onAccessLost: () => void
  isHost?: boolean
  watchForLock?: boolean
}

/** The gallery owns room access and the server clock; the draft is saved only on request. */
export function useCaptureComposition({
  roomCode, sessionId, roomState, expiresAt, nowMs, getServerNow, onAccessLost, isHost = false, watchForLock = false,
}: CaptureCompositionOptions) {
  const [draft, setDraft] = useState<CaptureCompositionDraft | null>(null)
  const [state, setState] = useState<DraftStatus>({ status: 'loading' })
  const requestRef = useRef<{ controller: AbortController; timeout: number; background: boolean } | null>(null)
  const stoppedRef = useRef(false)
  const deadlineMs = Date.parse(expiresAt)
  const expired = !(nowMs < deadlineMs)

  const hasAccess = useCallback(() => {
    const serverNow = getServerNow()
    return !stoppedRef.current && serverNow > 0 && serverNow < deadlineMs
  }, [deadlineMs, getServerNow])

  const cancelRequest = useCallback(() => {
    const pending = requestRef.current
    requestRef.current = null
    if (!pending) return
    window.clearTimeout(pending.timeout)
    pending.controller.abort()
  }, [])

  const stop = useCallback(() => {
    if (stoppedRef.current) return
    stoppedRef.current = true
    cancelRequest()
    onAccessLost()
  }, [cancelRequest, onAccessLost])

  const request = useCallback(async (action: CompositionRequest = { kind: 'load' }) => {
    const { kind } = action
    const background = kind === 'watch'
    if (!hasAccess()) return
    if (requestRef.current) {
      if (background || !requestRef.current.background) return
      cancelRequest()
    }
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 12_000)
    const pending = { controller, timeout, background }
    requestRef.current = pending
    const payload = kind === 'save' ? buildCaptureCompositionBody(sessionId, action.draft)
      : kind === 'finalize' ? { expectedRevision: action.revision } : null
    if (!background) setState({ status: kind === 'save' ? 'saving' : kind === 'finalize' ? 'finalizing' : 'loading' })
    try {
      const endpoint = `/api/rooms/${encodeURIComponent(roomCode)}/capture-session/composition`
      const url = kind === 'finalize' ? `${endpoint}/finalize` : payload ? endpoint : `${endpoint}?sessionId=${encodeURIComponent(sessionId)}`
      const response = await fetch(url, {
        cache: 'no-store', credentials: 'same-origin', redirect: 'error', signal: controller.signal,
        ...(payload && {
          method: kind === 'finalize' ? 'POST' : 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
        }),
      })
      const { status } = response
      let body: unknown = null
      if (status !== 401 && status !== 503) {
        try {
          body = await response.json()
        } catch (error) {
          // A truncated connection can fail while reading the body. Only malformed JSON is a protocol error.
          if (!(error instanceof SyntaxError)) throw error
        }
      }
      if (requestRef.current !== pending || !hasAccess()) return
      const result = controller.signal.aborted && status !== 401
        ? { status: 'retryable' } as const
        : kind === 'finalize' ? parseFinalizeCaptureCompositionReply(status, body, sessionId, deadlineMs, action.revision)
          : parseCaptureCompositionReply(status, body, sessionId, deadlineMs, payload?.expectedRevision)
      if (result.status === 'ready') {
        if (background && !result.locked) return
        // Disable writes on lock, but keep any unsaved local edits in the editor.
        setDraft((current) => background && current && isCaptureCompositionDirty(current)
          ? current : createCaptureCompositionDraft(result.draft))
        setState(result.locked ? { status: 'composition_locked', lockedAt: result.lockedAt } : { status: 'ready' })
        return !result.locked
      } else {
        if (background && (result.status === 'retryable' || result.status === 'unavailable')) return
        setState(result)
        if (result.status === 'room_access_denied') {
          setDraft(null)
          stop()
        }
      }
    } catch {
      if (!background && requestRef.current === pending && hasAccess()) setState({ status: 'retryable' })
    } finally {
      window.clearTimeout(timeout)
      if (requestRef.current === pending) requestRef.current = null
    }
  }, [cancelRequest, deadlineMs, hasAccess, roomCode, sessionId, stop])

  useEffect(() => {
    // The parent anchors its server clock during mount effects.
    const initialLoad = window.setTimeout(() => void request(), 0)
    return () => {
      window.clearTimeout(initialLoad)
      cancelRequest()
    }
  }, [cancelRequest, request])

  const { status } = state
  const lockedAt = 'lockedAt' in state ? state.lockedAt : null
  const shouldWatch = watchForLock && !expired && !lockedAt && status !== 'room_access_denied' && status !== 'session_changed'
  useEffect(() => {
    if (!shouldWatch) return
    let timer = window.setTimeout(checkLock, GALLERY_POLL_INTERVAL_MS)
    function checkLock() {
      window.clearTimeout(timer)
      if (document.visibilityState === 'visible') void request({ kind: 'watch' })
      timer = window.setTimeout(checkLock, GALLERY_POLL_INTERVAL_MS)
    }
    window.addEventListener('focus', checkLock)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('focus', checkLock)
    }
  }, [request, shouldWatch])

  useEffect(() => {
    const remaining = () => deadlineMs - Math.max(nowMs, getServerNow())
    let timer = window.setTimeout(checkDeadline, Math.max(0, Math.ceil(remaining())))
    function checkDeadline() {
      const delay = remaining()
      if (delay > 0) {
        timer = window.setTimeout(checkDeadline, Math.ceil(delay))
        return
      }
      stop()
    }
    return () => window.clearTimeout(timer)
  }, [deadlineMs, getServerNow, nowMs, stop])

  const canEdit = draft !== null && !expired && roomState === 'active' &&
    (status === 'ready' || status === 'retryable' || status === 'invalid_render_config')
  const dirty = draft !== null && isCaptureCompositionDirty(draft)
  const captionError = draft ? getCompositionCaptionError(draft.config.caption) : null
  const canSave = canEdit && dirty && !captionError
  const saved = draft?.confirmed === true && !dirty
  const canFinalize = isHost && saved && !expired && roomState === 'active' && (status === 'ready' || status === 'retryable')

  function edit<Field extends keyof EditableCompositionConfig>(field: Field, value: EditableCompositionConfig[Field]) {
    if (!canEdit || !hasAccess()) return
    setDraft((current) => current && { ...current, config: { ...current.config, [field]: value } })
    if (status === 'invalid_render_config' || status === 'retryable') setState({ status: 'ready' })
  }

  function save() {
    if (canSave && draft) return request({ kind: 'save', draft })
  }

  function finalize() {
    if (canFinalize && draft && draft.revision > 0) return request({ kind: 'finalize', revision: draft.revision })
  }

  function loadLatest() {
    if (!hasAccess()) return
    if (state.status === 'revision_conflict') {
      setDraft(null)
      return request()
    }
    if (state.status !== 'conflict') return
    // Adopt the exact revision/config pair returned by the conflict in one step.
    setDraft(createCaptureCompositionDraft(state.draft, true))
    setState({ status: 'ready' })
  }

  return {
    config: expired ? null : draft?.config ?? null,
    savedConfig: !expired && draft && draft.revision > 0 ? draft.savedConfig : null,
    status: expired ? 'expired' as const : status,
    lockedAt: expired ? null : lockedAt,
    saved, canFinalize, finalize,
    canEdit, canSave, captionError, edit, save,
    retryLoad: !expired && !draft && status === 'retryable' ? () => request() : undefined,
    loadLatest: !expired && (status === 'conflict' || status === 'revision_conflict') ? loadLatest : undefined,
  }
}
