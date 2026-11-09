'use client'

import Link from 'next/link'
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import {
  galleryPhotoKey,
  type CaptureGalleryFailure,
  type CaptureGalleryPhoto,
  type CaptureGallerySnapshot,
  type GalleryPhotoRef,
} from '@/lib/capture-gallery'
import type { GalleryPreviewEntries, GalleryPreviewEntry } from '@/lib/capture-gallery-preview-cache'
import type { CaptureGalleryLoadStatus } from '@/hooks/use-capture-gallery'
import styles from './capture-gallery.module.css'

// A photo-led extension of the booth: cream paper, restrained rose, six ordered
// A/B pairs. Native detail viewing is the only photo action in this read-only phase.

function Arrow({ direction = 'left' }: { direction?: 'left' | 'right' }) {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d={direction === 'left' ? 'M19 12H5m6-6-6 6 6 6' : 'M5 12h14m-6-6 6 6-6 6'} stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
}

function PhotoIcon() {
  return <svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <rect x="4" y="5" width="24" height="22" rx="3" stroke="currentColor" strokeWidth="1.5" />
    <circle cx="11" cy="12" r="2" stroke="currentColor" strokeWidth="1.5" />
    <path d="m5 24 7-7 5 4 5-6 5 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
}

function timeUtc(value: string) { return `${new Date(value).toISOString().slice(11, 16)} UTC` }

export function CaptureGalleryShell({ code, children }: { code: string; children: ReactNode }) {
  return <main className={styles.surface}>
    <div className={styles.container}>
      <nav className={styles.navigation} aria-label="Gallery navigation">
        <Link href={`/room/${encodeURIComponent(code)}`} prefetch={false} className={styles.backLink}><Arrow /> Back to room</Link>
        <span className={styles.roomCode}>{code}</span>
      </nav>
      {children}
    </div>
  </main>
}

function Deadline({ expiresAt, nowMs }: { expiresAt: string; nowMs: number }) {
  const remaining = Math.max(0, Date.parse(expiresAt) - nowMs)
  return <div className={styles.deadline}>
    <span>Available until <strong><time dateTime={expiresAt} title={expiresAt}>{timeUtc(expiresAt)}</time></strong></span>
    <span aria-hidden="true">{remaining < 60_000 ? 'Less than a minute left' : `${Math.ceil(remaining / 60_000)} minutes left`}</span>
  </div>
}

function ExpiryNotice({ expiresAt, nowMs }: { expiresAt: string; nowMs: number }) {
  const remaining = Date.parse(expiresAt) - nowMs
  if (remaining > 5 * 60_000) return null
  return <p className={styles.notice} role="status">
    {remaining <= 60_000 ? 'Room access ends in less than a minute.' : 'Room access ends in less than five minutes.'}
    {' '}Browsing does not extend the original 30-minute room lifetime.
  </p>
}

export function CaptureGalleryLoading() {
  return <section aria-busy="true" aria-labelledby="gallery-loading-title">
    <header className={styles.header}>
      <div><h1 id="gallery-loading-title" className={styles.title}>Loading your photos…</h1><p className={styles.subtitle}>Opening your shared moments. No camera needed.</p></div>
    </header>
    <div className={styles.moments} aria-hidden="true">
      {Array.from({ length: 6 }, (_, index) => <div className={styles.moment} key={index}>
        <div className={styles.momentHeading}><div className={styles.skeletonLabel} /></div>
        <div className={styles.pair}>{['A', 'B'].map((position) => <div key={position}>
          <div className={`${styles.photoFrame} ${styles.skeleton}`} /><div className={styles.skeletonLabel} />
        </div>)}</div>
      </div>)}
    </div>
  </section>
}

