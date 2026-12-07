import type { RoomState } from './room-presence'

const SETUP_STEPS = ['booth', 'invite', 'size', 'frame', 'ready'] as const
export const BOOTH_IDS = ['classic', 'christmas', 'birthday', 'vintage', 'meme', 'namsan'] as const
export const SIZE_IDS = ['4cut', 'polaroid'] as const
export const FRAME_IDS = ['black', 'white', 'cream', 'pink', 'blue', 'mint', 'slate'] as const
export const BACKGROUND_IDS = ['none', 'blush', 'peach', 'lilac', 'mint', 'sky', 'honey'] as const
export const FILTER_IDS = ['none', 'soft', 'warm', 'mono', 'vivid'] as const

export type RoomSetupStep = (typeof SETUP_STEPS)[number]
export type BoothId = (typeof BOOTH_IDS)[number]
export type SizeId = (typeof SIZE_IDS)[number]
export type FrameId = (typeof FRAME_IDS)[number]
export type BackgroundId = (typeof BACKGROUND_IDS)[number]
export type FilterId = (typeof FILTER_IDS)[number]

// A return to the invite stays open for sharing even if the partner has joined.
export type RoomSetupStage = RoomSetupStep | 'invite-review' | 'camera'

export interface RoomSetup {
  boothId: BoothId
  sizeId: SizeId
  frameId: FrameId
  backgroundId: BackgroundId
  filterId: FilterId
  stage: RoomSetupStage
}

function isAllowed<T extends string>(ids: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && ids.some((id) => id === value)
}

function normalizeSetupStep(value: unknown): RoomSetupStep | null {
  return isAllowed(SETUP_STEPS, value) ? value : null
}

export function getSetupStep(stage: RoomSetupStage): RoomSetupStep | null {
  if (stage === 'invite-review') return 'invite'
  return normalizeSetupStep(stage)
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
  requestedStep: RoomSetupStep | null,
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

  let stage: RoomSetupStage = requestedStep ?? normalizeSetupStep(stored.stage) ?? 'booth'
  if ((!requestedStep || requestedStep === 'invite') && stored.stage === 'invite-review') {
    stage = roomState === 'active' ? 'invite-review' : 'invite'
  } else if (!requestedStep && stored.stage === 'camera') {
    stage = roomState === 'active' ? 'camera' : 'invite'
  }

  return {
    boothId: isAllowed(BOOTH_IDS, stored.boothId) ? stored.boothId : 'classic',
    sizeId: isAllowed(SIZE_IDS, stored.sizeId) ? stored.sizeId : '4cut',
    frameId: isAllowed(FRAME_IDS, stored.frameId) ? stored.frameId : 'white',
    backgroundId: isAllowed(BACKGROUND_IDS, stored.backgroundId) ? stored.backgroundId : 'none',
    filterId: isAllowed(FILTER_IDS, stored.filterId) ? stored.filterId : 'none',
    stage,
  }
}
