import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, useTransition, type KeyboardEvent } from 'react'
import { CompositionStripPreview } from '@/components/gallery/composition-strip-preview'
import { useCaptureComposition } from '@/hooks/use-capture-composition'
import { CAPTURE_COMPOSITION_SLOT_COUNT, type SelectedPhoto } from '@/lib/capture-composition'
import { resolveCaptureCompositionSetup } from '@/lib/capture-composition-client'
import { galleryPhotoKey, type CaptureGalleryFailure, type CaptureGalleryPhoto, type CaptureGallerySnapshot, type GalleryPhotoRef } from '@/lib/capture-gallery'
import type { GalleryPreviewEntries } from '@/lib/capture-gallery-preview-cache'
import { WizardShell } from '../wizard-shell'
import styles from './pick-step.module.css'

type PickStepProps = Pick<Parameters<typeof useCaptureComposition>[0], 'roomCode' | 'nowMs' | 'getServerNow' | 'onAccessLost'> & {
  gallery: CaptureGallerySnapshot
  entries: GalleryPreviewEntries
  onPhotosVisible: (refs: GalleryPhotoRef[], visible: boolean) => void
  onStripVisible: (refs: GalleryPhotoRef[], visible: boolean) => void
  onRetryPhoto: (ref: GalleryPhotoRef) => void
  onImageFailed: (ref: GalleryPhotoRef, url: string) => void
  galleryError: CaptureGalleryFailure | null
  isRefreshing: boolean
  onRetryGallery: () => Promise<void>
}

const SLOT_COUNT = CAPTURE_COMPOSITION_SLOT_COUNT
const COMPLETED_STEPS = ['Frame', 'Shoot'] as const
const PHOTO_TILE = 'button[data-pick-photo]'
const DRAFT_NOTICES: Partial<Record<ReturnType<typeof useCaptureComposition>['status'], string>> = {
  composition_locked: 'This strip is read-only.',
  composition_not_ready: 'The shared strip is read-only for this session.',
  session_changed: 'The capture session changed. Reopen the gallery to see its strip.',
  invalid_render_config: 'These picks couldn’t be saved. Check your selection and try again.',
  unavailable: 'The shared strip couldn’t be loaded. Refresh the page to try again.',
}

function onPhotoGridKeyDown(event: KeyboardEvent<HTMLUListElement>) {
  const { target, currentTarget: grid, key } = event
  if (!(target instanceof HTMLButtonElement) || !target.matches(PHOTO_TILE) ||
    !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(key)) return

  const tiles = [...grid.querySelectorAll<HTMLButtonElement>(PHOTO_TILE)]
  const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length
  const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }
  event.preventDefault()
  tiles[tiles.indexOf(target) + offset[key as keyof typeof offset]]?.focus()
}

