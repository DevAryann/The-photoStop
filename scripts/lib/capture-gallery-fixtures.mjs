// Synthetic source records only. No credentials, .env, network, or camera access.
export const FIXTURE_TIME_MS = Date.parse('2026-11-09T10:05:00.000Z')
export function fixtureUuid(index) {
  return `${index.toString(16).padStart(8, '0')}-0000-4000-8000-${index.toString(16).padStart(12, '0')}`
}

export function captureGalleryFixture() {
  const roomId = fixtureUuid(10)
  const participantId = fixtureUuid(11)
  const partnerId = fixtureUuid(12)
  const session = {
    id: fixtureUuid(20), opaque_id: fixtureUuid(21), room_id: roomId,
    is_current: true, phase: 'completed', revision: 50,
  }
  const members = ['A', 'B'].map((position, index) => ({
    session_id: session.id, room_id: roomId,
    participant_id: index === 0 ? participantId : partnerId, position,
  }))
  const moments = Array.from({ length: 6 }, (_, index) => ({
    id: fixtureUuid(100 + index), session_id: session.id, capture_index: index + 1,
  }))
  const attempts = moments.map((moment, index) => ({
    id: fixtureUuid(200 + index), opaque_id: fixtureUuid(300 + index),
    session_id: session.id, moment_id: moment.id, result_state: 'complete',
  }))
  const images = attempts.flatMap((attempt, index) => members.map((member, side) => ({
    session_id: session.id, attempt_id: attempt.id, participant_id: member.participant_id,
    storage_path: `capture-sessions/${session.opaque_id}/${fixtureUuid(400 + index * 2 + side)}.jpg`,
    upload_status: 'verified', width_px: side === 0 ? 1600 : 1200,
    height_px: side === 0 ? 1200 : 1600, file_size_bytes: String(80_000 + index * 100 + side),
    captured_at: new Date(FIXTURE_TIME_MS - 120_000 + index * 10_000 + side * 30).toISOString(),
  })))
  const expiresAt = new Date(FIXTURE_TIME_MS + 25 * 60_000).toISOString()
  const access = {
    roomId, participantId, roomState: 'active', expiresAt,
    participant: { key: 'participant-1', displayName: 'Participant 1' },
    hostKey: 'participant-1', isHost: true, finalization: null,
  }
  return { roomId, participantId, partnerId, session, members, moments, attempts, images, access }
}

export function captureGalleryMetadata(fixture = captureGalleryFixture(), position = 'A') {
  return {
    status: 'ready',
    gallery: {
      sessionId: fixture.session.opaque_id, captureRevision: fixture.session.revision,
      participantPosition: position,
      isHost: fixture.members.find((member) => member.position === position)?.participant_id === fixture.participantId,
      participants: [{ position: 'A', label: 'Participant A' }, { position: 'B', label: 'Participant B' }],
      roomState: fixture.access.roomState, expiresAt: fixture.access.expiresAt,
      serverTimeMs: FIXTURE_TIME_MS,
      photos: fixture.attempts.flatMap((attempt, index) => ['A', 'B'].map((side) => {
        const member = fixture.members.find((candidate) => candidate.position === side)
        const image = fixture.images.find((candidate) => candidate.attempt_id === attempt.id && candidate.participant_id === member.participant_id)
        return {
          ref: { attemptId: attempt.opaque_id, position: side }, captureIndex: index + 1,
          capturedAt: image.captured_at, widthPx: image.width_px, heightPx: image.height_px,
          fileSizeBytes: Number(image.file_size_bytes),
        }
      })),
    },
  }
}
