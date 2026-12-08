import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react'
import { galleryPhotoKey, type CaptureGallerySnapshot, type GalleryPhotoRef } from '@/lib/capture-gallery'
import type { GalleryPreviewEntries } from '@/lib/capture-gallery-preview-cache'
import type { EditableCompositionConfig } from '@/lib/capture-composition-client'
import type { SelectedPhoto } from '@/lib/capture-composition'
import {
  getStripPreviewCaptionColor,
  getStripPreviewSlots,
  normalizeStripPreviewCaption,
  STRIP_PREVIEW_FILTERS,
  STRIP_PREVIEW_STYLES,
} from '@/lib/capture-strip-preview'
import styles from './composition-strip-preview.module.css'

export interface CompositionStripPreviewProps extends Pick<CaptureGallerySnapshot, 'photos' | 'participants'> {
  config: EditableCompositionConfig | null
  participantPosition?: CaptureGallerySnapshot['participantPosition']
  picker?: boolean
  entries: GalleryPreviewEntries
  nowMs: number
  onVisible: (refs: GalleryPhotoRef[], visible: boolean) => void
  onRetryPhoto: (ref: GalleryPhotoRef) => void
  onImageFailed: (ref: GalleryPhotoRef, url: string) => void
}

const EMPTY_SELECTION: readonly SelectedPhoto[] = []

export function CompositionStripPreview({
  config, photos, participants, participantPosition, picker = false, entries, nowMs, onVisible, onRetryPhoto, onImageFailed,
}: CompositionStripPreviewProps) {
  const titleId = useId()
  const stripRef = useRef<HTMLElement>(null)
  const [visiblePhotos, setVisiblePhotos] = useState<CaptureGallerySnapshot['photos'] | null>(null)
  const selection = config?.selectedPhotos ?? EMPTY_SELECTION
  const slots = useMemo(() => getStripPreviewSlots({ photos, participants }, selection, participantPosition),
    [photos, participants, selection, participantPosition])

  useEffect(() => {
    const element = stripRef.current
    const refs = slots.flatMap((slot) => slot ? [slot.photo.ref] : [])
    if (!element || !refs.length) return
    let active = true
    const reportVisibility = (visible: boolean) => {
      if (!active) return
      setVisiblePhotos(visible ? photos : null)
      onVisible(refs, visible)
    }

    if (typeof IntersectionObserver !== 'undefined') {
      const observer = new IntersectionObserver((entries) => {
        const lastEntry = entries.at(-1)
        if (lastEntry) reportVisibility(lastEntry.isIntersecting)
      }, { rootMargin: '120px 0px' })
      observer.observe(element)
      return () => {
        active = false
        observer.disconnect()
        onVisible(refs, false)
      }
    }

    const check = () => {
      const bounds = element.getBoundingClientRect()
      reportVisibility(bounds.bottom > -120 && bounds.top < window.innerHeight + 120)
    }
    window.addEventListener('scroll', check, { passive: true })
    window.addEventListener('resize', check)
    check()
    return () => {
      active = false
      window.removeEventListener('scroll', check)
      window.removeEventListener('resize', check)
      onVisible(refs, false)
    }
  }, [onVisible, photos, slots])

  const caption = picker || !config ? '' : normalizeStripPreviewCaption(config.caption)
  const tokens = STRIP_PREVIEW_STYLES[config?.stripStyle ?? 'plain']
  const stripStyle = !picker && config ? {
    backgroundColor: config.backgroundColor,
    color: getStripPreviewCaptionColor(config.backgroundColor),
    '--strip-filter': STRIP_PREVIEW_FILTERS[config.photoFilter],
    '--strip-gap': `${tokens.gap}px`,
    '--strip-inset': `${tokens.inset}px`,
    '--strip-footer': `${tokens.footer}px`,
    '--strip-border': `${tokens.border}px`,
    '--photo-border': `${tokens.photoBorder}px`,
  } as CSSProperties : undefined

  return <div className={styles.preview} data-picker={picker ? '' : undefined}>
    {!picker && <h3 className={styles.title} id={titleId}>Strip preview</h3>}
    <figure ref={stripRef} className={styles.strip} aria-label={picker ? 'Photos in strip order' : undefined} aria-labelledby={picker ? undefined : titleId} style={stripStyle}>
      <ol className={styles.photos} role="list">
        {slots.map((selection, slot) => {
          if (!selection) return <li key={slot} className={`${styles.frame} ${styles.empty}`}>
            <span className="sr-only">Slot {slot + 1}: empty</span>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </li>

          const { photo, label } = selection
          const key = galleryPhotoKey(photo.ref)
          const entry = entries[key]
          const url = visiblePhotos === photos && (entry?.expiresAtMs ?? 0) > nowMs ? entry.url : undefined
          const unavailable = entry?.status === 'unavailable'
          return <li key={slot} className={styles.frame}>
            {url ? (
              // Private expiring originals bypass Next's persistent image optimizer.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={key} src={url} alt={label}
                width={photo.widthPx} height={photo.heightPx}
                loading="lazy" decoding="async" referrerPolicy="no-referrer" draggable={false}
                className={styles.image} onError={() => onImageFailed(photo.ref, url)}
              />
            ) : picker ? <div className={styles.pickerPlaceholder}>
              <span className="sr-only">{label}. {unavailable ? 'Photo unavailable' : 'Loading photo…'}</span>
              {unavailable ? <button type="button" className={styles.retry} aria-label={`Retry preview: ${label}`} onClick={() => onRetryPhoto(photo.ref)}>Retry</button>
                : <span className={styles.spinner} aria-hidden="true" />}
            </div> : <div className={styles.placeholder}>
              <strong>{label}</strong>
              <span>{unavailable ? 'Photo unavailable' : 'Loading photo…'}</span>
              {unavailable && <button type="button" className={styles.retry} aria-label={`Retry photo: ${label}`} onClick={() => onRetryPhoto(photo.ref)}>Retry photo</button>}
            </div>}
          </li>
        })}
      </ol>
      {caption && <figcaption className={styles.caption} dir="auto">{caption}</figcaption>}
    </figure>
  </div>
}
