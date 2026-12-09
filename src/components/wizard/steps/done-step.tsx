import { useEffect, useMemo, useRef, useState } from 'react'
import { CompositionStripPreview, type CompositionStripPreviewProps } from '@/components/gallery/composition-strip-preview'
import { useCaptureComposition } from '@/hooks/use-capture-composition'
import type { EditableCompositionConfig } from '@/lib/capture-composition-client'
import { galleryPhotoKey, type CaptureGallerySnapshot } from '@/lib/capture-gallery'
import { getStripPreviewSlots } from '@/lib/capture-strip-preview'
import { getStripFilename, renderStripPng, type StripRenderResult } from '@/lib/strip-renderer'
import { WizardShell } from '../wizard-shell'
import styles from './done-step.module.css'

type DoneStepProps = Pick<Parameters<typeof useCaptureComposition>[0], 'roomCode' | 'nowMs' | 'getServerNow' | 'onAccessLost'>
  & Pick<CompositionStripPreviewProps, 'entries' | 'onRetryPhoto' | 'onImageFailed'> & {
    gallery: CaptureGallerySnapshot
    onStripVisible: CompositionStripPreviewProps['onVisible']
  }

const COMPLETED_STEPS = ['Frame', 'Shoot', 'Pick', 'Style'] as const
const DRAFT_NOTICES: Partial<Record<ReturnType<typeof useCaptureComposition>['status'], string>> = {
  loading: 'Loading shared strip…',
  finalizing: 'Locking the strip for both of you…',
  revision_conflict: 'The shared strip changed. Load the latest version to review it before locking.',
  host_required: 'Only the host can lock the strip.',
  composition_not_ready: 'This strip can’t be locked for this capture session.',
  session_changed: 'The capture session changed. Reopen the gallery to see its strip.',
  invalid_render_config: 'The saved strip settings are invalid. Go back to review the strip.',
  unavailable: 'The shared strip couldn’t be loaded. Refresh the page to try again.',
}

type RenderError = Extract<StripRenderResult, { ok: false }>
const RENDER_NOTICES: Record<RenderError['code'], string> = {
  missing_photo: 'A photo couldn’t be loaded for the PNG.',
  image_decode_failed: 'A photo couldn’t be read for the PNG.',
  image_expired: 'A photo preview expired while preparing the PNG.',
  canvas_tainted: 'The browser couldn’t use a photo in the PNG.',
  render_failed: 'The PNG couldn’t be prepared.',
  canvas_unavailable: 'This browser can’t create the PNG.',
  filter_unavailable: 'This browser can’t export the strip’s filter.',
}

