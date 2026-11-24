import 'server-only'
import { generateCapability, hashCapability, isValidCapabilityFormat } from '@/lib/capability'
import { generateRoomCode } from '@/lib/room-code'
import type { createAdminClient } from '@/lib/supabase/admin'
import { isUuid } from '@/lib/webrtc-signaling'

type AdmissionDatabase = Pick<ReturnType<typeof createAdminClient>, 'rpc'>
export const MAX_ROOM_CREATION_ATTEMPTS = 3

export class RoomAdmissionError extends Error {
  constructor(readonly category: 'creation_failed' | 'creation_uncertain' | 'collision_exhausted' | 'resume_unavailable') {
    super('Room admission could not be completed')
  }
}

/** 001's rooms.code UNIQUE is named rooms_code_key; 003 retains it. */
export function isConfirmedRoomCodeCollision(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const failure = error as { code?: unknown; message?: unknown }
  return failure.code === '23505' &&
    failure.message === 'duplicate key value violates unique constraint "rooms_code_key"'
}

function hasCreatedRoomResult(data: unknown): boolean {
  if (!Array.isArray(data) || data.length !== 1) return false
  const row = data[0] as { room_id?: unknown; participant_id?: unknown } | null
  return Boolean(row && isUuid(row.room_id) && isUuid(row.participant_id))
}

export function hasJoinedRoomResult(data: unknown, roomCode: string): boolean {
  if (!hasCreatedRoomResult(data)) return false
  const row = (data as Array<{ room_code?: unknown; room_state?: unknown }>)[0]
  return row.room_code === roomCode && (row.room_state === 'waiting' || row.room_state === 'active')
}

/** Only a confirmed rolled-back code collision is safe to repeat. */
export async function createRoomWithCodeRetries(supabase: AdmissionDatabase) {
  for (let attempt = 0; attempt < MAX_ROOM_CREATION_ATTEMPTS; attempt++) {
    const roomCode = generateRoomCode()
    const capability = generateCapability()
    const { data, error } = await supabase.rpc('create_room', {
      p_room_code: roomCode,
      p_capability_hash: hashCapability(capability),
    })
    if (error) {
      // Contradictory success/error data is uncertain, not a confirmed failure.
      if (data !== null && data !== undefined) throw new RoomAdmissionError('creation_uncertain')
      if (!isConfirmedRoomCodeCollision(error)) throw new RoomAdmissionError('creation_failed')
      if (attempt + 1 === MAX_ROOM_CREATION_ATTEMPTS) throw new RoomAdmissionError('collision_exhausted')
      continue
    }
    if (!hasCreatedRoomResult(data)) throw new RoomAdmissionError('creation_uncertain')
    return { roomCode, capability }
  }
  throw new RoomAdmissionError('collision_exhausted')
}

/**
 * Read-only resume via 007's existing service-only membership/DB-clock RPC.
 * It does not require or create a capture session. No insertion, cookie write,
 * identity/host change, activity update, or expiry renewal is performed here.
 * Fresh post-lock time for NEW admission remains a separate migration gate.
 */
export async function canResumeRoomMembership(
  supabase: AdmissionDatabase,
  roomCode: string,
  capability: string | undefined
): Promise<boolean> {
  if (!capability || !isValidCapabilityFormat(capability)) return false
  try {
    const { data, error } = await supabase.rpc('get_synchronized_capture_server_time', {
      p_room_code: roomCode,
      p_capability_hash: hashCapability(capability),
    })
    if (error) {
      if (error.code === 'P0001' && error.message === 'room_access_denied' && data === null) return false
      throw new RoomAdmissionError('resume_unavailable')
    }
    if (typeof data !== 'string' || !Number.isFinite(Date.parse(data))) {
      throw new RoomAdmissionError('resume_unavailable')
    }
    return true
  } catch {
    // A lost lookup response is not proof of nonmembership. Fail closed just
    // like a returned lookup failure; never proceed to credential generation.
    throw new RoomAdmissionError('resume_unavailable')
  }
}
