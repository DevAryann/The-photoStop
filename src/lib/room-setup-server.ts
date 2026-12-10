import 'server-only'
import type { SharedRoomSetup } from '@/lib/room-setup'
import { createAdminClient } from '@/lib/supabase/admin'

export async function loadRoomSetup(roomCode: string, capabilityHash: string) {
  return createAdminClient().rpc('load_room_setup', {
    p_room_code: roomCode,
    p_capability_hash: capabilityHash,
  })
}

export async function saveRoomSetup(roomCode: string, capabilityHash: string, setup: SharedRoomSetup) {
  return createAdminClient().rpc('save_room_setup', {
    p_room_code: roomCode,
    p_capability_hash: capabilityHash,
    p_booth_id: setup.boothId,
    p_size_id: setup.sizeId,
    p_frame_id: setup.frameId,
  })
}
