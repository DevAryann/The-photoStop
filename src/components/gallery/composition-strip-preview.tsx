import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react'
import { galleryPhotoKey, type CaptureGallerySnapshot, type GalleryPhotoRef } from '@/lib/capture-gallery'
import type { GalleryPreviewEntries } from '@/lib/capture-gallery-preview-cache'
import type { EditableCompositionConfig } from '@/lib/capture-composition-client'
import type { SelectedPhoto } from '@/lib/capture-composition'
import {
  getStripDate,
  getStripLayout,
  getStripPreviewBackgroundColor,
  getStripPreviewCaptionColor,
  getStripPreviewSlots,
  normalizeStripPreviewCaption,
  STRIP_PREVIEW_ANCHORS,
  STRIP_PREVIEW_FILTERS,
} from '@/lib/capture-strip-preview'
import styles from './composition-strip-preview.module.css'

export interface CompositionStripPreviewProps extends Pick<CaptureGallerySnapshot, 'photos' | 'participants'> {
  config: EditableCompositionConfig | null
  participantPosition?: CaptureGallerySnapshot['participantPosition']
  picker?: boolean
  decorating?: boolean
  /** Pass null on Done while waiting for the lock. */
  lockedAt?: string | null
  entries: GalleryPreviewEntries
  nowMs: number
  onVisible: (refs: GalleryPhotoRef[], visible: boolean) => void
  onRetryPhoto: (ref: GalleryPhotoRef) => void
  onImageFailed: (ref: GalleryPhotoRef, url: string) => void
}

const EMPTY_SELECTION: readonly SelectedPhoto[] = []

export const STRIP_STICKER_ANCHORS = STRIP_PREVIEW_ANCHORS

export function CompositionStripPreview({
  config, photos, participants, participantPosition, picker = false, decorating = false, lockedAt, entries, nowMs,
  onVisible, onRetryPhoto, onImageFailed,
}: CompositionStripPreviewProps) {
  const titleId = useId()
  const stripRef = useRef<HTMLElement>(null)
  const [visiblePhotos, setVisiblePhotos] = useState<CaptureGallerySnapshot['photos'] | null>(null)
  const onDoneStep = lockedAt !== undefined
  const selection = config?.selectedPhotos ?? EMPTY_SELECTION
  const slots = useMemo(() => getStripPreviewSlots({ photos, participants }, selection, participantPosition),
    [photos, participants, selection, participantPosition])

  useEffect(() => {
    const element = stripRef.current
    const refs = slots.flatMap((slot) => slot ? [slot.photo.ref] : [])
    if (!element || !refs.length) return
    let active = true
    // Done's export actions also need the four photos when the strip is offscreen.
    if (onDoneStep) onVisible(refs, true)
    const reportVisibility = (visible: boolean) => {
      if (!active) return
      setVisiblePhotos(visible ? photos : null)
      if (!onDoneStep) onVisible(refs, visible)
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
  }, [onDoneStep, onVisible, photos, slots])

  const caption = picker || !config ? '' : normalizeStripPreviewCaption(config.caption)
  const date = lockedAt ? getStripDate(new Date(lockedAt)) : null
  const inWizard = picker || decorating || onDoneStep
  const layout = getStripLayout(config?.sizeId ?? '4cut', config?.stripStyle ?? 'plain', { gallery: !inWizard, showDate: Boolean(date) })
  const { sticker, caption: captionMetrics } = layout
  const backgroundColor = onDoneStep && config ? config.backgroundColor
    : getStripPreviewBackgroundColor(config?.frameId, config?.backgroundColor, inWizard)
  const stripStyle = {
    backgroundColor,
    color: getStripPreviewCaptionColor(backgroundColor),
    '--strip-filter': STRIP_PREVIEW_FILTERS[config?.photoFilter ?? 'original'],
    '--strip-gap': `${layout.gap}px`,
    '--strip-inset': `${layout.inset}px`,
    '--strip-footer': `${layout.footer.height - layout.date.height}px`,
    '--strip-border': `${layout.border}px`,
    '--photo-border': `${layout.photoBorder}px`,
    ...((inWizard || config?.sizeId) && {
      '--strip-width': `${layout.width}px`, '--strip-mobile-width': `${onDoneStep ? layout.width : layout.mobileWidth}px`,
    }),
    '--strip-border-color': layout.borderColor,
    '--strip-radius': `${layout.radius}px`,
    '--photo-radius': `${layout.photoRadius}px`,
    '--photo-aspect-ratio': layout.photoAspectRatio,
    '--strip-caption-padding': `${captionMetrics.paddingInline}px`,
    '--strip-caption-top': `${captionMetrics.paddingTop}px`,
    '--strip-caption-font-size': `${captionMetrics.fontSize / 16}rem`,
    '--strip-caption-line-height': captionMetrics.lineHeight,
    '--strip-caption-weight': captionMetrics.fontWeight,
    '--strip-sticker-font': sticker.fontFamily,
    '--strip-sticker-size': `clamp(${sticker.minFontSize / 16}rem, ${sticker.fontSizePercent}cqi, ${sticker.maxFontSize / 16}rem)`,
    '--strip-sticker-shadow': `0 ${sticker.shadowOffsetY}px ${sticker.shadowBlur}px ${sticker.shadowColor}`,
    ...(date && {
      '--strip-date-top': `${layout.date.paddingTop}px`,
      '--strip-date-size': `${layout.date.fontSize}px`,
      '--strip-date-height': layout.date.lineHeight,
      '--strip-date-weight': layout.date.fontWeight,
    }),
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
          const { left, top } = layout.stickerAnchors[slot]
          return <span className={styles.sticker} key={slot} data-sticker-slot={slot} style={{ left, top }} aria-hidden="true">{emoji}</span>
        })}
      </div>
      {date ? <figcaption>
        <span className={styles.caption} dir="auto">{caption}</span>
        <time className={styles.date} dateTime={date}>{date}</time>
      </figcaption> : (caption || decorating || onDoneStep) && <figcaption className={styles.caption} dir="auto">{caption}</figcaption>}
    </figure>
  </div>
}
