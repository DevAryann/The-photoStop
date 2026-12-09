import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useTransition, type KeyboardEvent } from 'react'
import { CompositionStripPreview, type CompositionStripPreviewProps } from '@/components/gallery/composition-strip-preview'
import { useCaptureComposition } from '@/hooks/use-capture-composition'
import { CAPTURE_COMPOSITION_SLOT_COUNT, findCaptureCompositionPhoto } from '@/lib/capture-composition'
import { resolveCaptureCompositionSetup } from '@/lib/capture-composition-client'
import { galleryPhotoKey, type CaptureGallerySnapshot } from '@/lib/capture-gallery'
import { PHOTO_FILTER_PRESET_IDS, PHOTO_FILTERS, type PhotoFilter } from '@/lib/photo-filters'
import { WizardShell } from '../wizard-shell'
import styles from './style-step.module.css'

type StyleStepProps = Pick<Parameters<typeof useCaptureComposition>[0], 'roomCode' | 'nowMs' | 'getServerNow' | 'onAccessLost'>
  & Pick<CompositionStripPreviewProps, 'entries' | 'onRetryPhoto' | 'onImageFailed'> & {
    gallery: CaptureGallerySnapshot
    onSampleVisible: CompositionStripPreviewProps['onVisible']
    onStripVisible: CompositionStripPreviewProps['onVisible']
  }

const COMPLETED_STEPS = ['Frame', 'Shoot', 'Pick'] as const
const FILTER_CARD = 'button[data-photo-filter]:enabled'
const DRAFT_NOTICES: Partial<Record<ReturnType<typeof useCaptureComposition>['status'], string>> = {
  composition_locked: 'This strip is read-only.',
  composition_not_ready: 'The shared strip is read-only for this session.',
  session_changed: 'The capture session changed. Reopen the gallery to see its strip.',
  invalid_render_config: 'This filter couldn’t be saved. Try saving again.',
  unavailable: 'The shared strip couldn’t be loaded. Refresh the page to try again.',
}

function onFilterGridKeyDown(event: KeyboardEvent<HTMLUListElement>) {
  const { target, currentTarget: grid, key } = event
  if (!(target instanceof HTMLButtonElement) || !target.matches(FILTER_CARD) ||
    !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(key)) return

  const cards = [...grid.querySelectorAll<HTMLButtonElement>(FILTER_CARD)]
  const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length
  const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }
  event.preventDefault()
  cards[cards.indexOf(target) + offset[key as keyof typeof offset]]?.focus()
}

