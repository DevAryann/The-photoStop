import { cookies } from 'next/headers'
import { hashCapability, isValidCapabilityFormat } from '@/lib/capability'
import { isValidRoomCodeFormat } from '@/lib/room-code'
import {
  readRoomMutationJson,
  roomJsonNoStore,
  RoomRequestError,
  roomRequestErrorResponse,
} from '@/lib/room-request-security'
import { isRoomSetupRecord, isSharedRoomSetup } from '@/lib/room-setup'
import { loadRoomSetup, saveRoomSetup } from '@/lib/room-setup-server'
import { authorizeRoomCapability } from '@/lib/room-validation'

type SetupRouteContext = { params: Promise<{ code: string }> }
const SETUP_BYTE_LIMIT = 1024
const MISSING_SETUP_SCHEMA = ['PGRST202', 'PGRST204', '42883', '42703']

function accessDenied() {
  return roomJsonNoStore({ error: 'Room access is unavailable.', code: 'room_access_denied' }, { status: 401 })
}

function setupUnavailable() {
  return roomJsonNoStore({ error: 'Room setup is unavailable.', code: 'setup_unavailable' }, { status: 503 })
}

async function roomSetupResponse({ params }: SetupRouteContext, request?: Request) {
  try {
    const { code } = await params
    const capability = (await cookies()).get('session_capability')?.value
    if (!capability || !isValidCapabilityFormat(capability) || !isValidRoomCodeFormat(code)) return accessDenied()

    const selection = request ? await readRoomMutationJson(request, SETUP_BYTE_LIMIT) : null
    if (selection && !isSharedRoomSetup(selection)) throw new RoomRequestError('invalid_request')

    const capabilityHash = hashCapability(capability)
    const { data, error } = selection
      ? await saveRoomSetup(code, capabilityHash, selection)
      : await loadRoomSetup(code, capabilityHash)

    if (error) {
      if (error.code === 'P0001' && error.message === 'room_access_denied') return accessDenied()
      if (error.code === 'P0001' && error.message === 'invalid_request') throw new RoomRequestError('invalid_request')
      if (MISSING_SETUP_SCHEMA.includes(error.code)) {
        // Before 013, keep the fallback available only to existing room members.
        const access = await authorizeRoomCapability(code, capability)
        if (!access || access.roomState === 'ended' || Date.parse(access.expiresAt) <= Date.now()) return accessDenied()
      }
      return setupUnavailable()
    }

    const row = Array.isArray(data) && data.length === 1 ? data[0] : null
    const expiresAt = typeof row?.expires_at === 'string' ? Date.parse(row.expires_at) : NaN
    if (!Number.isFinite(expiresAt)) return setupUnavailable()
    if (expiresAt <= Date.now()) return accessDenied()

    const record = { setup: row.setup, updatedAt: row.setup_updated_at }
    if (!isRoomSetupRecord(record) || (selection && !record.setup)) return setupUnavailable()
    return roomJsonNoStore(record)
  } catch (error) {
    if (error instanceof RoomRequestError) return roomRequestErrorResponse(error)
    return setupUnavailable()
  }
}

export async function GET(_request: Request, context: SetupRouteContext) {
  return roomSetupResponse(context)
}

export async function PUT(request: Request, context: SetupRouteContext) {
  return roomSetupResponse(context, request)
}
