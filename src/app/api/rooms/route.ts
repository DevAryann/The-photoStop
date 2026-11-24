import { cookies } from 'next/headers'
import { createAdminClient } from '@/lib/supabase/admin'
import { createRoomWithCodeRetries } from '@/lib/room-admission'
import {
  logRoomDiagnostic,
  requireEmptyRoomMutation,
  RoomRequestError,
  roomJsonNoStore,
  roomRequestErrorResponse,
} from '@/lib/room-request-security'

/**
 * POST /api/rooms - Create a new room
 *
 * Creates a temporary anonymous two-person room with capability-based authorization.
 *
 * Flow:
 * 1. Generate unique room code (WORD-## format)
 * 2. Generate cryptographically secure capability token (256-bit)
 * 3. Hash capability with SHA-256
 * 4. Call create_room() PostgreSQL function (atomic operation)
 * 5. Set capability as HttpOnly cookie
 * 6. Return room code for navigation
 *
 * Security:
 * - Capability generation is server-side only (never client-provided)
 * - Only capability hash is stored in database (not plaintext)
 * - Raw capability sent only via HttpOnly, Secure, SameSite=Lax cookie
 * - Room code collision handled by database UNIQUE constraint
 * - No internal errors exposed to client
 *
 * @returns { roomCode: string } on success
 * @returns { error: string } on failure (generic message, no internal details)
 */
export async function POST(request: Request) {
  try {
    // The existing create client sends no body, even when it sets Content-Type.
    await requireEmptyRoomMutation(request)
    const { roomCode, capability } = await createRoomWithCodeRetries(createAdminClient())

    // Issue credentials only after a confirmed atomic create result. Never
    // repeat creation on a transport failure, missing result, or cookie failure.
    const cookieStore = await cookies()
    cookieStore.set('session_capability', capability, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 30 * 60,
    })
    return roomJsonNoStore({ roomCode }, { status: 201 })
  } catch (error) {
    if (error instanceof RoomRequestError) return roomRequestErrorResponse(error)
    logRoomDiagnostic('create', 'creation_failed')
    return roomJsonNoStore({ error: 'Failed to create room' }, { status: 500 })
  }
}
