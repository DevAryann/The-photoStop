import { cookies } from 'next/headers'
import { hashCapability, isValidCapabilityFormat } from '@/lib/capability'
import {
  isCaptureCompositionConfig,
  isCaptureCompositionRecord,
  isCaptureCompositionRevision,
} from '@/lib/capture-composition'
import { loadCaptureComposition, saveCaptureComposition } from '@/lib/capture-composition-server'
import { isValidRoomCodeFormat } from '@/lib/room-code'
import {
  logRoomDiagnostic,
  readRoomMutationJson,
  ROOM_REQUEST_BYTE_LIMITS,
  roomJsonNoStore,
  runRoomMutationSafely,
} from '@/lib/room-request-security'
import { isUuid } from '@/lib/webrtc-signaling'

const failures = {
  room_access_denied: { status: 401, error: 'Room access is unavailable.' },
  session_changed: { status: 409, error: 'The capture session changed.' },
  composition_not_ready: { status: 409, error: 'The composition is unavailable for this capture session.' },
  composition_locked: { status: 409, error: 'The composition is locked.' },
  invalid_request: { status: 400, error: 'Invalid request.' },
  invalid_render_config: { status: 400, error: 'Invalid photo strip settings.' },
  composition_unavailable: { status: 503, error: 'The composition could not be loaded or saved. Please try again.' },
} as const

function compositionFailure(code: keyof typeof failures) {
  const { error, status } = failures[code]
  return roomJsonNoStore({ error, code }, { status })
}

async function readCapabilityHash(code: string) {
  const capability = (await cookies()).get('session_capability')?.value
  return capability && isValidCapabilityFormat(capability) && isValidRoomCodeFormat(code)
    ? hashCapability(capability)
    : null
}

function compositionResponse(
  { data, error }: Awaited<ReturnType<typeof loadCaptureComposition>>,
  expectedSessionId?: string
) {
  if (error) {
    if (error.code === 'P0001') {
      switch (error.message) {
        case 'room_access_denied':
        case 'session_changed':
        case 'composition_not_ready':
        case 'composition_locked':
        case 'invalid_request':
        case 'invalid_render_config':
          return compositionFailure(error.message)
      }
    }
    logRoomDiagnostic('composition', 'database_failure')
    return compositionFailure('composition_unavailable')
  }

  const row = Array.isArray(data) && data.length === 1 ? data[0] : null
  const record = row && {
    status: row.status,
    sessionId: row.opaque_id,
    revision: row.revision,
    config: row.config,
    lockedAt: row.locked_at,
    expiresAt: row.expires_at,
  }
  if (!isCaptureCompositionRecord(record)) {
    logRoomDiagnostic('composition', 'invalid_database_result')
    return compositionFailure('composition_unavailable')
  }
  if (expectedSessionId !== undefined && record.sessionId !== expectedSessionId) {
    return compositionFailure('session_changed')
  }
  if (record.status === 'not_ready') return compositionFailure('composition_not_ready')
  if (record.status === 'revision_conflict') {
    return roomJsonNoStore({
      error: 'The composition changed. Review the current draft before saving.',
      code: 'revision_conflict',
      revision: record.revision,
      config: record.config,
    }, { status: 409 })
  }
  return roomJsonNoStore(record)
}

export async function GET(request: Request, context: { params: Promise<{ code: string }> }) {
  return runRoomMutationSafely('composition', async () => {
    const { code } = await context.params
    const capabilityHash = await readCapabilityHash(code)
    if (!capabilityHash) return compositionFailure('room_access_denied')

    const result = await loadCaptureComposition(code, capabilityHash)
    if (result.error) return compositionResponse(result)

    const query = new URL(request.url).searchParams
    const sessionId = query.get('sessionId')
    if ([...query.keys()].some((key) => key !== 'sessionId') ||
      query.getAll('sessionId').length > 1 || (sessionId !== null && !isUuid(sessionId))) {
      return compositionFailure('invalid_request')
    }

    return compositionResponse(result, sessionId?.toLowerCase())
  })
}

export async function PUT(request: Request, context: { params: Promise<{ code: string }> }) {
  return runRoomMutationSafely('composition', async () => {
    const { sessionId, config, expectedRevision } = await readRoomMutationJson(
      request, ROOM_REQUEST_BYTE_LIMITS.composition, ['sessionId', 'config', 'expectedRevision']
    )
    const { code } = await context.params
    const capabilityHash = await readCapabilityHash(code)
    if (!capabilityHash) return compositionFailure('room_access_denied')

    if (!isUuid(sessionId) || !isCaptureCompositionRevision(expectedRevision)) {
      return compositionFailure('invalid_request')
    }
    if (!isCaptureCompositionConfig(config)) return compositionFailure('invalid_render_config')

    const expectedSessionId = sessionId.toLowerCase()
    return compositionResponse(await saveCaptureComposition(code, capabilityHash, {
      sessionId: expectedSessionId, config, expectedRevision,
    }), expectedSessionId)
  })
}