export function CaptureGalleryState({
  code, status, failure, busy = false, onRetry,
}: {
  code: string
  status: CaptureGalleryLoadStatus
  failure?: CaptureGalleryFailure | null
  busy?: boolean
  onRetry?: () => void
}) {
  const denied = failure?.code === 'room_access_denied'
  const unavailable = status === 'unavailable'
  const title = status === 'empty' ? 'No shared moments yet'
    : status === 'not_ready' ? 'Your session is still capturing'
    : denied ? 'Room access is no longer available'
    : unavailable ? 'These photo pairs are unavailable' : 'Your photos couldn’t load'
  const description = status === 'empty' ? 'Complete a synchronized session to see your six shared moments here.'
    : status === 'not_ready' ? 'Once all six moments are safely stored, both of you can revisit them here without your cameras.'
    : denied ? 'This room may have expired, or this browser no longer has its participant access. A room link alone cannot restore it.'
    : failure?.error ?? 'Check your connection and try again. Your captured photos do not need to be taken again.'
  return <section className={styles.state} aria-labelledby="gallery-state-title" aria-busy={busy}>
    <h1 id="gallery-state-title">{title}</h1>
    <p role={status === 'error' || unavailable ? 'status' : undefined}>{description}</p>
    <div className={styles.stateActions}>
      {(status === 'empty' || status === 'not_ready') && <Link href={`/room/${encodeURIComponent(code)}`} prefetch={false} className={styles.button}>Return to capture</Link>}
      {!denied && onRetry && <button type="button" onClick={onRetry} disabled={busy} className={`${styles.button} ${styles.secondaryButton}`}>{busy ? 'Checking…' : failure?.code === 'session_changed' ? 'Reopen gallery' : 'Retry gallery'}</button>}
      {unavailable && <Link href="/" className={styles.button}>Create a new room</Link>}
    </div>
  </section>
}

function GalleryImage({ photo, entry, onImageFailed, fullSize = false, actualSize = false }: {
  photo: CaptureGalleryPhoto
  entry?: GalleryPreviewEntry
  onImageFailed: (ref: GalleryPhotoRef, url: string) => void
  fullSize?: boolean
  actualSize?: boolean
}) {
  const [loadedSource, setLoadedSource] = useState<string | null>(null)
  const source = entry?.url ? `${entry.url}:${entry.generation}` : null
  const loaded = source !== null && loadedSource === source
  const imageStyle: CSSProperties | undefined = actualSize ? { width: photo.widthPx, height: photo.heightPx } : undefined
  return <>
    {!loaded && <span className={styles.placeholder} aria-hidden="true"><PhotoIcon /><span>{entry?.status === 'unavailable' ? 'This photo couldn’t load' : 'Loading photo…'}</span></span>}
    {/* Private expiring originals bypass Next's persistent image optimizer. */}
    {entry?.url && <img // eslint-disable-line @next/next/no-img-element
      key={source}
      src={entry.url}
      alt={`Moment ${photo.captureIndex}, participant ${photo.ref.position}`}
      width={photo.widthPx} height={photo.heightPx}
      loading={fullSize ? 'eager' : 'lazy'} decoding="async" referrerPolicy="no-referrer"
      className={`${styles.image} ${loaded ? styles.imageLoaded : ''}`}
      style={imageStyle}
      onLoad={() => setLoadedSource(source)}
      onError={() => onImageFailed(photo.ref, entry.url!)}
    />}
  </>
}

