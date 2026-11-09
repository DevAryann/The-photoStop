import Link from 'next/link'
import { cookies } from 'next/headers'
import { authorizeRoomCapability } from '@/lib/room-validation'
import { RoomClient } from '@/components/room/room-client'
import { CaptureGalleryResume } from '@/components/gallery/capture-gallery-resume'
import { CaptureGalleryClient } from '@/components/gallery/capture-gallery-client'
import { galleryFailure } from '@/lib/capture-gallery-api'
import { loadCaptureGallery } from '@/lib/capture-gallery-server'
import type { CaptureGalleryFailure, CaptureGalleryResponse } from '@/lib/capture-gallery'

export const dynamic = 'force-dynamic'

/**
 * Room Page - /room/[code]
 *
 * Displays the room session view with state validation.
 *
 * Security:
 * - Validates room exists and has not expired
 * - Validates user's session capability belongs to a participant in this room
 * - Never exposes capability hash, room UUID, or participant IDs
 * - Shows generic "Room not available" for all unauthorized cases
 *
 * Room States:
 * - waiting: Room created, waiting for 2nd participant (participant_count = 1)
 * - active: Both participants joined, session in progress (participant_count = 2)
 *
 * Completed synchronized sessions restore before camera consent. The classic
 * four-photo capture/editor remains an explicitly selectable experience.
 */

interface RoomPageProps {
  params: Promise<{
    code: string
  }>
  searchParams: Promise<{ experience?: string }>
}

export default async function RoomPage({ params, searchParams }: RoomPageProps) {
  const { code } = await params

  // Read session capability from HttpOnly cookie
  const cookieStore = await cookies()
  const capability = cookieStore.get('session_capability')?.value

  // Validate room access server-side
  // Returns safe room state + room-local participant label, or unauthorized
  const accessResult = capability
    ? await authorizeRoomCapability(code, capability)
    : null

  // Show generic "Room not available" for all unauthorized cases:
  // - Missing/invalid session capability
  // - Room doesn't exist
  // - Room expired
  // - Capability doesn't belong to this room
  // - Room state is expired
  if (!accessResult) {
    return (
      <main className="flex-1 flex flex-col items-center justify-center px-6 py-12 sm:px-12 md:px-24">
        <div className="w-full max-w-md flex flex-col items-center gap-8">
          {/* Error State */}
          <div className="flex flex-col items-center gap-4 text-center">
            <div className="w-16 h-16 rounded-full bg-[var(--surface)] border-2 border-[var(--border)] flex items-center justify-center">
              <svg
                width="32"
                height="32"
                viewBox="0 0 32 32"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path
                  d="M16 10V16M16 22H16.01"
                  stroke="var(--text-secondary)"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>

            <div className="flex flex-col gap-2">
              <h1 className="text-2xl font-bold">Room Not Available</h1>
              <p className="text-[var(--text-secondary)]">
                This room doesn&apos;t exist or is no longer accessible
              </p>
            </div>
          </div>

          {/* Back to Home */}
          <Link
            href="/"
            className="px-6 py-3 rounded-lg bg-gradient-to-br from-[var(--primary)] to-[var(--secondary)] text-white font-medium hover:opacity-90 transition-opacity"
          >
            Create a New Room
          </Link>
        </div>
      </main>
    )
  }

  // Discover durable completion before mounting camera consent or WebRTC. The
  // explicit classic link preserves its separate four-photo context and editor.
  const classicRequested = (await searchParams).experience === 'classic'
  if (!classicRequested) {
    let result: CaptureGalleryResponse | null = null
    let failure: CaptureGalleryFailure | null = null
    try {
      const { response } = await loadCaptureGallery({ roomCode: code, capability: capability!, access: accessResult })
      result = response
    } catch (error) {
      failure = galleryFailure(error).failure
    }
    if (failure) {
      // A failed bootstrap must not send a completed participant back to camera
      // consent merely because its durable state is temporarily unavailable.
      return <CaptureGalleryClient code={code} initialResult={null} initialFailure={failure} />
    }
    if (result?.status === 'ready') {
      return <main className="flex-1 flex flex-col items-center justify-center px-6 py-12 sm:px-12 md:px-24">
        <div className="w-full max-w-5xl"><CaptureGalleryResume code={code} expiresAt={result.gallery.expiresAt} ended={result.gallery.roomState === 'ended'} /></div>
      </main>
    }
  }

  // Access granted - render client component with real-time subscription
  return (
    <main className="flex-1 flex flex-col items-center justify-center px-6 py-12 sm:px-12 md:px-24">
      <div className="flex w-full max-w-5xl flex-col items-center gap-8">
        <RoomClient
          key={classicRequested ? 'classic' : 'synchronized'}
          code={code}
          initialState={accessResult.roomState}
          participant={accessResult.participant}
          hostKey={accessResult.hostKey}
          isHost={accessResult.isHost}
          initialFinalization={accessResult.finalization}
          roomExpiresAt={accessResult.expiresAt}
          initialCaptureExperience={classicRequested ? 'classic' : 'synchronized'}
        />
      </div>
    </main>
  )
}
