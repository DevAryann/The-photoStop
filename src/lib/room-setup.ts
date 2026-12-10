import type { RoomState } from './room-presence'

const SETUP_STEPS = ['booth', 'invite', 'size', 'frame', 'ready'] as const
export const BOOTH_IDS = ['classic', 'christmas', 'birthday', 'vintage', 'meme', 'namsan'] as const
export const SIZE_IDS = ['4cut', 'polaroid'] as const
export const FRAME_IDS = ['black', 'white', 'cream', 'pink', 'blue', 'mint', 'slate'] as const
export const BACKGROUND_IDS = ['none', 'blush', 'peach', 'lilac', 'mint', 'sky', 'honey'] as const
export const FILTER_IDS = ['none', 'soft', 'warm', 'mono', 'vivid'] as const

export type RoomSetupStep = (typeof SETUP_STEPS)[number]
export type RoomSetupUrlStep = RoomSetupStep | 'shoot'
export type BoothId = (typeof BOOTH_IDS)[number]
export type SizeId = (typeof SIZE_IDS)[number]
export type FrameId = (typeof FRAME_IDS)[number]
export type BackgroundId = (typeof BACKGROUND_IDS)[number]
export type FilterId = (typeof FILTER_IDS)[number]

export const ROOM_FRAME_COLORS = {
  black: '#17171c',
  white: '#ffffff',
  cream: '#f2e3c6',
  pink: '#f7a8c4',
  blue: '#9cc4f5',
  mint: '#a9e2c8',
  slate: '#6b7280',
} as const satisfies Record<FrameId, string>

// A return to the invite stays open for sharing even if the partner has joined.
export type RoomSetupStage = RoomSetupStep | 'invite-review' | 'camera'

export interface SharedRoomSetup {
  boothId: BoothId
  sizeId: SizeId
  frameId: FrameId
}

export interface RoomSetup extends SharedRoomSetup {
  backgroundId: BackgroundId
  filterId: FilterId
  stage: RoomSetupStage
}

export type RoomSetupRecord = { setup: SharedRoomSetup; updatedAt: string } | { setup: null; updatedAt: null }

export const DEFAULT_SHARED_ROOM_SETUP = { boothId: 'classic', sizeId: '4cut', frameId: 'white' } as const satisfies SharedRoomSetup

function isAllowed<T extends string>(ids: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && ids.some((id) => id === value)
}

export function isSharedRoomSetup(value: unknown): value is SharedRoomSetup {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 3 &&
    'boothId' in value && isAllowed(BOOTH_IDS, value.boothId) &&
    'sizeId' in value && isAllowed(SIZE_IDS, value.sizeId) &&
    'frameId' in value && isAllowed(FRAME_IDS, value.frameId)
}

export function isRoomSetupRecord(value: unknown): value is RoomSetupRecord {
  if (!value || typeof value !== 'object' || !('setup' in value) || !('updatedAt' in value)) return false
  if (value.setup === null) return value.updatedAt === null
  return isSharedRoomSetup(value.setup) && typeof value.updatedAt === 'string' && Number.isFinite(Date.parse(value.updatedAt))
}

function normalizeSetupStep(value: unknown): RoomSetupStep | null {
  return isAllowed(SETUP_STEPS, value) ? value : null
}

export function getSetupUrlStep(stage: RoomSetupStage): RoomSetupUrlStep {
  if (stage === 'invite-review') return 'invite'
  if (stage === 'camera') return 'shoot'
  return stage
}

function setupKey(code: string) {
  return `photobooth:setup:${code}`
}

export function readRoomSetup(code: string): string | null {
  try {
    return window.sessionStorage.getItem(setupKey(code))
  } catch {
    return null
  }
}

export function saveRoomSetup(code: string, setup: RoomSetup) {
  try {
    window.sessionStorage.setItem(setupKey(code), JSON.stringify(setup))
  } catch {
    // Storage may be blocked; the current tab can still finish setup.
  }
}

export function restoreRoomSetup(
  snapshot: string | null | undefined,
  requestedStep: RoomSetupUrlStep | null,
  roomState: RoomState,
): RoomSetup {
  let stored: Partial<Record<keyof RoomSetup, unknown>> = {}
  if (snapshot) {
    try {
      const parsed: unknown = JSON.parse(snapshot)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) stored = parsed
    } catch {
      // Ignore invalid or obsolete values and fall back to defaults.
    }
  }

  const requestedStage = requestedStep === 'shoot' ? 'camera' : requestedStep
  let stage: RoomSetupStage = requestedStage ?? normalizeSetupStep(stored.stage) ?? 'booth'
  if (requestedStage === 'camera' || (!requestedStage && stored.stage === 'camera')) {
    stage = roomState === 'active' ? 'camera' : 'invite'
  } else if ((!requestedStage || requestedStage === 'invite') && stored.stage === 'invite-review') {
    stage = roomState === 'active' ? 'invite-review' : 'invite'
  }

  return {
    boothId: isAllowed(BOOTH_IDS, stored.boothId) ? stored.boothId : DEFAULT_SHARED_ROOM_SETUP.boothId,
    sizeId: isAllowed(SIZE_IDS, stored.sizeId) ? stored.sizeId : DEFAULT_SHARED_ROOM_SETUP.sizeId,
    frameId: isAllowed(FRAME_IDS, stored.frameId) ? stored.frameId : DEFAULT_SHARED_ROOM_SETUP.frameId,
    backgroundId: isAllowed(BACKGROUND_IDS, stored.backgroundId) ? stored.backgroundId : 'none',
    filterId: isAllowed(FILTER_IDS, stored.filterId) ? stored.filterId : 'none',
    stage,
  }
}
