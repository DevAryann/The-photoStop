import { hashCapability } from '@/lib/capability'
import { isCaptureCompositionRecord, isCaptureCompositionRevision } from '@/lib/capture-composition'
import { finalizeCaptureComposition } from '@/lib/capture-composition-server'
import { CaptureGalleryRequestError } from '@/lib/capture-gallery'
import { authorizeGalleryRequest } from '@/lib/capture-gallery-api'
import { loadCaptureGallery } from '@/lib/capture-gallery-server'
import { logRoomDiagnostic, readRoomMutationJson, ROOM_REQUEST_BYTE_LIMITS, roomJsonNoStore, runRoomMutationSafely } from '@/lib/room-request-security'

const failures = {
  room_access_denied: { status: 401, error: 'Room access is unavailable.' },
  host_required: { status: 403, error: 'Only the host can lock the strip.' },
  composition_not_ready: { status: 409, error: 'The strip can’t be locked for this capture session.' },
  session_changed: { status: 409, error: 'The capture session changed.' },
  revision_conflict: { status: 409, error: 'The strip changed. Review the latest version before locking it.' },
  invalid_request: { status: 400, error: 'Invalid request.' },
  invalid_render_config: { status: 400, error: 'Invalid photo strip settings.' },
  composition_unavailable: { status: 503, error: 'The strip could not be locked. Please try again.' },
} as const

function failure(code: keyof typeof failures) {
  const { error, status } = failures[code]
  return roomJsonNoStore({ error, code }, { status })
}

export async function POST(request: Request, context: { params: Promise<{ code: string }> }) {
  return runRoomMutationSafely('composition', async () => {
    const { expectedRevision } = await readRoomMutationJson(request, ROOM_REQUEST_BYTE_LIMITS.composition, ['expectedRevision'])
    if (!isCaptureCompositionRevision(expectedRevision) || expectedRevision === 0 || new URL(request.url).searchParams.size > 0) {
      return failure('invalid_request')
    }

    const { code } = await context.params
    let options: Awaited<ReturnType<typeof authorizeGalleryRequest>>
    let response: Awaited<ReturnType<typeof loadCaptureGallery>>['response']
    try {
      options = await authorizeGalleryRequest(code)
      response = (await loadCaptureGallery(options)).response
    } catch (error) {
      if (!(error instanceof CaptureGalleryRequestError)) throw error
      if (error.status === 401) return failure('room_access_denied')
      if (error.status === 409) return failure('composition_not_ready')
      return failure('composition_unavailable')
    }
    if (response.status !== 'ready') return failure('composition_not_ready')
    if (!options.access.isHost) return failure('host_required')

    const { sessionId, expiresAt, roomState } = response.gallery
    const deadlineMs = Date.parse(expiresAt)
    if (roomState !== 'active') return failure('composition_not_ready')

    const { data, error } = await finalizeCaptureComposition(code, hashCapability(options.capability), { sessionId, expectedRevision })
    if (error) {
      if (error.code === 'P0001') {
        switch (error.message) {
          case 'room_access_denied':
          case 'host_required':
          case 'composition_not_ready':
          case 'session_changed':
          case 'revision_conflict':
          case 'invalid_request':
          case 'invalid_render_config':
            return failure(error.message)
        }
      }
      logRoomDiagnostic('composition', 'database_failure')
      return failure('composition_unavailable')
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
    if (!isCaptureCompositionRecord(record) || record.status !== 'ready' || !record.lockedAt ||
      record.revision !== expectedRevision || Date.parse(record.expiresAt) !== deadlineMs || Date.parse(record.lockedAt) >= deadlineMs) {
      logRoomDiagnostic('composition', 'invalid_database_result')
      return failure('composition_unavailable')
    }
    if (record.sessionId !== sessionId) return failure('session_changed')
    return roomJsonNoStore(record)
  })
}