function MomentPair({ photos, gallery, entries, onVisible, onOpen, onRetryPhoto, onImageFailed }: {
  photos: CaptureGalleryPhoto[]
  gallery: CaptureGallerySnapshot
  entries: GalleryPreviewEntries
  onVisible: (refs: GalleryPhotoRef[], visible: boolean) => void
  onOpen: (photo: CaptureGalleryPhoto, opener: HTMLButtonElement) => void
  onRetryPhoto: (ref: GalleryPhotoRef) => void
  onImageFailed: (ref: GalleryPhotoRef, url: string) => void
}) {
  const groupRef = useRef<HTMLElement>(null)
  useEffect(() => {
    const element = groupRef.current
    if (!element) return
    const refs = photos.map((photo) => photo.ref)
    if (typeof IntersectionObserver !== 'undefined') {
      const observer = new IntersectionObserver(([entry]) => onVisible(refs, entry.isIntersecting), { rootMargin: '120px 0px' })
      observer.observe(element)
      return () => { observer.disconnect(); onVisible(refs, false) }
    }
    const check = () => {
      const bounds = element.getBoundingClientRect()
      onVisible(refs, bounds.bottom > -120 && bounds.top < window.innerHeight + 120)
    }
    check()
    window.addEventListener('scroll', check, { passive: true })
    window.addEventListener('resize', check)
    return () => {
      window.removeEventListener('scroll', check)
      window.removeEventListener('resize', check)
      onVisible(refs, false)
    }
  }, [onVisible, photos])
  const index = photos[0].captureIndex
  return <section ref={groupRef} className={styles.moment} aria-labelledby={`gallery-moment-${index}`}>
    <div className={styles.momentHeading}><h2 id={`gallery-moment-${index}`}>Moment {index}</h2><time dateTime={photos[0].capturedAt}>{timeUtc(photos[0].capturedAt)}</time></div>
    <div className={styles.pair}>
      {photos.map((photo) => {
        const entry = entries[galleryPhotoKey(photo.ref)]
        const participant = gallery.participants.find((member) => member.position === photo.ref.position)!
        const relative = photo.ref.position === gallery.participantPosition ? 'You' : 'Partner'
        return <figure key={galleryPhotoKey(photo.ref)} className={styles.photo}>
          <button type="button" className={styles.photoButton} onClick={(event) => onOpen(photo, event.currentTarget)} aria-label={`Open moment ${index}, ${participant.label}, ${relative.toLowerCase()}`} aria-haspopup="dialog">
            <span className={styles.photoFrame}><GalleryImage photo={photo} entry={entry} onImageFailed={onImageFailed} /></span>
          </button>
          <figcaption className={styles.caption}><strong>{participant.label}</strong><span>{relative}</span></figcaption>
          {entry?.status === 'unavailable' && <button type="button" className={styles.photoRetry} onClick={() => onRetryPhoto(photo.ref)} aria-label={`Retry moment ${index}, ${participant.label}`}>Retry photo</button>}
        </figure>
      })}
    </div>
  </section>
}

