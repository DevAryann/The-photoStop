import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react'
import { galleryPhotoKey, type CaptureGallerySnapshot, type GalleryPhotoRef } from '@/lib/capture-gallery'
import type { GalleryPreviewEntries } from '@/lib/capture-gallery-preview-cache'
import type { EditableCompositionConfig } from '@/lib/capture-composition-client'
import type { SelectedPhoto } from '@/lib/capture-composition'
import {
  getStripPreviewBackgroundColor,
  getStripPreviewCaptionColor,
  getStripPreviewSlots,
  normalizeStripPreviewCaption,
  STRIP_PREVIEW_FILTERS,
  STRIP_PREVIEW_SIZES,
  STRIP_PREVIEW_STYLES,
} from '@/lib/capture-strip-preview'
import styles from './composition-strip-preview.module.css'

export interface CompositionStripPreviewProps extends Pick<CaptureGallerySnapshot, 'photos' | 'participants'> {
  config: EditableCompositionConfig | null
  participantPosition?: CaptureGallerySnapshot['participantPosition']
  picker?: boolean
  decorating?: boolean
  entries: GalleryPreviewEntries
  nowMs: number
  onVisible: (refs: GalleryPhotoRef[], visible: boolean) => void
  onRetryPhoto: (ref: GalleryPhotoRef) => void
  onImageFailed: (ref: GalleryPhotoRef, url: string) => void
}

const EMPTY_SELECTION: readonly SelectedPhoto[] = []

// Slot order: four corners, then the four mid-edges. Insets keep the emoji on the print.
export const STRIP_STICKER_ANCHORS = [
  { label: 'top left', left: '11%', top: '5%' },
  { label: 'top right', left: '89%', top: '5%' },
  { label: 'bottom left', left: '11%', top: '95%' },
  { label: 'bottom right', left: '89%', top: '95%' },
  { label: 'top center', left: '50%', top: '5%' },
  { label: 'right center', left: '89%', top: '50%' },
  { label: 'bottom center', left: '50%', top: '95%' },
  { label: 'left center', left: '11%', top: '50%' },
] as const

export function CompositionStripPreview({
  config, photos, participants, participantPosition, picker = false, decorating = false, entries, nowMs,
  onVisible, onRetryPhoto, onImageFailed,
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
  const inWizard = picker || decorating
  const style = config?.stripStyle ?? 'plain'
  const tokens = STRIP_PREVIEW_STYLES[style]
  const sizeId = config?.sizeId ?? (inWizard ? '4cut' : undefined)
  const size = sizeId && STRIP_PREVIEW_SIZES[sizeId]
  const backgroundColor = getStripPreviewBackgroundColor(config?.frameId, config?.backgroundColor, inWizard)
  const stripStyle = {
    backgroundColor,
    color: getStripPreviewCaptionColor(backgroundColor),
    '--strip-filter': STRIP_PREVIEW_FILTERS[config?.photoFilter ?? 'original'],
    '--strip-gap': `${inWizard ? 2 : tokens.gap}px`,
    '--strip-inset': `${tokens.inset + (inWizard ? 2 : 0)}px`,
    '--strip-footer': `${inWizard && size ? size.footer + (style === 'polaroid' ? 4 : 0) : tokens.footer}px`,
    '--strip-border': `${tokens.border}px`,
    '--photo-border': `${tokens.photoBorder}px`,
    ...(size && { '--strip-width': `${size.width}px`, '--strip-mobile-width': `${size.mobileWidth}px` }),
  } as CSSProperties

  return <div className={styles.preview} data-picker={picker ? '' : undefined} data-wizard={inWizard ? '' : undefined}>
    {!inWizard && <h3 className={styles.title} id={titleId}>Strip preview</h3>}
    <figure ref={stripRef} className={styles.strip} aria-label={inWizard ? 'Photos in strip order' : undefined}
      aria-labelledby={inWizard ? undefined : titleId} style={stripStyle}>
      <div className={styles.photoStack}>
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
              ) : inWizard ? <div className={styles.wizardPlaceholder}>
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
        {!picker && config?.stickers.map(({ emoji, slot }) => {
          const { left, top } = STRIP_STICKER_ANCHORS[slot]
          return <span className={styles.sticker} key={slot} data-sticker-slot={slot} style={{ left, top }} aria-hidden="true">{emoji}</span>
        })}
      </div>
      {(caption || decorating) && <figcaption className={styles.caption} dir="auto">{caption}</figcaption>}
    </figure>
  </div>
}
