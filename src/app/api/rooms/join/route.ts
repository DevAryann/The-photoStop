import { cookies } from 'next/headers'
import { createAdminClient } from '@/lib/supabase/admin'
import { generateCapability, hashCapability } from '@/lib/capability'
import { normalizeRoomCodeInput } from '@/lib/room-code'
import { canResumeRoomMembership, hasJoinedRoomResult, RoomAdmissionError } from '@/lib/room-admission'
import {
  logRoomDiagnostic,
  readRoomMutationJson,
  ROOM_REQUEST_BYTE_LIMITS,
  RoomRequestError,
  roomJsonNoStore,
  roomRequestErrorResponse,
} from '@/lib/room-request-security'

/**
 * POST /api/rooms/join - Join an existing room
 *
 * Allows a second participant to join a room using the room code.
 *
 * Flow:
 * 1. Validate room code format (client provides discovery information only)
 * 2. Resume existing same-room membership, or generate a NEW capability (256-bit)
 * 3. Hash capability with SHA-256
 * 4. Call join_room() PostgreSQL function (atomic validation + insertion)
 * 5. ONLY after successful join, set NEW capability as HttpOnly cookie
 * 6. Return success (client navigates to room)
 *
 * Security:
 * - Room code is discovery information, NOT authorization
 * - Capability generation is server-side only (never client-provided)
 * - Server validates room availability (not full, not expired)
 * - Only capability hash stored in database (not plaintext)
 * - Raw capability sent only via HttpOnly, Secure, SameSite=Lax cookie
 * - Generic error messages (do not expose internal state)
 * - Replaces session_capability only after a successful NEW join, never resume
 *
 * @returns { success: true } on successful join
 * @returns { error: string } on failure (generic message)
 */
export async function POST(request: Request) {
  try {
    const body = await readRoomMutationJson(request, ROOM_REQUEST_BYTE_LIMITS.join, ['roomCode'])
    const { roomCode } = body

    // Validate room code presence
    if (!roomCode || typeof roomCode !== 'string') {
      return roomJsonNoStore(
        { error: 'Room code is required' },
        { status: 400 }
      )
    }

    // Validate room code format (WORD-## pattern, case-insensitive)
    // Expected format: word (variable length), hyphen, 2-digit number (10-99)
    const normalizedRoomCode = normalizeRoomCodeInput(roomCode)

    if (!normalizedRoomCode) {
      return roomJsonNoStore(
        { error: 'Invalid room code format' },
        { status: 400 }
      )
    }

    const cookieStore = await cookies()
    const supabase = createAdminClient()
    if (await canResumeRoomMembership(
      supabase,
      normalizedRoomCode,
      cookieStore.get('session_capability')?.value
    )) {
      return roomJsonNoStore({ success: true, roomCode: normalizedRoomCode })
    }

    // Generate NEW cryptographically secure capability token (256-bit entropy)
    // This is a fresh authorization credential for this participant
    const capability = generateCapability()

    // Hash capability with SHA-256 before storing
    const capabilityHash = hashCapability(capability)

    // Call server-controlled PostgreSQL function to:
    // 1. Validate room exists and is available (not full, not expired)
    // 2. Atomically insert second participant record with hashed capability
    // Uses admin client (service role) which bypasses RLS
    const { data, error } = await supabase.rpc('join_room', {
      p_room_code: normalizedRoomCode,
      p_capability_hash: capabilityHash,
    })

    if (error) {
      // PostgreSQL function raises 'room_not_joinable' when room is missing,
      // full, expired, or no longer waiting
      // Check for this specific exception
      if (error.message?.includes('room_not_joinable')) {
        return roomJsonNoStore(
          { error: 'Room not available' },
          { status: 404 }
        )
      }

      // Unexpected database error
      logRoomDiagnostic('join', 'database_failure')
      return roomJsonNoStore(
        { error: 'Unable to join room' },
        { status: 500 }
      )
    }

    // Verify we received data from the function
    if (!hasJoinedRoomResult(data, normalizedRoomCode)) {
      logRoomDiagnostic('join', 'invalid_database_result')
      return roomJsonNoStore(
        { error: 'Unable to join room' },
        { status: 500 }
      )
    }

    // Room joined successfully

    // Broadcast state change to waiting participants via Realtime
    // Uses broadcast channel (no database access, no RLS needed)
    // Channel is public (anyone with room code can subscribe)
    // Only broadcasts minimal safe data: room state transition
    try {
      const channel = supabase.channel(`room:${normalizedRoomCode}`)
      await channel.send({
        type: 'broadcast',
        event: 'state_change',
        payload: { state: 'active' },
      })

      // Clean up channel after sending
      await supabase.removeChannel(channel)
    } catch {
      // Non-critical: broadcast failure doesn't prevent join success
      // First participant can refresh or will see update on next action
      logRoomDiagnostic('join', 'broadcast_failure')
    }

    // Set NEW capability as HttpOnly cookie (replaces any existing capability)
    // Never expose capability in response JSON
    cookieStore.set('session_capability', capability, {
      httpOnly: true, // JavaScript cannot access (XSS protection)
      secure: process.env.NODE_ENV === 'production', // HTTPS only in production
      sameSite: 'lax', // CSRF protection, allows navigation from external sites
      path: '/', // Available across entire site
      maxAge: 30 * 60, // 30 minutes (matches room expiration)
    })

    // Return success
    // Client will navigate to /room/[code]
    return roomJsonNoStore(
      { success: true, roomCode: normalizedRoomCode },
      { status: 200 }
    )
  } catch (error) {
    if (error instanceof RoomRequestError) return roomRequestErrorResponse(error)
    logRoomDiagnostic('join', 'unexpected_failure')
    return roomJsonNoStore(
      { error: 'Unable to join room' },
      { status: error instanceof RoomAdmissionError && error.category === 'resume_unavailable' ? 503 : 500 }
    )
  }
}
