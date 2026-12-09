import 'server-only'
import type { PhotoStripRenderConfig } from '@/lib/photo-strip-finalization'
import { createAdminClient } from '@/lib/supabase/admin'

export async function loadCaptureComposition(roomCode: string, capabilityHash: string) {
  return createAdminClient().rpc('load_capture_composition', {
    p_room_code: roomCode,
    p_capability_hash: capabilityHash,
  })
}

export async function saveCaptureComposition(
  roomCode: string,
  capabilityHash: string,
  { sessionId, config, expectedRevision }: { sessionId: string; config: PhotoStripRenderConfig; expectedRevision: number }
) {
  // Check the session and revision together inside the write transaction.
  return createAdminClient().rpc('save_capture_composition', {
    p_room_code: roomCode,
    p_capability_hash: capabilityHash,
    p_config: config,
    p_expected_revision: expectedRevision,
  }).setHeader('x-capture-session-id', sessionId)
}

export async function finalizeCaptureComposition(
  roomCode: string,
  capabilityHash: string,
  { sessionId, expectedRevision }: { sessionId: string; expectedRevision: number }
) {
  return createAdminClient().rpc('finalize_capture_composition', {
    p_room_code: roomCode,
    p_capability_hash: capabilityHash,
    p_expected_revision: expectedRevision,
  }).setHeader('x-capture-session-id', sessionId)
}
