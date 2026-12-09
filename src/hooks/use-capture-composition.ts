import { useCallback, useEffect, useRef, useState } from 'react'
import type { CaptureGalleryAccess } from '@/lib/capture-gallery'
import {
  buildCaptureCompositionBody,
  createCaptureCompositionDraft,
  getCompositionCaptionError,
  isCaptureCompositionDirty,
  parseCaptureCompositionReply,
  type CaptureCompositionDraft,
  type CaptureCompositionReply,
  type EditableCompositionConfig,
} from '@/lib/capture-composition-client'

type DraftStatus = { status: 'loading' | 'ready' | 'saving' } | Exclude<CaptureCompositionReply, { status: 'ready' }>

interface CaptureCompositionOptions {
  roomCode: string
  sessionId: string
  roomState: CaptureGalleryAccess['roomState']
  expiresAt: string
  nowMs: number
  getServerNow: () => number
  onAccessLost: () => void
}

/** The gallery owns room access and the server clock; the draft is saved only on request. */
export function useCaptureComposition({
  roomCode, sessionId, roomState, expiresAt, nowMs, getServerNow, onAccessLost,
}: CaptureCompositionOptions) {
  const [draft, setDraft] = useState<CaptureCompositionDraft | null>(null)
  const [state, setState] = useState<DraftStatus>({ status: 'loading' })
  const requestRef = useRef<{ controller: AbortController; timeout: number } | null>(null)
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

  const request = useCallback(async (draftToSave?: CaptureCompositionDraft) => {
    if (requestRef.current || !hasAccess()) return
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 12_000)
    const pending = { controller, timeout }
    requestRef.current = pending
    const payload = draftToSave && buildCaptureCompositionBody(sessionId, draftToSave)
    setState({ status: payload ? 'saving' : 'loading' })
    try {
      const endpoint = `/api/rooms/${encodeURIComponent(roomCode)}/capture-session/composition`
      const response = await fetch(payload ? endpoint : `${endpoint}?sessionId=${encodeURIComponent(sessionId)}`, {
        cache: 'no-store', credentials: 'same-origin', redirect: 'error', signal: controller.signal,
        ...(payload && {
          method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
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
        : parseCaptureCompositionReply(status, body, sessionId, deadlineMs, payload?.expectedRevision)
      if (result.status === 'ready') {
        setDraft(createCaptureCompositionDraft(result.draft))
        setState({ status: result.locked ? 'composition_locked' : 'ready' })
        return !result.locked
      } else {
        setState(result)
        if (result.status === 'room_access_denied') {
          setDraft(null)
          stop()
        }
      }
    } catch {
      if (requestRef.current === pending && hasAccess()) setState({ status: 'retryable' })
    } finally {
      window.clearTimeout(timeout)
      if (requestRef.current === pending) requestRef.current = null
    }
  }, [deadlineMs, hasAccess, roomCode, sessionId, stop])

  useEffect(() => {
    // The parent anchors its server clock during mount effects.
    const initialLoad = window.setTimeout(() => void request(), 0)
    return () => {
      window.clearTimeout(initialLoad)
      cancelRequest()
    }
  }, [cancelRequest, request])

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

  const { status } = state
  const canEdit = draft !== null && !expired && roomState === 'active' &&
    (status === 'ready' || status === 'retryable' || status === 'invalid_render_config')
  const dirty = draft !== null && isCaptureCompositionDirty(draft)
  const captionError = draft ? getCompositionCaptionError(draft.config.caption) : null
  const canSave = canEdit && dirty && !captionError

  function edit<Field extends keyof EditableCompositionConfig>(field: Field, value: EditableCompositionConfig[Field]) {
    if (!canEdit || !hasAccess()) return
    setDraft((current) => current && { ...current, config: { ...current.config, [field]: value } })
    if (status === 'invalid_render_config' || status === 'retryable') setState({ status: 'ready' })
  }

  function save() {
    if (canSave && draft) return request(draft)
  }

  function loadLatest() {
    if (state.status !== 'conflict' || !hasAccess()) return
    // Adopt the exact revision/config pair returned by the conflict in one step.
    setDraft(createCaptureCompositionDraft(state.draft, true))
    setState({ status: 'ready' })
  }

  return {
    config: expired ? null : draft?.config ?? null,
    savedConfig: !expired && draft && draft.revision > 0 ? draft.savedConfig : null,
    status: expired ? 'expired' as const : status,
    saved: draft?.confirmed === true && !dirty,
    canEdit, canSave, captionError, edit, save,
    retryLoad: !expired && !draft && status === 'retryable' ? () => request() : undefined,
    loadLatest: !expired && status === 'conflict' ? loadLatest : undefined,
  }
}