export function StyleStep({
  roomCode, gallery, nowMs, getServerNow, onAccessLost, entries, onSampleVisible, onStripVisible, onRetryPhoto, onImageFailed,
}: StyleStepProps) {
  const { photos, participants, participantPosition, sessionId, roomState, expiresAt } = gallery
  const draft = useCaptureComposition({ roomCode, sessionId, roomState, expiresAt, nowMs, getServerNow, onAccessLost,
    watchForLock: !gallery.isHost })
  const { config, savedConfig, status, saved } = draft
  const router = useRouter()
  const [isContinuing, startContinuing] = useTransition()
  const gridRef = useRef<HTMLUListElement>(null)
  const feedbackRef = useRef<HTMLDivElement>(null)

  // Revision zero only suggests picks. Use the acknowledged filter as the baseline while editing.
  const savedFilter = savedConfig?.photoFilter
  const previewConfig = savedFilter && config?.selectedPhotos.length === CAPTURE_COMPOSITION_SLOT_COUNT
    ? { ...config, ...resolveCaptureCompositionSetup(config, roomCode) } : null
  const currentFilter = previewConfig?.photoFilter
  const filterIds = savedFilter && !PHOTO_FILTER_PRESET_IDS.some((id) => id === savedFilter)
    ? [...PHOTO_FILTER_PRESET_IDS, savedFilter] : PHOTO_FILTER_PRESET_IDS
  const canChoose = draft.canEdit && currentFilter !== undefined && !isContinuing
  const filterChanged = currentFilter !== undefined && currentFilter !== savedFilter
  const canSave = draft.canSave && filterChanged
  const canContinue = saved && previewConfig !== null
  const locked = status === 'composition_locked'

  const firstPick = previewConfig?.selectedPhotos.find(({ slot }) => slot === 0)
  const sample = firstPick && findCaptureCompositionPhoto(photos, firstPick)
  const sampleRef = sample?.ref
  const sampleEntry = sampleRef && entries[galleryPhotoKey(sampleRef)]
  const sampleUrl = (sampleEntry?.expiresAtMs ?? 0) > nowMs ? sampleEntry?.url : undefined
  const sampleUnavailable = sampleEntry?.status === 'unavailable'

  useEffect(() => {
    const grid = gridRef.current
    if (!grid || !sampleRef) return
    const refs = [sampleRef]
    let active = true
    const observer = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver((changes) => {
      const entry = changes.at(-1)
      if (active && entry) onSampleVisible(refs, entry.isIntersecting)
    }, { rootMargin: '120px 0px' }) : null
    if (observer) observer.observe(grid)
    else onSampleVisible(refs, true)
    return () => {
      active = false
      observer?.disconnect()
      onSampleVisible(refs, false)
    }
  }, [onSampleVisible, sampleRef])

  function chooseFilter(filter: PhotoFilter) {
    if (!canChoose || filter === currentFilter) return
    draft.edit('photoFilter', filter)
  }

  const saveLabel = status === 'loading' ? 'Loading shared strip…'
    : status === 'saving' ? 'Saving…' : previewConfig ? (saved ? 'Saved' : 'Not saved') : null
  const notice = DRAFT_NOTICES[status] ?? (roomState !== 'active' && previewConfig ? 'The room has ended. You can still view the strip.'
    : status === 'retryable' ? (config ? 'Couldn’t confirm the save. Your filter is still here.' : 'Couldn’t load the shared strip.') : null)
  const needsPicks = status === 'ready' && !previewConfig

  return <WizardShell currentStep="Style" completedSteps={COMPLETED_STEPS} expiresAt={expiresAt}
    back={{ href: `/room/${encodeURIComponent(roomCode)}/gallery?step=pick`, label: 'Back to Pick',
      confirmMessage: filterChanged ? 'Leave without saving this filter?' : undefined }}>
    <section className={styles.step} aria-labelledby="style-title">
      <header className={styles.heading}>
        <h1 id="style-title">Pick a filter</h1>
        <p>It changes the whole strip, for both of you.</p>
      </header>
      <form className={styles.layout} onSubmit={async (event) => {
        event.preventDefault()
        if (isContinuing || locked) return
        if (!canContinue) {
          if (!canSave) return
          feedbackRef.current?.focus({ preventScroll: true })
          if (!await draft.save()) return
        }
        startContinuing(() => router.push(`/room/${encodeURIComponent(roomCode)}/gallery?step=decorate`))
      }}>
        <aside className={styles.preview} aria-labelledby="style-preview-title">
          <div>
            <h2 id="style-preview-title">Strip preview</h2>
            {needsPicks ? <p role="status">{roomState === 'active'
              ? 'Go back to Pick and save four photos to try filters.' : 'There’s no saved strip for this room.'}</p>
              : currentFilter && <p>{PHOTO_FILTERS[currentFilter].label}</p>}
          </div>
          <CompositionStripPreview picker config={previewConfig} photos={photos} participants={participants}
            participantPosition={participantPosition} entries={entries} nowMs={nowMs}
            onVisible={onStripVisible} onRetryPhoto={onRetryPhoto} onImageFailed={onImageFailed} />
        </aside>

        <div className={styles.choices}>
          <ul className={styles.grid} ref={gridRef} role="list" aria-label="Photo filters" onKeyDown={onFilterGridKeyDown}>
            {filterIds.map((id) => {
              const { label, css } = PHOTO_FILTERS[id]
              const selected = id === currentFilter
              return <li key={id}>
                <button type="button" className={`${styles.option} booth-focus`} data-photo-filter={id}
                  aria-pressed={selected} disabled={!canChoose} onClick={() => chooseFilter(id)}>
                  <span className={styles.sample} aria-hidden="true">
                    {sample && sampleUrl && (
                      // Use the authorized, expiring URL directly; Next's optimizer would cache it.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={sampleUrl} alt="" width={sample.widthPx} height={sample.heightPx} loading="lazy" decoding="async"
                        referrerPolicy="no-referrer" draggable={false} style={{ filter: css }}
                        onError={() => onImageFailed(sample.ref, sampleUrl)} />
                    )}
                    {selected && <span className={styles.check}>
                      <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                        <path d="m3.5 8 3 3 6-6" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </span>}
                  </span>
                  <span>{label}</span>
                </button>
              </li>
            })}
          </ul>
          {sampleUnavailable && sampleRef && <div className={styles.sampleFeedback}>
            <p role="status">The sample photo couldn’t load.</p>
            <button className={`booth-button ${styles.secondary}`} data-variant="secondary" type="button"
              onClick={() => onRetryPhoto(sampleRef)}>Retry sample photo</button>
          </div>}
        </div>

        <div className={styles.footer}>
          <div className={styles.feedback}>
            <div aria-live="polite" aria-atomic="true" tabIndex={-1} ref={feedbackRef}>
              {status === 'conflict' ? <strong>Partner changed the strip —</strong> : saveLabel && <strong>{saveLabel}</strong>}
              {notice && <p>{notice}</p>}
              {locked && filterChanged && <p>Your unsaved filter is still here.</p>}
            </div>
            {draft.loadLatest && <button className={`booth-button ${styles.secondary}`} data-variant="secondary" type="button" onClick={() => {
              feedbackRef.current?.focus({ preventScroll: true })
              draft.loadLatest?.()
            }}>Load latest</button>}
            {draft.retryLoad && <button className={`booth-button ${styles.secondary}`} data-variant="secondary" type="button" onClick={() => {
              feedbackRef.current?.focus({ preventScroll: true })
              void draft.retryLoad?.()
            }}>Retry draft</button>}
          </div>
          {locked ? (
            <Link href={`/room/${encodeURIComponent(roomCode)}/gallery?step=done`} prefetch={false} className="booth-button w-full">
              View final strip
            </Link>
          ) : (
            <button className="booth-button w-full" type="submit" disabled={isContinuing || !(canContinue || canSave)}>
              {isContinuing ? 'Opening decorations…' : 'Continue to decorations'}
            </button>
          )}
        </div>
      </form>
    </section>
  </WizardShell>
}