function LockedStripActions({
  roomCode, gallery: { photos, participants, expiresAt }, config, lockedAt, entries, getServerNow, onRetryPhoto,
}: Pick<DoneStepProps, 'roomCode' | 'gallery' | 'entries' | 'getServerNow' | 'onRetryPhoto'> & {
  config: EditableCompositionConfig
  lockedAt: string
}) {
  const slots = useMemo(() => getStripPreviewSlots({ photos, participants }, config.selectedPhotos), [photos, participants, config.selectedPhotos])
  const previews = useMemo(() => slots.map((slot) => slot && entries[galleryPhotoKey(slot.photo.ref)]), [entries, slots])
  const [result, setResult] = useState<StripRenderResult | null>(null)
  const [sharing, setSharing] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const feedback = useRef<HTMLParagraphElement>(null)
  const mounted = useRef(false)
  const deadlineMs = Date.parse(expiresAt)
  const filename = getStripFilename(roomCode, new Date(lockedAt))

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  // Prepare the file in memory so Share can open the native sheet from the click itself.
  useEffect(() => {
    if (result) return
    const now = getServerNow()
    if (now <= 0 || now >= deadlineMs) return
    const sources = previews.flatMap((preview) => preview?.url && !preview.refreshing &&
      typeof preview.expiresAtMs === 'number' && preview.expiresAtMs > now
      ? [{ url: preview.url, expiresAtMs: Math.min(preview.expiresAtMs, deadlineMs) }] : [])
    if (sources.length !== previews.length) return

    let active = true
    const images: HTMLImageElement[] = []
    const releaseImages = () => images.forEach((image) => image.removeAttribute('src'))
    const fail = () => {
      if (active && getServerNow() < deadlineMs) setResult({ ok: false, code: 'render_failed', retryable: true })
    }
    const timeout = window.setTimeout(() => {
      fail()
      active = false
      releaseImages()
    }, Math.min(12_000, deadlineMs - now))

    async function prepare() {
      const decoded = await Promise.all(sources.map(async ({ url, expiresAtMs }) => {
        const image = new Image()
        images.push(image)
        image.crossOrigin = 'anonymous'
        image.referrerPolicy = 'no-referrer'
        image.src = url
        try {
          await image.decode()
          return { image, expiresAtMs }
        } catch {
          return { image: null, expiresAtMs }
        }
      }))
      await document.fonts?.ready
      if (!active || getServerNow() >= deadlineMs) return
      const output = await renderStripPng({ ...config, sizeId: config.sizeId ?? '4cut' }, decoded, getServerNow, new Date(lockedAt))
      if (active && getServerNow() < deadlineMs) setResult(output)
    }
    void prepare().catch(fail).finally(() => {
      window.clearTimeout(timeout)
      releaseImages()
    })
    return () => {
      active = false
      window.clearTimeout(timeout)
      releaseImages()
    }
  }, [config, deadlineMs, getServerNow, lockedAt, previews, result])

  const unavailableSlot = previews.findIndex((entry) => entry === null || entry?.status === 'unavailable')
  const error: RenderError | null = result?.ok === false ? result : !result && unavailableSlot >= 0
    ? { ok: false, code: 'missing_photo', slot: unavailableSlot, retryable: true } : null

  function retry() {
    feedback.current?.focus({ preventScroll: true })
    if (error && 'slot' in error) {
      const photo = slots[error.slot]?.photo
      if (!photo) return
      onRetryPhoto(photo.ref)
    }
    setResult(null)
  }

  function canExportNow() {
    const now = getServerNow()
    return mounted.current && now > 0 && now < deadlineMs
  }

  function download() {
    if (!result?.ok || !canExportNow()) return
    try {
      const url = URL.createObjectURL(result.blob)
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      try {
        document.body.append(link)
        link.click()
      } finally {
        link.remove()
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      }
      setMessage('Saved to your device')
    } catch {
      setMessage('Couldn’t save the PNG. Try again.')
    }
  }

  async function share() {
    if (!result?.ok || sharing || !canExportNow()) return
    setSharing(true)
    setMessage(null)
    try {
      const files = [new File([result.blob], filename, { type: 'image/png' })]
      if (navigator.share && navigator.canShare?.({ files })) {
        await navigator.share({ files, title: 'Photobooth strip' })
        return
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
    } finally {
      if (mounted.current) setSharing(false)
    }
    download()
  }

  const canExport = result?.ok === true && !sharing
  return <>
    <button className="booth-button" type="button" disabled={!canExport} onClick={download}>Save strip</button>
    <div className={styles.secondaryActions}>
      <button className="booth-button" data-variant="secondary" type="button" disabled={!canExport}
        onClick={() => void share()}>{sharing ? 'Sharing…' : 'Share'}</button>
      <button className={`booth-button ${styles.copyLink}`} data-variant="secondary" type="button" disabled>
        Copy link <span className={styles.soon}>Soon</span>
      </button>
    </div>
    <p role="status" aria-atomic="true" tabIndex={-1} ref={feedback} className={styles.feedback}>
      {error ? RENDER_NOTICES[error.code] : !result ? 'Preparing your strip…' : message}
    </p>
    {error?.retryable && (!('slot' in error) || slots[error.slot]) && <button className="booth-button" data-variant="secondary"
      type="button" onClick={retry}>Retry PNG</button>}
  </>
}

export function DoneStep({ roomCode, gallery, nowMs, getServerNow, onAccessLost, entries, onStripVisible, onRetryPhoto, onImageFailed }: DoneStepProps) {
  const { sessionId, roomState, expiresAt, isHost } = gallery
  const draft = useCaptureComposition({ roomCode, sessionId, roomState, expiresAt, nowMs, getServerNow, onAccessLost,
    isHost, watchForLock: !isHost })
  const { status, lockedAt, savedConfig: config } = draft
  const feedback = useRef<HTMLParagraphElement>(null)

  let notice = DRAFT_NOTICES[status]
  if (lockedAt) notice = 'This strip is read-only.'
  else if (status === 'retryable') notice = config ? 'Couldn’t confirm the lock. Try again.' : 'Couldn’t load the shared strip.'
  else if (status === 'ready') {
    if (!config) notice = 'Go back to Pick to save four photos first.'
    else if (roomState !== 'active') notice = 'The room has ended. You can still view the strip.'
    else notice = isHost ? 'Lock this version so you can both save the same strip.' : 'Waiting for the host to lock the strip.'
  }

  return <WizardShell currentStep="Done" completedSteps={COMPLETED_STEPS} expiresAt={expiresAt}
    back={{ href: `/room/${encodeURIComponent(roomCode)}/gallery?step=decorate`, label: 'Back to decorations' }}>
    <section className={styles.step} aria-labelledby="done-title">
      <h1 id="done-title">Your strip is ready</h1>
      <div className={styles.layout}>
        <div className={styles.preview}>
          <CompositionStripPreview config={config} photos={gallery.photos} participants={gallery.participants}
            lockedAt={lockedAt} entries={entries} nowMs={nowMs}
            onVisible={onStripVisible} onRetryPhoto={onRetryPhoto} onImageFailed={onImageFailed} />
        </div>
        <div className={styles.actions}>
          <div className={styles.actionCard}>
            <p role="status" aria-atomic="true" tabIndex={-1} ref={feedback}>{notice}</p>
            {config && lockedAt ? <LockedStripActions roomCode={roomCode} gallery={gallery} config={config} lockedAt={lockedAt}
              entries={entries} getServerNow={getServerNow} onRetryPhoto={onRetryPhoto} /> : <>
              {!isHost && status === 'ready' && config && <p>This strip is read-only.</p>}
              {isHost && <button className="booth-button" type="button" disabled={!draft.canFinalize} onClick={() => {
                feedback.current?.focus({ preventScroll: true })
                void draft.finalize()
              }}>{status === 'finalizing' ? 'Locking…' : 'Lock strip'}</button>}
              {draft.loadLatest && <button className="booth-button" data-variant="secondary" type="button" onClick={() => {
                feedback.current?.focus({ preventScroll: true })
                void draft.loadLatest?.()
              }}>Load latest</button>}
              {draft.retryLoad && <button className="booth-button" data-variant="secondary" type="button" onClick={() => {
                feedback.current?.focus({ preventScroll: true })
                void draft.retryLoad?.()
              }}>Retry strip</button>}
            </>}
          </div>
          {config && lockedAt && <ul className={styles.upcoming} role="list" aria-label="Coming soon">
            <li><strong>Print this strip</strong><span className={styles.soon}>Soon</span></li>
            <li><strong>HD download</strong><span className={styles.soon}>Premium coming soon</span></li>
          </ul>}
        </div>
      </div>
    </section>
  </WizardShell>
}
