import { cookies } from 'next/headers'
import { hashCapability, isValidCapabilityFormat } from '@/lib/capability'
import { isValidRoomCodeFormat } from '@/lib/room-code'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  logRoomDiagnostic,
  requireEmptyRoomMutation,
  roomJsonNoStore as jsonNoStore,
  roomRequestErrorResponse,
  runRoomMutationSafely,
} from '@/lib/room-request-security'

interface RouteContext {
  params: Promise<{ code: string }>
}

/** End a room through the host-authorized, idempotent database operation. */
export async function POST(request: Request, context: RouteContext) {
  return runRoomMutationSafely('end', () => endRoom(request, context))
}

async function endRoom(request: Request, context: RouteContext) {
  try {
    await requireEmptyRoomMutation(request)
  } catch (error) {
    return roomRequestErrorResponse(error)
  }
  const { code } = await context.params
  const cookieStore = await cookies()
  const capability = cookieStore.get('session_capability')?.value

  if (
    !isValidRoomCodeFormat(code) ||
    !capability ||
    !isValidCapabilityFormat(capability)
  ) {
    return jsonNoStore({ error: 'Room access is unavailable' }, { status: 401 })
  }

  const supabase = createAdminClient()
  const { data, error } = await supabase.rpc('end_room', {
    p_room_code: code,
    p_capability_hash: hashCapability(capability),
  })

  if (error) {
    if (error.message?.includes('host_required')) {
      return jsonNoStore(
        { error: 'Only the host can end this room.' },
        { status: 403 }
      )
    }

    if (
      error.message?.includes('room_access_denied') ||
      error.message?.includes('room_not_endable')
    ) {
      return jsonNoStore(
        { error: 'This room is no longer available.' },
        { status: 409 }
      )
    }

    logRoomDiagnostic('end', 'database_failure')
    return jsonNoStore(
      { error: 'The room could not be ended. Please try again.' },
      { status: 503 }
    )
  }

  if (!data?.length || data[0]?.room_state !== 'ended') {
    logRoomDiagnostic('end', 'invalid_database_result')
    return jsonNoStore(
      { error: 'The room could not be ended. Please try again.' },
      { status: 503 }
    )
  }

  // Realtime is a fast invalidation signal only. Every recipient verifies the
  // authoritative database state through GET /api/rooms/[code].
  try {
    const channel = supabase.channel(`room:${code}`)
    await channel.send({
      type: 'broadcast',
      event: 'state_change',
      payload: { state: 'ended' },
    })
    await supabase.removeChannel(channel)
  } catch {
    // Ending has already committed. Polling, focus, and reconnect checks recover
    // a missed signal, so broadcast failure must not make the operation fail.
    logRoomDiagnostic('end', 'broadcast_failure')
  }

  return jsonNoStore({
    state: 'ended',
    endedAt: data[0].room_ended_at,
  })
}
