import Link from 'next/link'
import { cookies } from 'next/headers'
import { authorizeRoomCapability } from '@/lib/room-validation'
import { RoomClient } from '@/components/room/room-client'
import { CaptureGalleryResume } from '@/components/gallery/capture-gallery-resume'
import { CaptureGalleryClient } from '@/components/gallery/capture-gallery-client'
import { galleryFailure } from '@/lib/capture-gallery-api'
import { loadCaptureGallery } from '@/lib/capture-gallery-server'
import type { CaptureGalleryFailure, CaptureGalleryResponse } from '@/lib/capture-gallery'
import type { RoomSetupUrlStep } from '@/lib/room-setup'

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
  searchParams: Promise<{ experience?: string | string[]; step?: string | string[] }>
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
  const { experience, step } = await searchParams

  // Show generic "Room not available" for all unauthorized cases:
  // - Missing/invalid session capability
  // - Room doesn't exist
  // - Room expired
  // - Capability doesn't belong to this room
  // - Room state is expired
  if (!accessResult) {
    // A plain invite URL can offer admission without disclosing room state.
    const isInviteLink = step === undefined && experience === undefined &&
      (await import('@/lib/room-code')).isValidRoomCodeFormat(code)
    const JoinInviteButton = isInviteLink
      ? (await import('@/components/wizard/steps/invite-step')).JoinInviteButton
      : null
    return (
      <main className="grid flex-1 place-items-center px-5 pt-8 pb-[max(2rem,env(safe-area-inset-bottom))]">
        <section className="flex w-full max-w-lg flex-col items-center gap-6 rounded-booth-lg border border-line bg-surface p-6 text-center shadow-booth-sm sm:p-10">
          <div className="grid size-14 place-items-center rounded-full bg-surface-pink text-pink-700" aria-hidden="true">
            <svg width="26" height="26" viewBox="0 0 26 26" fill="none">
              <circle cx="13" cy="13" r="10" stroke="currentColor" strokeWidth="1.75" />
              <path d="M13 8v5m0 4h.01" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </div>
          <div className="space-y-2">
            <h1 className="text-[clamp(2.125rem,4.6vw,3rem)] leading-tight font-extrabold tracking-tight">Room not available</h1>
            <p className="text-ink-2">
              {JoinInviteButton
                ? 'If your partner sent you this link, you can try joining here.'
                : 'This room doesn’t exist or is no longer accessible.'}
            </p>
          </div>
          {JoinInviteButton && <JoinInviteButton code={code} />}
          <Link href="/" className="booth-button w-full sm:w-auto" data-variant={JoinInviteButton ? 'secondary' : undefined}>
            Back to home
          </Link>
        </section>
      </main>
    )
  }

  // Discover durable completion before mounting camera consent or WebRTC. The
  // explicit classic link preserves its separate four-photo context and editor.
  const classicRequested = experience === 'classic'
  const initialSetupStep: RoomSetupUrlStep | null =
    step === 'booth' || step === 'invite' || step === 'size' || step === 'frame' || step === 'ready' || step === 'shoot'
      ? step
      : null
  let skipSetup = classicRequested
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
      return <main className="legacy-room flex-1 flex flex-col items-center justify-center px-6 py-12 sm:px-12 md:px-24">
        <div className="w-full max-w-5xl"><CaptureGalleryResume code={code} expiresAt={result.gallery.expiresAt} ended={result.gallery.roomState === 'ended'} /></div>
      </main>
    }
    // Sharing a camera can initialize a session while either participant is
    // still in setup. Pre-shoot links restore their step; bare and Shoot links resume capture.
    skipSetup = result?.status === 'not_ready' && (initialSetupStep === null || initialSetupStep === 'shoot')
  }

  // Access granted - render client component with real-time subscription
  return (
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
      initialSetupStep={initialSetupStep}
      skipSetup={skipSetup}
    />
  )
}