export function PickStep({
  roomCode, gallery, nowMs, getServerNow, onAccessLost, entries,
  onPhotosVisible, onStripVisible, onRetryPhoto, onImageFailed, galleryError, isRefreshing, onRetryGallery,
}: PickStepProps) {
  const { photos, participants, participantPosition, sessionId, roomState, expiresAt } = gallery
  const draft = useCaptureComposition({ roomCode, sessionId, roomState, expiresAt, nowMs, getServerNow, onAccessLost })
  const { config, status } = draft
  const previewConfig = config && { ...config, ...resolveCaptureCompositionSetup(config, roomCode) }
  const selectedPhotos = config?.selectedPhotos ?? []
  const router = useRouter()
  const [isContinuing, startContinuing] = useTransition()
  const hasFourPicks = selectedPhotos.length === SLOT_COUNT
  const canSave = draft.canSave && hasFourPicks
  const canContinue = draft.saved && hasFourPicks
  const canEdit = draft.canEdit && !isContinuing
  const gridRef = useRef<HTMLUListElement>(null)
  const feedbackRef = useRef<HTMLDivElement>(null)
  const [announcement, setAnnouncement] = useState<{ text: string; swapped?: boolean } | null>(null)

  useEffect(() => {
    if (!announcement) return
    const timer = window.setTimeout(() => setAnnouncement(null), 3_200)
    return () => window.clearTimeout(timer)
  }, [announcement])

  useEffect(() => {
    const grid = gridRef.current
    if (!grid) return
    const tiles = [...grid.querySelectorAll(PHOTO_TILE)]
    const refs = photos.map((photo) => photo.ref)
    let active = true
    if (typeof IntersectionObserver !== 'undefined') {
      const tileRefs = new Map(tiles.map((tile, index) => [tile, refs[index]]))
      const observer = new IntersectionObserver((changes) => {
        if (!active) return
        const visible: GalleryPhotoRef[] = []
        const hidden: GalleryPhotoRef[] = []
        for (const { target, isIntersecting } of changes) {
          const ref = tileRefs.get(target)
          if (ref) (isIntersecting ? visible : hidden).push(ref)
        }
        if (visible.length) onPhotosVisible(visible, true)
        if (hidden.length) onPhotosVisible(hidden, false)
      }, { rootMargin: '120px 0px' })
      tiles.forEach((tile) => observer.observe(tile))
      return () => { active = false; observer.disconnect(); onPhotosVisible(refs, false) }
    }

    const check = () => tiles.forEach((tile, index) => {
      const bounds = tile.getBoundingClientRect()
      onPhotosVisible([refs[index]], bounds.bottom > -120 && bounds.top < window.innerHeight + 120)
    })
    check()
    window.addEventListener('scroll', check, { passive: true })
    window.addEventListener('resize', check)
    return () => {
      window.removeEventListener('scroll', check)
      window.removeEventListener('resize', check)
      onPhotosVisible(refs, false)
    }
  }, [onPhotosVisible, photos])

  function togglePhoto(photo: CaptureGalleryPhoto, selection: SelectedPhoto | undefined) {
    if (!canEdit) return
    if (selection) {
      const remaining = selectedPhotos.filter((item) => item.slot !== selection.slot).map((item) =>
        item.slot > selection.slot ? { ...item, slot: item.slot - 1 } : item)
      draft.edit('selectedPhotos', remaining)
      return
    }

    const next = { moment: photo.captureIndex, position: photo.ref.position }
    if (selectedPhotos.length === SLOT_COUNT) {
      // Array order records when an item was picked; slot records where it prints.
      const [oldest, ...remaining] = selectedPhotos
      draft.edit('selectedPhotos', [...remaining, { ...next, slot: oldest.slot }])
      setAnnouncement({ text: `Swapped moment ${oldest.moment}`, swapped: true })
      return
    }
    draft.edit('selectedPhotos', [...selectedPhotos, { ...next, slot: selectedPhotos.length }])
  }

  function movePhoto(selection: SelectedPhoto, offset: number, label: string) {
    const target = selection.slot + offset
    if (!canEdit || target < 0 || target >= selectedPhotos.length) return
    draft.edit('selectedPhotos', selectedPhotos.map((item) => {
      if (item.slot === selection.slot) return { ...item, slot: target }
      if (item.slot === target) return { ...item, slot: selection.slot }
      return item
    }))
    setAnnouncement({ text: `${label} moved to slot ${target + 1}.` })
  }

  const saveLabel = status === 'loading' ? 'Loading shared strip…'
    : status === 'saving' ? 'Saving…'
    : config ? (draft.saved ? 'Saved' : 'Not saved') : null
  const notice = DRAFT_NOTICES[status] ?? (roomState !== 'active' && config ? 'The room has ended. You can still view the strip.'
    : status === 'retryable' ? (config ? 'Couldn’t confirm the save. Your picks are still here.' : 'Couldn’t load the shared strip.')
    : null)

  return <WizardShell
    currentStep="Pick" completedSteps={COMPLETED_STEPS} expiresAt={expiresAt}
    back={{ href: `/room/${encodeURIComponent(roomCode)}/gallery?step=gallery`, label: 'Back to all photos',
      confirmMessage: config && !draft.saved ? 'Leave without saving this selection?' : undefined }}
  >
    <section className={styles.step} aria-labelledby="pick-title">
      <header className={styles.heading}>
        <h1 id="pick-title">Pick your 4</h1>
        <p>Tap a photo to swap it in or out. You both edit the same strip.</p>
      </header>
      {galleryError && <div className={styles.connection} role="status">
        <p>Your connection paused. You can keep viewing loaded photos.</p>
        <button className={`${styles.secondary} booth-focus`} type="button" disabled={isRefreshing} onClick={() => void onRetryGallery()}>
          {isRefreshing ? 'Reconnecting…' : 'Retry connection'}
        </button>
      </div>}
      <form className={styles.form} onSubmit={(event) => {
        event.preventDefault()
        if (isContinuing) return
        if (canContinue) {
          startContinuing(() => router.push(`/room/${encodeURIComponent(roomCode)}/gallery?step=style`))
        } else if (canSave) {
          feedbackRef.current?.focus({ preventScroll: true })
          void draft.save()
        }
      }}>
        <aside className={styles.preview} aria-labelledby="pick-preview-title">
          <div className={styles.previewCopy}>
            <h2 id="pick-preview-title">Strip preview</h2>
            <p className={styles.count} aria-live="polite">{selectedPhotos.length} of {SLOT_COUNT} selected</p>
            <p className={styles.previewHint}>Numbered photos appear on the strip from top to bottom.</p>
          </div>
          <CompositionStripPreview
            picker config={previewConfig} photos={photos} participants={participants} participantPosition={participantPosition}
            entries={entries} nowMs={nowMs} onVisible={onStripVisible} onRetryPhoto={onRetryPhoto} onImageFailed={onImageFailed}
          />
        </aside>

        <section className={styles.choices} aria-labelledby="pick-photos-title">
          <header className={styles.choicesHeading}>
            <h2 id="pick-photos-title">All {photos.length} photos</h2>
            <p>Use the arrows to change the strip order.</p>
          </header>
          <ul className={styles.grid} ref={gridRef} role="list" onKeyDown={onPhotoGridKeyDown}>
            {photos.map((photo) => {
              const key = galleryPhotoKey(photo.ref)
              const selection = selectedPhotos.find(({ moment, position }) => moment === photo.captureIndex && position === photo.ref.position)
              const author = photo.ref.position === participantPosition ? 'You' : 'Partner'
              const label = `Moment ${photo.captureIndex}, ${author.toLowerCase()}`
              const entry = entries[key]
              const url = (entry?.expiresAtMs ?? 0) > nowMs ? entry.url : undefined
              const unavailable = entry?.status === 'unavailable'

              return <li key={key} className={styles.choice}>
                <button
                  type="button" data-pick-photo className={`${styles.tile} booth-focus`}
                  aria-label={label} aria-pressed={Boolean(selection)} aria-describedby={selection ? `${key}-slot` : undefined}
                  disabled={!canEdit} onClick={() => togglePhoto(photo, selection)}
                >
                  <span className={styles.thumbnail}>
                    {url ? (
                      // Expiring, private URLs must not pass through an image optimizer.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={url} alt={label} width={photo.widthPx} height={photo.heightPx} loading="lazy" decoding="async"
                        referrerPolicy="no-referrer" draggable={false} className={styles.image} onError={() => onImageFailed(photo.ref, url)} />
                    ) : unavailable ? <span className={styles.placeholder}>Unavailable</span>
                      : <span className={styles.spinner} aria-hidden="true" />}
                    <span className={styles.badge} aria-hidden="true">
                      {selection && selection.slot + 1}
                      <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
                        <path d={selection ? 'm3.5 8 3 3 6-6' : 'M8 3v10M3 8h10'} stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </span>
                  </span>
                  <span className={styles.photoLabel}><strong>Moment {photo.captureIndex}</strong><span>{author}</span></span>
                </button>
                {unavailable && <button type="button" className={`${styles.secondary} ${styles.retry} booth-focus`}
                  aria-label={`Retry photo: ${label}`} onClick={() => onRetryPhoto(photo.ref)}>Retry photo</button>}
                {selection && <div className={styles.move}>
                  <span className="sr-only" id={`${key}-slot`}>Strip slot {selection.slot + 1}</span>
                  {([-1, 1] as const).map((offset) => {
                    const action = offset === -1 ? 'Move up' : 'Move down'
                    const atEdge = offset === -1 ? selection.slot === 0 : selection.slot === selectedPhotos.length - 1
                    return <button type="button" className={`${styles.moveButton} booth-focus`} key={offset}
                       aria-label={`${action}: ${label}`} title={action} aria-disabled={atEdge} disabled={!canEdit}
                      onClick={() => movePhoto(selection, offset, label)}>
                      <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                        <path d={offset === -1 ? 'M10 15V5m-4 4 4-4 4 4' : 'M10 5v10m-4-4 4 4 4-4'} stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </button>
                  })}
                </div>}
              </li>
            })}
          </ul>
        </section>

        <div className={styles.footer}>
          <div className={styles.feedback}>
            <div aria-live="polite" aria-atomic="true" ref={feedbackRef} tabIndex={-1}>
              {status === 'conflict' ? <strong>Partner changed the strip —</strong> : saveLabel && <strong>{saveLabel}</strong>}
              {notice && <p>{notice}</p>}
            </div>
            {draft.loadLatest && <button className={`${styles.secondary} booth-focus`} type="button" onClick={() => {
              feedbackRef.current?.focus({ preventScroll: true })
              draft.loadLatest?.()
            }}>Load latest</button>}
            {draft.retryLoad && <button className={`${styles.secondary} booth-focus`} type="button" onClick={() => {
              feedbackRef.current?.focus({ preventScroll: true })
              void draft.retryLoad?.()
            }}>Retry draft</button>}
          </div>
          <button className="booth-button w-full" type="submit" disabled={isContinuing || !(canSave || canContinue)}>
            {isContinuing ? 'Opening filters…' : canContinue ? 'Continue to filters' : 'Save selection'}
          </button>
        </div>
      </form>
      <div className={announcement?.swapped ? styles.toast : 'sr-only'} role="status" aria-atomic="true">{announcement?.text}</div>
    </section>
  </WizardShell>
}
