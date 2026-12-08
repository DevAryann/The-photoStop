import { CAPTURE_COMPOSITION_SLOT_COUNT, findCaptureCompositionPhoto, type CaptureCompositionSetup, type SelectedPhoto } from '@/lib/capture-composition'
import type { CaptureGallerySnapshot } from '@/lib/capture-gallery'
import { FINALIZED_BACKGROUND_COLORS, type PhotoFilter, type PhotoStripStyle } from '@/lib/photo-strip-finalization'
import { ROOM_FRAME_COLORS } from '@/lib/room-setup'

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

const FOUR_CUT_PREVIEW = { width: 220, mobileWidth: 208, footer: 28 }
export const STRIP_PREVIEW_SIZES = {
  '4cut': FOUR_CUT_PREVIEW,
  // Reserved sizes use the four-slot strip until their layouts are available.
  '2x2': FOUR_CUT_PREVIEW,
  '2cut': FOUR_CUT_PREVIEW,
  polaroid: { width: 260, mobileWidth: 220, footer: 32 },
} satisfies Record<CaptureCompositionSetup['sizeId'], typeof FOUR_CUT_PREVIEW>

export function getStripPreviewBackgroundColor(frameId: CaptureCompositionSetup['frameId'] | undefined, backgroundColor: string | undefined, picker: boolean) {
  const frameColor = frameId && Object.hasOwn(ROOM_FRAME_COLORS, frameId) ? ROOM_FRAME_COLORS[frameId] : undefined
  const classicColor = FINALIZED_BACKGROUND_COLORS.find((color) => color === backgroundColor)
  return (picker ? frameColor ?? classicColor : classicColor ?? frameColor) ?? ROOM_FRAME_COLORS.white
}

export function getStripPreviewSlots(
  { photos, participants }: Pick<CaptureGallerySnapshot, 'photos' | 'participants'>,
  selectedPhotos: readonly SelectedPhoto[],
  participantPosition?: CaptureGallerySnapshot['participantPosition'],
) {
  return Array.from({ length: CAPTURE_COMPOSITION_SLOT_COUNT }, (_, slot) => {
    const selection = selectedPhotos.find((candidate) => candidate.slot === slot)
    const photo = selection && findCaptureCompositionPhoto(photos, selection)
    if (!photo) return null

    const author = participantPosition
      ? (photo.ref.position === participantPosition ? 'you' : 'partner')
      : participants.find((member) => member.position === photo.ref.position)?.label
    return { photo, label: `Moment ${photo.captureIndex}, ${author ?? `participant ${photo.ref.position}`}` }
  })
}

export function normalizeStripPreviewCaption(caption: string) {
  return caption.trim().replace(/\s+/g, ' ')
}

export function getStripPreviewCaptionColor(backgroundColor: string) {
  const color = backgroundColor.toLowerCase()
  return color === '#000000' || color === ROOM_FRAME_COLORS.black || color === ROOM_FRAME_COLORS.slate ? '#ffffff' : '#1a1a1a'
}