export function CaptureGallery({
  gallery, nowMs, entries, error, isRefreshing, onRetry, onVisible, onSelectPhoto, onRetryPhoto, onImageFailed,
}: {
  gallery: CaptureGallerySnapshot
  nowMs: number
  entries: GalleryPreviewEntries
  error: CaptureGalleryFailure | null
  isRefreshing: boolean
  onRetry: () => void
  onVisible: (refs: GalleryPhotoRef[], visible: boolean) => void
  onSelectPhoto: (ref: GalleryPhotoRef | null) => void
  onRetryPhoto: (ref: GalleryPhotoRef) => void
  onImageFailed: (ref: GalleryPhotoRef, url: string) => void
}) {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null)
  const [actualSize, setActualSize] = useState(false)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const openerRef = useRef<HTMLButtonElement | null>(null)
  const groups = useMemo(() => Array.from({ length: 6 }, (_, index) => gallery.photos.slice(index * 2, index * 2 + 2)), [gallery.photos])
  const selected = selectedIndex === null ? null : gallery.photos[selectedIndex]
  const detailOpen = selected !== null
  const selectedEntry = selected ? entries[galleryPhotoKey(selected.ref)] : undefined

  useEffect(() => {
    onSelectPhoto(selected?.ref ?? null)
    return () => onSelectPhoto(null)
  }, [onSelectPhoto, selected?.ref])
  useEffect(() => {
    const dialog = dialogRef.current
    if (!detailOpen || !dialog) return
    if (!dialog.open) dialog.showModal()
    return () => {
      if (dialog.open) dialog.close()
      openerRef.current?.focus({ preventScroll: true })
    }
  }, [detailOpen])
  const movePhoto = (direction: number) => {
    setSelectedIndex((current) => current === null ? null : Math.max(0, Math.min(11, current + direction)))
    setActualSize(false)
  }

  return <>
    <header className={styles.header}>
      <div><h1 className={styles.title}>Our six moments</h1><p className={styles.subtitle}>Twelve photos, side by side. Just as you captured them.</p></div>
      <Deadline expiresAt={gallery.expiresAt} nowMs={nowMs} />
    </header>
    <ExpiryNotice expiresAt={gallery.expiresAt} nowMs={nowMs} />
    {gallery.roomState === 'ended' && <p className={styles.notice} role="status">The room has ended. Your completed moments are still view-only until the original deadline.</p>}
    {error && <div className={`${styles.notice} ${styles.noticeRow}`} role="status">
      <p>Your connection paused. You can keep browsing loaded photos while we reconnect.</p>
      <button type="button" onClick={onRetry} disabled={isRefreshing} className={`${styles.button} ${styles.secondaryButton}`}>{isRefreshing ? 'Reconnecting…' : 'Retry connection'}</button>
    </div>}
    <div className={styles.moments}>
      {groups.map((photos) => <MomentPair key={photos[0].captureIndex} photos={photos} gallery={gallery} entries={entries} onVisible={onVisible} onRetryPhoto={onRetryPhoto} onImageFailed={onImageFailed} onOpen={(photo, opener) => {
        openerRef.current = opener
        setActualSize(false)
        setSelectedIndex(gallery.photos.findIndex((candidate) => galleryPhotoKey(candidate.ref) === galleryPhotoKey(photo.ref)))
      }} />)}
    </div>
    <footer className={styles.footer}>Private to the two of you. Revisit this gallery in the same browser while your room remains valid—no camera or live partner connection needed.</footer>
    <dialog ref={dialogRef} className={styles.dialog} aria-labelledby="gallery-detail-title" aria-describedby="gallery-detail-info" onCancel={() => setSelectedIndex(null)} onClose={() => setSelectedIndex(null)} onClick={(event) => {
      if (event.target === event.currentTarget) setSelectedIndex(null)
    }} onKeyDown={(event) => {
      if (event.key === 'Tab') {
        // Native modality makes the background inert, but Chromium can still
        // move boundary-tab focus to browser chrome. Keep both directions here.
        const controls = event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')
        const first = controls[0]
        const last = controls[controls.length - 1]
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault()
          last?.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault()
          first?.focus()
        }
        return
      }
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault()
        movePhoto(event.key === 'ArrowLeft' ? -1 : 1)
      }
    }}>
      {selected && <>
        <div className={styles.detailHeader}>
          <div><h2 id="gallery-detail-title">Moment {selected.captureIndex} · Participant {selected.ref.position}</h2><p id="gallery-detail-info">{selected.ref.position === gallery.participantPosition ? 'Your photo' : 'Your partner’s photo'} · {selected.widthPx} × {selected.heightPx} px</p></div>
          <button type="button" className={styles.iconButton} onClick={() => setSelectedIndex(null)} aria-label="Close photo" autoFocus><svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" /></svg></button>
        </div>
        <div className={`${styles.detailViewport} ${actualSize ? styles.actualSize : ''}`}>
          <GalleryImage photo={selected} entry={selectedEntry} onImageFailed={onImageFailed} fullSize actualSize={actualSize} />
        </div>
        {selectedEntry?.status === 'unavailable' && <div className={styles.detailRetry}><button type="button" className={`${styles.button} ${styles.secondaryButton}`} onClick={() => onRetryPhoto(selected.ref)}>Retry photo</button></div>}
        <div className={styles.detailControls}>
          <div className={styles.detailNavigation}>
            <button type="button" disabled={selectedIndex === 0} onClick={() => movePhoto(-1)} aria-keyshortcuts="ArrowLeft"><Arrow />Previous</button>
            <button type="button" disabled={selectedIndex === 11} onClick={() => movePhoto(1)} aria-keyshortcuts="ArrowRight">Next<Arrow direction="right" /></button>
          </div>
          <span className={styles.detailCount} aria-live="polite">Photo {selectedIndex! + 1} of 12</span>
          <button type="button" className={styles.zoomButton} aria-pressed={actualSize} disabled={!selectedEntry?.url} onClick={() => setActualSize((current) => !current)}>{actualSize ? 'Fit to screen' : 'View actual size'}</button>
        </div>
      </>}
    </dialog>
  </>
}
