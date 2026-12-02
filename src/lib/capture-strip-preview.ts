import type { CaptureGallerySnapshot } from '@/lib/capture-gallery'
import type { PhotoFilter, PhotoStripStyle } from '@/lib/photo-strip-finalization'

export const STRIP_PREVIEW_FILTERS: Record<PhotoFilter, string> = {
  original: 'none',
  vintage: 'sepia(35%) saturate(85%) contrast(92%) brightness(106%)',
  grayscale: 'grayscale(100%)',
  warm: 'sepia(18%) saturate(118%) hue-rotate(-8deg) brightness(103%)',
}

export const STRIP_PREVIEW_STYLES = {
  plain: { gap: 6, inset: 8, footer: 0, border: 0, photoBorder: 0 },
  polaroid: { gap: 8, inset: 8, footer: 24, border: 0, photoBorder: 0 },
  retro: { gap: 6, inset: 12, footer: 0, border: 3, photoBorder: 2 },
} satisfies Record<PhotoStripStyle, { gap: number; inset: number; footer: number; border: number; photoBorder: number }>

export function getStripPreviewSlots({ photos, participants }: Pick<CaptureGallerySnapshot, 'photos' | 'participants'>) {
  // A ready gallery already guarantees moments 1–6, A then B within each pair.
  return photos.map((photo) => {
    const participant = participants.find((member) => member.position === photo.ref.position)!
    return { photo, label: `Moment ${photo.captureIndex}, ${participant.label}` }
  })
}

export function normalizeStripPreviewCaption(caption: string) {
  return caption.trim().replace(/\s+/g, ' ')
}

export function getStripPreviewCaptionColor(backgroundColor: string) {
  return backgroundColor.toLowerCase() === '#000000' ? '#ffffff' : '#1a1a1a'
}
