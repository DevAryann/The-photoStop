import { CAPTURE_COMPOSITION_SLOT_COUNT, findCaptureCompositionPhoto, type CaptureCompositionSetup, type SelectedPhoto } from '@/lib/capture-composition'
import type { CaptureGallerySnapshot } from '@/lib/capture-gallery'
import { PHOTO_FILTER_CSS } from '@/lib/photo-filters'
import { FINALIZED_BACKGROUND_COLORS } from '@/lib/photo-strip-finalization'
import { ROOM_FRAME_COLORS } from '@/lib/room-setup'

export {
  getStripDate,
  getStripLayout,
  getStripCaptionColor as getStripPreviewCaptionColor,
  normalizeStripCaption as normalizeStripPreviewCaption,
  STRIP_PREVIEW_ANCHORS,
  STRIP_SIZE_METRICS as STRIP_PREVIEW_SIZES,
  STRIP_STYLE_METRICS as STRIP_PREVIEW_STYLES,
} from '@/lib/strip-renderer'

export const STRIP_PREVIEW_FILTERS = PHOTO_FILTER_CSS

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
