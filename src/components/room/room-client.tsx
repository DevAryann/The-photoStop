'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useRoomRealtime } from '@/hooks/use-room-realtime'
import { useSharedRoomPhotos } from '@/hooks/use-shared-room-photos'
import { useCamera } from '@/hooks/use-camera'
import { useRoomWebRtc } from '@/hooks/use-room-webrtc'
import { CameraView } from '@/components/camera/camera-view'
import { SynchronizedCaptureView } from '@/components/camera/synchronized-capture-view'
import shootStyles from '@/components/camera/synchronized-capture-view.module.css'
import { PhotoStripEditor } from '@/components/editor/photo-strip-editor'
import {
  PhotoStripProvider,
  usePhotoStrip,
  type CapturedPhoto,
} from '@/context/photo-strip-context'
import type {
  RoomActivity,
  RoomPresenceIdentity,
  RoomPresenceKey,
  RoomState,
} from '@/lib/room-presence'
import { getParticipantDisplayName } from '@/lib/room-presence'
import { SharedPhotoStrip } from '@/components/room/shared-photo-strip'
import { CaptureGalleryResume } from '@/components/gallery/capture-gallery-resume'
import { Button } from '@/components/ui/button'
import { WizardShell } from '@/components/wizard/wizard-shell'
import type { WizardStep } from '@/components/wizard/step-rail'
import { BoothStep } from '@/components/wizard/steps/booth-step'
import { FrameStep } from '@/components/wizard/steps/frame-step'
import { InviteStep } from '@/components/wizard/steps/invite-step'
import { ReadyStep } from '@/components/wizard/steps/ready-step'
import { SizeStep } from '@/components/wizard/steps/size-step'
import setupStyles from '@/components/wizard/steps/setup-steps.module.css'
import {
  getSetupUrlStep,
  readRoomSetup,
  restoreRoomSetup,
  saveRoomSetup,
  type RoomSetup,
  type RoomSetupStage,
  type RoomSetupStep,
  type RoomSetupUrlStep,
} from '@/lib/room-setup'
import {
  isRoomFinalization,
  type PhotoStripRenderConfig,
  type RoomFinalization,
} from '@/lib/photo-strip-finalization'

interface RoomClientProps {
  code: string
  initialState: RoomState
  participant: RoomPresenceIdentity
  hostKey: RoomPresenceKey
  isHost: boolean
  initialFinalization: RoomFinalization | null
  roomExpiresAt: string
  initialCaptureExperience: 'synchronized' | 'classic'
  initialSetupStep: RoomSetupUrlStep | null
  skipSetup: boolean
}

const SETUP_SCREENS: Record<RoomSetupStep, {
  title: string
  subtitle: string
  previous: RoomSetupStep | null
  next: RoomSetupStage
}> = {
  booth: { title: 'Pick a booth', subtitle: 'Every booth has its own look.', previous: null, next: 'invite' },
  invite: { title: 'Send this code to your partner', subtitle: 'They type it in, or open your link.', previous: 'booth', next: 'size' },
  size: { title: 'Pick a size', subtitle: 'Tap one.', previous: 'invite', next: 'frame' },
  frame: { title: 'Pick a frame', subtitle: 'Your photos go in the white boxes.', previous: 'size', next: 'ready' },
  ready: { title: 'Get ready', subtitle: 'Backgrounds and face filters are optional.', previous: 'frame', next: 'camera' },
}

const ACTIVITY_DETAILS: Record<
  RoomActivity,
  { label: string; indicatorClassName: string }
> = {
  idle: {
    label: 'Idle',
    indicatorClassName: 'bg-[var(--text-secondary)]',
  },
  capturing: {
    label: 'Capturing',
    indicatorClassName: 'bg-[var(--secondary)]',
  },
  reviewing: {
    label: 'Reviewing',
    indicatorClassName: 'bg-[var(--tertiary)]',
  },
  editing: {
    label: 'Editing',
    indicatorClassName: 'bg-[var(--primary)]',
  },
  sharing: {
    label: 'Sharing',
    indicatorClassName: 'bg-[var(--success)]',
  },
}

const subscribeToNothing = () => () => {}

/**
 * Client-side room UI with real-time state updates
 *
 * Subscribes to Realtime broadcast channel to detect when second participant joins.
 * Server publishes state change after successful join_room() execution.
 *
 * V1 Camera Integration:
 * - Shows camera UI only when room is active
 * - Camera permission requested only after explicit user action
 * - Maintains existing room authorization model
 *
 * Security:
 * - Capability validation happens server-side (parent Server Component)
 * - This component only handles UI updates based on broadcast events
 * - Broadcast channel is public (anyone with room code can subscribe)
 * - Broadcast contains no photo bytes or credentials, only state/invalidation IDs
 * - Room content access still requires valid capability cookie
 */
export function RoomClient(props: RoomClientProps) {
  return (
    <PhotoStripProvider key={props.code}>
      <RoomSession {...props} />
    </PhotoStripProvider>
  )
}

function RoomSession({
  code,
  initialState,
  participant,
  hostKey,
  isHost,
  initialFinalization,
  roomExpiresAt,
  initialCaptureExperience,
  initialSetupStep,
  skipSetup,
}: RoomClientProps) {
  const {
    roomState,
    participants,
    presenceStatus,
    retryPresence,
    setActivity,
    photoSetSignal,
    subscriptionVersion,
    signalingSignalVersion,
    captureSignalVersion,
    markRoomEnded,
    finalization,
    markRoomFinalized,
  } = useRoomRealtime(
    code,
    initialState,
    participant,
    hostKey,
    initialFinalization
  )
  const isEnded = roomState === 'ended'
  const isFinalized = finalization !== null
  const {
    latestPhotoSet,
    loadStatus,
    loadError,
    publicationStatus,
    publicationError,
    publishPhotos,
    retryPublication,
    retryLoad,
  } = useSharedRoomPhotos(
    code,
    photoSetSignal,
    subscriptionVersion,
    isEnded,
    finalization?.photoSetId ?? null
  )
  const {
    photos: contextPhotos,
    replacePhotos,
    clearPhotos,
    applyFinalizedStrip,
    backgroundColor,
    stripStyle,
    photoFilter,
    stickers,
    caption,
  } = usePhotoStrip()
  const camera = useCamera()
  const stopRoomCamera = camera.stopCamera
  const isWaiting = roomState === 'waiting'
  const isActive = roomState === 'active'
  const onlineCount = participants.length

  // Local state for view mode: 'camera' (idle/capturing), 'review' (4 photos), 'editor'
  const [viewMode, setViewMode] = useState<'camera' | 'review' | 'editor'>('camera')
  const [captureExperience, setCaptureExperience] = useState<'synchronized' | 'classic'>(initialCaptureExperience)
  const [completedCaptureId, setCompletedCaptureId] = useState<string | null>(null)
  const [isCapturing, setIsCapturing] = useState(false)
  const [appliedPhotoSetId, setAppliedPhotoSetId] = useState<string | null>(null)
  const [isEndDialogOpen, setIsEndDialogOpen] = useState(false)
  const [isEndingRoom, setIsEndingRoom] = useState(false)
  const [endRoomError, setEndRoomError] = useState<string | null>(null)
  const [isFinalizeDialogOpen, setIsFinalizeDialogOpen] = useState(false)
  const [isFinalizing, setIsFinalizing] = useState(false)
  const [finalizeError, setFinalizeError] = useState<string | null>(null)
  const [finalizedAppliedId, setFinalizedAppliedId] = useState<string | null>(null)
  const [hasLostRoomAccess, setHasLostRoomAccess] = useState(false)
  const [copyFeedback, setCopyFeedback] = useState({ message: '', attempt: 0 })
  const endDialogRef = useRef<HTMLDialogElement>(null)
  const finalizeDialogRef = useRef<HTMLDialogElement>(null)

  // Wait for hydration to format the deadline in the viewer's time zone.
  const hasHydrated = useSyncExternalStore(subscribeToNothing, () => true, () => false)

  const canUseSetup = !skipSetup && !isEnded && !isFinalized && !hasLostRoomAccess && !completedCaptureId && !latestPhotoSet
  const setupSnapshot = useSyncExternalStore(
    subscribeToNothing,
    () => canUseSetup ? readRoomSetup(code) : null,
    () => undefined,
  )
  const [updatedSetup, setUpdatedSetup] = useState<RoomSetup | null>(null)
  const setup = useMemo(
    () => updatedSetup ?? restoreRoomSetup(setupSnapshot, initialSetupStep, roomState),
    [updatedSetup, setupSnapshot, initialSetupStep, roomState],
  )
  const setupUrlStep = canUseSetup ? getSetupUrlStep(setup.stage) : null
  const setupStep = setupUrlStep === 'shoot' ? null : setupUrlStep
  const setupScreen = setupStep ? SETUP_SCREENS[setupStep] : null
  const showCamera = !setupScreen && isActive && !isFinalized && viewMode === 'camera' &&
    !hasLostRoomAccess && !completedCaptureId
  const isSynchronizedShoot = showCamera && captureExperience === 'synchronized'
  const setupHeadingRef = useRef<HTMLHeadingElement>(null)
  const { stream, videoRef } = camera

  useEffect(() => {
    // These screens mount different video elements for the same room-owned stream.
    if (skipSetup || (setupStep !== 'ready' && setupStep !== null)) return
    const video = videoRef.current
    if (!video || !stream) return
    if (video.srcObject !== stream) {
      video.srcObject = stream
      void video.play().catch(() => undefined)
    }
    return () => {
      if (video.srcObject === stream) video.srcObject = null
    }
  }, [setupStep, skipSetup, stream, videoRef])

  const updateSetup = useCallback((changes: Partial<RoomSetup>) => {
    const next = { ...setup, ...changes }
    saveRoomSetup(code, next)
    setUpdatedSetup(next)
  }, [code, setup])
  const continueAfterInvite = useCallback(() => updateSetup({ stage: 'size' }), [updateSetup])

  useEffect(() => {
    // A direct Shoot link only selects a view; it must not overwrite setup saved by this tab.
    if (canUseSetup && setupSnapshot !== undefined && !updatedSetup && initialSetupStep !== 'shoot') {
      saveRoomSetup(code, setup)
    }
  }, [canUseSetup, code, initialSetupStep, setupSnapshot, setup, updatedSetup])

  useEffect(() => {
    if (canUseSetup ? setupSnapshot === undefined : !showCamera) return
    const url = new URL(window.location.href)
    const step = isSynchronizedShoot ? 'shoot' : setupStep
    if (step) url.searchParams.set('step', step)
    else url.searchParams.delete('step')

    if (showCamera && captureExperience === 'classic') url.searchParams.set('experience', 'classic')
    else if (url.searchParams.get('experience') === 'classic') url.searchParams.delete('experience')

    if (url.href !== window.location.href) window.history.replaceState(null, '', url)
  }, [canUseSetup, captureExperience, isSynchronizedShoot, setupSnapshot, setupStep, showCamera])

  useEffect(() => {
    if (hasHydrated && (canUseSetup || isSynchronizedShoot)) setupHeadingRef.current?.focus()
  }, [canUseSetup, hasHydrated, isSynchronizedShoot, setupStep])

  const handleCopyCode = async () => {
    let message = 'Select the code and copy it.'
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code)
        message = 'Room code copied.'
      }
    } catch {
      // The manual instruction also applies when clipboard access is denied.
    }
    setCopyFeedback(({ attempt }) => ({ message, attempt: attempt + 1 }))
  }

  const handleWebRtcAccessLost = useCallback(() => {
    setHasLostRoomAccess(true)
    stopRoomCamera()
  }, [stopRoomCamera])

  const webrtc = useRoomWebRtc({
    roomCode: code,
    roomActive: isActive && !isFinalized && !hasLostRoomAccess && !completedCaptureId,
    enabled: camera.status === 'active' && !completedCaptureId,
    localStream: camera.stream,
    signalingSignalVersion,
    subscriptionVersion,
    onAccessLost: handleWebRtcAccessLost,
  })

  const activity: RoomActivity =
    isFinalized
      ? 'idle'
      : publicationStatus === 'uploading'
      ? 'sharing'
      : isCapturing
        ? 'capturing'
        : viewMode === 'review'
          ? 'reviewing'
          : viewMode === 'editor'
            ? 'editing'
            : 'idle'

  useEffect(() => {
    setActivity(activity)
  }, [activity, setActivity])

  useEffect(() => {
    if (!isEnded) return
    stopRoomCamera()
    clearPhotos()
  }, [clearPhotos, isEnded, stopRoomCamera])

  useEffect(() => {
    if (isFinalized) stopRoomCamera()
  }, [isFinalized, stopRoomCamera])

  useEffect(() => {
    if (!isEndDialogOpen) return
    const dialog = endDialogRef.current
    if (dialog && !dialog.open) dialog.showModal()
    return () => {
      if (dialog?.open) dialog.close()
    }
  }, [isEndDialogOpen])

  useEffect(() => {
    if (!isFinalizeDialogOpen) return
    const dialog = finalizeDialogRef.current
    if (dialog && !dialog.open) dialog.showModal()
    return () => {
      if (dialog?.open) dialog.close()
    }
  }, [isFinalizeDialogOpen])

  useEffect(() => {
    if (
      !finalization ||
      !latestPhotoSet?.isFinalized ||
      latestPhotoSet.id !== finalization.photoSetId ||
      !latestPhotoSet.renderConfig ||
      finalizedAppliedId === finalization.photoSetId
    ) {
      return
    }

    const photoSet = latestPhotoSet
    const finalizedRenderConfig = latestPhotoSet.renderConfig
    const timeoutId = window.setTimeout(() => {
      const localCopies = photoSet.photos.map((photo) => ({
        blob: photo.blob,
        objectUrl: URL.createObjectURL(photo.blob),
      }))
      applyFinalizedStrip(localCopies, finalizedRenderConfig)
      setAppliedPhotoSetId(photoSet.id)
      setFinalizedAppliedId(photoSet.id)
      setViewMode('editor')
      setFinalizeError(null)
    }, 0)

    return () => window.clearTimeout(timeoutId)
  }, [
    applyFinalizedStrip,
    finalization,
    finalizedAppliedId,
    latestPhotoSet,
  ])

  const handleEndRoom = useCallback(async () => {
    if (!isHost || isEndingRoom) return

    setIsEndingRoom(true)
    setEndRoomError(null)
    try {
      const response = await fetch(
        `/api/rooms/${encodeURIComponent(code)}/end`,
        { method: 'POST' }
      )
      const body = await response.json().catch(() => null) as
        | { state?: unknown; error?: string }
        | null

      if (!response.ok || body?.state !== 'ended') {
        throw new Error(
          body?.error ?? 'The room could not be ended. Please try again.'
        )
      }

      markRoomEnded()
      setIsEndDialogOpen(false)
    } catch (error) {
      setEndRoomError(
        error instanceof Error
          ? error.message
          : 'The room could not be ended. Please try again.'
      )
    } finally {
      setIsEndingRoom(false)
    }
  }, [code, isEndingRoom, isHost, markRoomEnded])

  const handlePhotosReady = useCallback(
    (photos: CapturedPhoto[], publicationId: string) => {
      if (isFinalized) return
      // The editor now represents a new local source set. Do not let the host
      // finalize the previously applied manifest while this set is publishing.
      setAppliedPhotoSetId(null)
      void publishPhotos(photos, publicationId).then((photoSetId) => {
        if (photoSetId) setAppliedPhotoSetId(photoSetId)
      })
    },
    [isFinalized, publishPhotos]
  )

  const renderConfig = useMemo<PhotoStripRenderConfig>(() => ({
    backgroundColor,
    stripStyle,
    photoFilter,
    stickers,
    caption,
  }), [backgroundColor, caption, photoFilter, stickers, stripStyle])

  const canFinalize = Boolean(
    isHost &&
    !isFinalized &&
    latestPhotoSet &&
    latestPhotoSet.id === appliedPhotoSetId &&
    contextPhotos.length === 4 &&
    publicationStatus === 'idle'
  )

  const finalizeDisabledReason = publicationStatus === 'uploading'
    ? 'Wait for photo sharing to finish.'
    : publicationStatus === 'error'
      ? 'Retry photo sharing before finalizing.'
      : !latestPhotoSet
    ? 'Capture and share four photos before finalizing.'
    : latestPhotoSet.id !== appliedPhotoSetId
      ? 'Open the latest shared strip before finalizing.'
      : contextPhotos.length !== 4
          ? 'A complete four-photo strip is required.'
          : null

  const handleFinalizeStrip = useCallback(async () => {
    if (!isHost || !canFinalize || !latestPhotoSet || isFinalizing) return

    setIsFinalizing(true)
    setFinalizeError(null)
    try {
      const response = await fetch(
        `/api/rooms/${encodeURIComponent(code)}/finalize`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            photoSetId: latestPhotoSet.id,
            renderConfig,
          }),
        }
      )
      const body = await response.json().catch(() => null) as
        | { finalization?: RoomFinalization; error?: string }
        | null

      if (!response.ok || !isRoomFinalization(body?.finalization)) {
        throw new Error(
          body?.error ?? 'The strip could not be finalized. Please try again.'
        )
      }

      markRoomFinalized(body.finalization)
      setIsFinalizeDialogOpen(false)
    } catch (error) {
      setFinalizeError(
        error instanceof Error
          ? error.message
          : 'The strip could not be finalized. Please try again.'
      )
    } finally {
      setIsFinalizing(false)
    }
  }, [
    canFinalize,
    code,
    isFinalizing,
    isHost,
    latestPhotoSet,
    markRoomFinalized,
    renderConfig,
  ])

  const handleRetryPublication = useCallback(() => {
    void retryPublication().then((photoSetId) => {
      if (photoSetId) setAppliedPhotoSetId(photoSetId)
    })
  }, [retryPublication])

  const handleOpenSharedStrip = useCallback(() => {
    if (!latestPhotoSet) return

    if (
      contextPhotos.length === 4 &&
      !window.confirm(
        'Open the shared strip? This replaces the photos and edits currently open on this device.'
      )
    ) {
      return
    }

    const localCopies = latestPhotoSet.photos.map((photo) => ({
      blob: photo.blob,
      objectUrl: URL.createObjectURL(photo.blob),
    }))
    replacePhotos(localCopies, true)
    setAppliedPhotoSetId(latestPhotoSet.id)
    setViewMode('review')
  }, [contextPhotos.length, latestPhotoSet, replacePhotos])

  const handleBackToCamera = useCallback(() => {
    setAppliedPhotoSetId(null)
    setViewMode('camera')
  }, [])

  const handleBackToReview = useCallback(() => setViewMode('review'), [])

  const handleSynchronizedCompleted = useCallback((sessionId: string) => {
    setCompletedCaptureId(sessionId)
    setIsCapturing(false)
    stopRoomCamera()
    // Disabling/unmounting the existing WebRTC hook releases its lease and
    // closes its peers/timers; signaling and the capture state machine are unchanged.
  }, [stopRoomCamera])

  const knownParticipantKeys: RoomPresenceKey[] = isActive
    ? ['participant-1', 'participant-2']
    : [participant.key]
  const roomParticipants = knownParticipantKeys.map((key) => {
    const onlineParticipant = participants.find((candidate) => candidate.key === key)
    return {
      key,
      displayName: getParticipantDisplayName(key),
      isCurrentUser: key === participant.key,
      isHost: key === hostKey,
      isOnline: Boolean(onlineParticipant),
      activity: onlineParticipant?.activity ?? ('idle' as RoomActivity),
    }
  })
  const localCameraLabel = `${participant.displayName} (You)`
  const remoteCameraLabel = getParticipantDisplayName(
    participant.key === 'participant-1' ? 'participant-2' : 'participant-1'
  )
  const isFinalizedResultReady = Boolean(
    finalization &&
    finalizedAppliedId === finalization.photoSetId &&
    appliedPhotoSetId === finalization.photoSetId &&
    contextPhotos.length === 4
  )

  if (hasLostRoomAccess && !isEnded) {
    return (
      <main
        className="flex flex-1 flex-col items-center justify-center gap-6 px-5 pt-8 pb-[max(2rem,env(safe-area-inset-bottom))] text-center"
        aria-live="assertive"
      >
        <div className="flex size-16 items-center justify-center rounded-full border border-[var(--error)]/45 bg-[var(--error)]/10 text-[var(--error)]">
          <svg
            viewBox="0 0 32 32"
            className="size-8"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M16 9V17M16 23H16.01"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <circle cx="16" cy="16" r="12" stroke="currentColor" strokeWidth="2" />
          </svg>
        </div>
        <div className="max-w-md">
          <h1 className="text-[clamp(2.125rem,4.6vw,3rem)] leading-tight font-extrabold tracking-tight">
            Room access ended
          </h1>
          <p className="mt-3 leading-relaxed text-[var(--text-secondary)]">
            This room expired or is no longer available. Your camera and partner
            connection have been stopped.
          </p>
        </div>
        <Link href="/" className="booth-button">Back to home</Link>
      </main>
    )
  }

  if (completedCaptureId && !hasLostRoomAccess) {
    return (
      <main className="legacy-room flex-1 flex flex-col items-center justify-center px-6 py-12 sm:px-12 md:px-24">
        <div className="w-full max-w-5xl">
          <CaptureGalleryResume code={code} expiresAt={roomExpiresAt} ended={isEnded} />
        </div>
      </main>
    )
  }

  if (isEnded) {
    return (
      <main
        className="flex flex-1 flex-col items-center justify-center gap-8 px-5 pt-8 pb-[max(2rem,env(safe-area-inset-bottom))] text-center"
        aria-labelledby="room-ended-title"
        aria-live="assertive"
      >
        <div className="flex size-16 items-center justify-center rounded-full border border-[var(--border-active)] bg-[var(--surface)] text-[var(--secondary)]">
          <svg
            width="30"
            height="30"
            viewBox="0 0 30 30"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M8 8L22 22M22 8L8 22"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          </svg>
        </div>
        <div className="flex max-w-sm flex-col gap-3">
          <h1 id="room-ended-title" className="text-[clamp(2.125rem,4.6vw,3rem)] leading-tight font-extrabold tracking-tight">
            Room ended
          </h1>
          <p className="leading-relaxed text-[var(--text-secondary)]">
            {isHost
              ? 'You ended this photobooth session. Photos can no longer be captured, shared, retaken, or edited.'
              : 'The host ended this photobooth session. Photos can no longer be captured, shared, retaken, or edited.'}
          </p>
        </div>
        <Link href="/" className="booth-button">Back to home</Link>
      </main>
    )
  }

  // The classic review can retake photos but does not offer the wizard's Pick step.
  let currentStep: WizardStep | undefined
  const completedSteps: WizardStep[] = isActive ? ['Frame'] : []
  if (contextPhotos.length === 4 && viewMode !== 'camera') completedSteps.push('Shoot')
  if (isFinalizedResultReady) {
    completedSteps.push('Style')
    currentStep = 'Done'
  } else if (!isFinalized && viewMode === 'editor' && contextPhotos.length === 4) {
    currentStep = 'Style'
  } else if (!isFinalized && isActive && viewMode === 'camera') {
    currentStep = 'Shoot'
  }

  const confirmLeave = !isFinalizedResultReady && (isActive || contextPhotos.length > 0)
    ? 'Leave this room? Any unsaved photos or edits on this device may be lost.'
    : undefined

  const previousSetupStep = setupScreen?.previous
  const canReturnToReady = canUseSetup && !setupStep && isActive && viewMode === 'camera' &&
    camera.status === 'idle' && !isCapturing && contextPhotos.length === 0
  const setupBack = previousSetupStep ?? (canReturnToReady ? 'ready' : null)
  const back = setupBack
    ? { onBack: () => {
      if (setupStep === 'ready') stopRoomCamera()
      updateSetup({ stage: setupBack === 'invite' && isActive ? 'invite-review' : setupBack })
    } }
    : setupStep === 'booth'
      ? { href: '/', label: 'Back to home' }
      : !isFinalized && viewMode === 'editor'
        ? { onBack: handleBackToReview, label: 'Back to photo review' }
        : { href: '/', confirmMessage: confirmLeave, label: 'Back to home' }

  function openEndRoomDialog() {
    setEndRoomError(null)
    setIsEndDialogOpen(true)
  }

  const roomDetails = (
    <>
        {/* Room Status - Only show when camera view is active */}
        {!isSynchronizedShoot && !isFinalized && viewMode === 'camera' && (
          <div className="flex flex-col items-center gap-4 text-center">
            <div className="grid size-14 place-items-center rounded-full bg-surface-pink text-pink-700" aria-hidden="true">
              {isWaiting ? (
                <svg
                  width="32"
                  height="32"
                  viewBox="0 0 32 32"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  className="motion-safe:animate-spin"
                >
                  <path
                    d="M16 4V8M16 24V28M8 16H4M28 16H24M22.364 22.364L19.536 19.536M22.364 9.636L19.536 12.464M9.636 22.364L12.464 19.536M9.636 9.636L12.464 12.464"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                </svg>
              ) : (
                <svg
                  width="32"
                  height="32"
                  viewBox="0 0 32 32"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path
                    d="M9 16L14 21L23 11"
                    stroke="currentColor"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
            </div>

            <div className="flex flex-col gap-2">
              <h1
                className="text-[clamp(2.125rem,4.6vw,3.25rem)] leading-tight font-extrabold tracking-tight text-balance focus:outline-none"
                ref={canUseSetup ? setupHeadingRef : undefined}
                tabIndex={canUseSetup ? -1 : undefined}
              >
                {isWaiting ? 'Waiting for your partner' : 'Your room is open'}
              </h1>
              <p className="text-[var(--text-secondary)]">
                {isWaiting
                  ? 'Share the room code to invite someone'
                  : onlineCount === 2
                    ? 'Both participants are online'
                    : 'The room stays open while they reconnect'}
              </p>
            </div>
          </div>
        )}

        <section
          aria-labelledby="room-participants-heading"
          className="flex w-full flex-col gap-3 rounded-booth-lg border border-line bg-surface p-4 shadow-booth-sm sm:p-6"
        >
          <div className="flex items-center justify-between gap-4">
            <h2
              id="room-participants-heading"
              className="text-sm font-semibold text-[var(--text-primary)]"
            >
              In this room
            </h2>
            <span
              className="text-xs text-[var(--text-secondary)] tabular-nums"
              aria-live="polite"
            >
              {presenceStatus === 'connected'
                ? `${onlineCount} online`
                : presenceStatus === 'connecting'
                  ? 'Connecting…'
                  : presenceStatus === 'reconnecting'
                    ? 'Reconnecting…'
                    : 'Presence unavailable'}
            </span>
          </div>

          <ul
            className="flex flex-wrap gap-2"
            aria-label="Room participants and their current activity"
            aria-live="polite"
          >
              {roomParticipants.map((onlineParticipant) => {
                const activityDetails = ACTIVITY_DETAILS[onlineParticipant.activity]

                return (
                  <li
                    key={onlineParticipant.key}
                    aria-label={`${onlineParticipant.displayName}${onlineParticipant.isHost ? ', host' : ''}${onlineParticipant.isCurrentUser ? ', you' : ''}: ${onlineParticipant.isOnline ? `online, ${activityDetails.label}` : 'offline'}`}
                    className="flex max-w-full min-w-0 items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] py-1.5 pr-3 pl-1.5"
                  >
                    <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--canvas)] text-xs font-semibold text-[var(--text-primary)]">
                      {onlineParticipant.key === 'participant-1' ? '1' : '2'}
                      <span
                        className={`absolute right-0 bottom-0 h-2.5 w-2.5 rounded-full border-2 border-[var(--surface)] ${onlineParticipant.isOnline ? 'bg-[var(--success)]' : 'bg-[var(--text-tertiary)]'}`}
                        aria-hidden="true"
                      />
                    </span>
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-sm text-[var(--text-primary)]">
                        {onlineParticipant.displayName}
                        {onlineParticipant.isCurrentUser && (
                          <span className="text-[var(--text-secondary)]"> (You)</span>
                        )}
                      </span>
                      {onlineParticipant.isHost && (
                        <span className="shrink-0 rounded-full bg-surface-pink px-2 py-0.5 text-[0.6875rem] font-bold text-pink-700">
                          Host
                        </span>
                      )}
                      <span
                        className="flex shrink-0 items-center gap-1 text-xs text-[var(--text-secondary)]"
                        aria-hidden="true"
                      >
                        {onlineParticipant.isOnline ? (
                          <>
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${activityDetails.indicatorClassName}`}
                            />
                            {activityDetails.label}
                          </>
                        ) : (
                          'Offline'
                        )}
                      </span>
                    </span>
                  </li>
                )
              })}
            </ul>

          {presenceStatus === 'connected' && participants.length === 0 && (
            <p className="text-sm text-[var(--text-secondary)]" aria-live="polite">
              Syncing participants…
            </p>
          )}

          {presenceStatus === 'error' && (
            <div
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3"
              role="status"
            >
              <p className="text-sm text-[var(--text-secondary)]">
                Live presence could not connect.
              </p>
              <button
                type="button"
                onClick={retryPresence}
                className="booth-focus min-h-11 cursor-pointer rounded-full border border-line-strong px-4 text-sm font-bold hover:border-pink-300 hover:bg-surface-pink"
              >
                Retry
              </button>
            </div>
          )}

          {isHost && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-3">
              <p className="min-w-0 flex-1 text-sm text-[var(--text-secondary)]">
                {isFinalized
                  ? 'The strip is locked. You can still end the room for everyone.'
                  : 'You created this room and can finalize the strip or end the room.'}
              </p>
              <button
                type="button"
                onClick={openEndRoomDialog}
                className="booth-focus min-h-11 cursor-pointer rounded-full border border-[var(--error)]/50 px-4 py-2 text-sm font-bold text-[#b42343] hover:bg-[var(--error)]/10"
              >
                End room
              </button>
            </div>
          )}
        </section>

        <SharedPhotoStrip
          latestPhotoSet={latestPhotoSet}
          isApplied={latestPhotoSet?.id === appliedPhotoSetId}
          hasCurrentPhotos={contextPhotos.length === 4}
          loadStatus={loadStatus}
          loadError={loadError}
          publicationStatus={publicationStatus}
          publicationError={publicationError}
          finalization={finalization}
          onOpen={handleOpenSharedStrip}
          onRetryLoad={() => void retryLoad()}
          onRetryPublication={handleRetryPublication}
        />

        {/* Room Code Display - Only show when camera view is active */}
        {!isFinalized && viewMode === 'camera' && (
          <div className="flex w-full flex-col items-center gap-3 rounded-booth-lg border border-line bg-surface p-4 shadow-booth-sm sm:p-6">
            <label htmlFor="room-code" className="text-sm font-bold text-ink-2">
              Room code
            </label>
            <div className="flex w-full flex-wrap items-center justify-center gap-2">
              <input
                id="room-code"
                type="text"
                value={code}
                size={code.length}
                readOnly
                onFocus={(event) => event.currentTarget.select()}
                className="booth-focus min-h-11 max-w-full rounded-md bg-transparent text-center font-mono text-xl font-bold tracking-wider select-text sm:text-4xl"
              />
              <button
                type="button"
                onClick={handleCopyCode}
                className="booth-focus min-h-11 shrink-0 cursor-pointer rounded-full border border-line-strong px-3 text-sm font-bold hover:border-pink-300 hover:bg-surface-pink"
              >
                Copy code
              </button>
            </div>
            <p aria-live="polite" aria-atomic="true" className="text-sm text-[var(--text-secondary)] text-center">
              {copyFeedback.message ? (
                <span key={copyFeedback.attempt}>{copyFeedback.message}</span>
              ) : isWaiting ? 'Share this code with a friend to start' : 'Ready to capture photos together'}
            </p>
            {hasHydrated && (
              <p className="text-sm text-[var(--text-secondary)] text-center">
                This room closes at{' '}
                <time dateTime={roomExpiresAt}>
                  {new Date(roomExpiresAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
                </time>
              </p>
            )}
          </div>
        )}
    </>
  )

  const wizard = (
    <WizardShell
      expiresAt={roomExpiresAt}
      currentStep={setupStep === 'ready' ? 'Shoot' : setupStep ? 'Frame' : currentStep}
      completedSteps={setupStep === 'ready' ? ['Frame'] : setupStep ? undefined : completedSteps}
      back={back}
    >
      {setupScreen ? (
        <section className={setupStyles.step} aria-labelledby="room-setup-title">
          <div className={setupStyles.intro}>
            <h1 id="room-setup-title" tabIndex={-1} ref={setupHeadingRef}>{setupScreen.title}</h1>
            <p>{setupScreen.subtitle}</p>
          </div>
          {setupStep === 'booth' && <BoothStep selected={setup.boothId} onSelect={(boothId) => updateSetup({ boothId })} />}
          {setupStep === 'invite' && (
            <InviteStep
              code={code}
              joined={isActive}
              autoAdvance={setup.stage === 'invite'}
              onContinue={continueAfterInvite}
              onEndRoom={isHost ? openEndRoomDialog : undefined}
            />
          )}
          {setupStep === 'size' && <SizeStep selected={setup.sizeId} onSelect={(sizeId) => updateSetup({ sizeId })} />}
          {setupStep === 'frame' && <FrameStep selected={setup.frameId} onSelect={(frameId) => updateSetup({ frameId })} />}
          {setupStep === 'ready' && (
            <ReadyStep
              camera={camera}
              webrtc={webrtc}
              localLabel={localCameraLabel}
              remoteLabel={remoteCameraLabel}
              roomActive={isActive}
              backgroundId={setup.backgroundId}
              filterId={setup.filterId}
              onBackgroundChange={(backgroundId) => updateSetup({ backgroundId })}
              onFilterChange={(filterId) => updateSetup({ filterId })}
              onContinue={() => updateSetup({ stage: setupScreen.next })}
            />
          )}
          {setupStep !== 'ready' && (setupStep !== 'invite' || isActive) && (
            <div className={setupStyles.nextBar}>
              <Button onClick={() => updateSetup({ stage: setupScreen.next })}>Next</Button>
            </div>
          )}
        </section>
      ) : (
        <>
        {!isSynchronizedShoot && roomDetails}

        {showCamera && (
          <div className="flex w-full min-w-0 flex-col gap-4">
            {isSynchronizedShoot && (
              <SynchronizedCaptureView
                roomCode={code}
                camera={camera}
                webrtc={webrtc}
                localLabel={localCameraLabel}
                remoteLabel={remoteCameraLabel}
                headingRef={setupHeadingRef}
                captureSignalVersion={captureSignalVersion}
                subscriptionVersion={subscriptionVersion}
                onCaptureActivityChange={setIsCapturing}
                onSessionCompleted={handleSynchronizedCompleted}
              />
            )}

            <div className={shootStyles.experience} role="group" aria-label="Capture experience">
              <button
                type="button"
                onClick={() => {
                  if (captureExperience !== 'synchronized') camera.stopCamera()
                  setCaptureExperience('synchronized')
                }}
                aria-pressed={captureExperience === 'synchronized'}
                className="booth-focus"
              >
                Together · 6 moments
              </button>
              <button
                type="button"
                onClick={() => {
                  if (captureExperience !== 'classic') camera.stopCamera()
                  setCaptureExperience('classic')
                }}
                aria-pressed={captureExperience === 'classic'}
                className="booth-focus"
              >
                Classic · 4 photos
              </button>
            </div>

            {!isSynchronizedShoot && (
              <div className="legacy-room w-full rounded-booth-lg p-3 sm:p-6">
                <CameraView
                  camera={camera}
                  webrtc={webrtc}
                  localLabel={localCameraLabel}
                  remoteLabel={remoteCameraLabel}
                  onReviewOpen={() => setViewMode('review')}
                  onPhotosReady={handlePhotosReady}
                  onCaptureActivityChange={setIsCapturing}
                />
              </div>
            )}
          </div>
        )}

        {isSynchronizedShoot && (
          <details className={shootStyles.roomDetails}>
            <summary>Room details</summary>
            <div className="mt-2 grid gap-4">{roomDetails}</div>
          </details>
        )}

        {/* Review Screen - 4 photos captured, ready to edit or retake */}
        {!isFinalized && viewMode === 'review' && (
          <div className="legacy-room w-full rounded-booth-lg p-3 sm:p-6">
            <CameraView
              camera={camera}
              webrtc={webrtc}
              localLabel={localCameraLabel}
              remoteLabel={remoteCameraLabel}
              onEditorOpen={() => setViewMode('editor')}
              onBackToCamera={handleBackToCamera}
              onPhotosReady={handlePhotosReady}
              onCaptureActivityChange={setIsCapturing}
            />
          </div>
        )}

        {/* Photo Strip Editor - Only shown when in editor mode */}
        {!isFinalized && viewMode === 'editor' && (
          <div className="legacy-room w-full rounded-booth-lg p-3 sm:p-6">
            <PhotoStripEditor
              onBack={handleBackToReview}
              isHost={isHost}
              canFinalize={canFinalize}
              finalizeDisabledReason={finalizeDisabledReason}
              onRequestFinalize={() => {
                setFinalizeError(null)
                setIsFinalizeDialogOpen(true)
              }}
            />
          </div>
        )}

        {isFinalized && !isFinalizedResultReady && loadStatus !== 'error' && (
          <section
            className="flex w-full flex-col items-center gap-4 border-y border-[var(--border)] py-8 text-center"
            aria-live="polite"
            aria-busy="true"
          >
            <svg
              viewBox="0 0 24 24"
              className="size-7 animate-spin text-[var(--primary)] motion-reduce:animate-none"
              fill="none"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2.5" opacity="0.25" />
              <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
            </svg>
            <div>
              <h2 className="font-semibold text-[var(--text-primary)]">Loading the finalized strip</h2>
              <p className="mt-1 text-sm text-[var(--text-secondary)]">
                Fetching the exact photos and settings chosen by the host.
              </p>
            </div>
          </section>
        )}

        {isFinalized && isFinalizedResultReady && (
          <div className="legacy-room w-full rounded-booth-lg p-3 sm:p-6">
            <PhotoStripEditor
              onBack={() => undefined}
              readOnly
              finalizedReady
              isHost={isHost}
            />
          </div>
        )}

        {/* Waiting State Indicator - Only show when camera view is active */}
        {isWaiting && !isFinalized && viewMode === 'camera' && (
          <div className="w-full rounded-booth-lg border border-line bg-surface p-4">
            <p className="text-sm text-[var(--text-secondary)] text-center">
              <span className="font-semibold text-[var(--text-primary)]">
                Waiting…
              </span>{' '}
              The session will start when a second participant joins
            </p>
          </div>
        )}

        {isFinalizeDialogOpen && (
          <dialog
            ref={finalizeDialogRef}
            aria-labelledby="finalize-strip-title"
            aria-describedby="finalize-strip-description"
            onCancel={(event) => {
              event.preventDefault()
              if (!isFinalizing) setIsFinalizeDialogOpen(false)
            }}
            onClick={(event) => {
              if (event.target === event.currentTarget && !isFinalizing) {
                setIsFinalizeDialogOpen(false)
              }
            }}
            className="legacy-room m-auto w-[min(28rem,calc(100vw-2rem))] rounded-xl border border-[var(--border-active)] bg-[var(--surface)] p-0 text-[var(--text-primary)] shadow-[0_24px_80px_rgba(0,0,0,0.55)] backdrop:bg-black/80 backdrop:backdrop-blur-sm"
          >
            <div className="flex flex-col gap-6 p-6" aria-busy={isFinalizing}>
              <div className="flex items-start gap-4">
                <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[var(--success)]/10 text-[var(--success)]">
                  <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true">
                    <path d="M6 11.5L9.25 14.75L16.25 7.75" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
                <div className="min-w-0">
                  <h2 id="finalize-strip-title" className="text-xl font-semibold">
                    Finalize this strip?
                  </h2>
                  <p id="finalize-strip-description" className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                    Everyone will receive these exact photos and edits. Finalizing locks the shared strip, so it can’t be retaken, replaced, or edited afterward.
                  </p>
                </div>
              </div>

              {finalizeError && (
                <p
                  className="rounded-lg border border-[var(--error)]/40 bg-[var(--error)]/10 px-4 py-3 text-sm leading-relaxed text-[var(--text-primary)]"
                  role="alert"
                >
                  {finalizeError}
                </p>
              )}

              <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setIsFinalizeDialogOpen(false)}
                  disabled={isFinalizing}
                  className="min-h-11 rounded-lg border border-[var(--border-active)] px-5 py-2.5 font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--canvas)] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
                >
                  Keep Editing
                </button>
                <button
                  type="button"
                  onClick={() => void handleFinalizeStrip()}
                  disabled={isFinalizing}
                  className="min-h-11 rounded-lg bg-gradient-to-br from-[var(--primary)] to-[var(--secondary)] px-5 py-2.5 font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
                >
                  {isFinalizing ? 'Finalizing…' : 'Finalize for Everyone'}
                </button>
              </div>
            </div>
          </dialog>
        )}
        </>
      )}

        {isEndDialogOpen && (
          <dialog
            ref={endDialogRef}
            aria-labelledby="end-room-title"
            aria-describedby="end-room-description"
            onCancel={(event) => {
              event.preventDefault()
              if (!isEndingRoom) setIsEndDialogOpen(false)
            }}
            onClick={(event) => {
              if (event.target === event.currentTarget && !isEndingRoom) {
                setIsEndDialogOpen(false)
              }
            }}
            className={`m-auto w-[min(28rem,calc(100vw-2rem))] border p-0 ${isSynchronizedShoot
              ? `${shootStyles.endRoomDialog} rounded-booth-xl border-line bg-surface text-ink shadow-booth-lg backdrop:bg-ink/45`
              : 'legacy-room rounded-xl border-[var(--border-active)] bg-[var(--surface)] text-[var(--text-primary)] shadow-[0_24px_80px_rgba(0,0,0,0.55)] backdrop:bg-black/80 backdrop:backdrop-blur-sm'}`}
          >
            <div className="flex flex-col gap-6 p-6" aria-busy={isEndingRoom}>
              <div className="flex items-start gap-4">
                <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[var(--error)]/10 text-[var(--error)]">
                  <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true">
                    <path d="M6 6L16 16M16 6L6 16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                  </svg>
                </div>
                <div className="min-w-0">
                  <h2 id="end-room-title" className="text-xl font-semibold">
                    End this room?
                  </h2>
                  <p id="end-room-description" className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                    This ends the session for everyone. No one will be able to capture, upload, retake, or edit photos in this room.
                  </p>
                </div>
              </div>

              {endRoomError && (
                <p
                  className="rounded-lg border border-[var(--error)]/40 bg-[var(--error)]/10 px-4 py-3 text-sm leading-relaxed text-[var(--text-primary)]"
                  role="alert"
                >
                  {endRoomError}
                </p>
              )}

              <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setIsEndDialogOpen(false)}
                  disabled={isEndingRoom}
                  className="min-h-11 rounded-lg border border-[var(--border-active)] px-5 py-2.5 font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--canvas)] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
                >
                  Keep room open
                </button>
                <button
                  type="button"
                  onClick={() => void handleEndRoom()}
                  disabled={isEndingRoom}
                  className="min-h-11 rounded-lg bg-[var(--error)] px-5 py-2.5 font-semibold text-[#210406] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--error)]"
                >
                  {isEndingRoom ? 'Ending room…' : 'End room for everyone'}
                </button>
              </div>
            </div>
          </dialog>
        )}
    </WizardShell>
  )

  return (
    <div className={shootStyles.roomShell} data-shoot={isSynchronizedShoot} data-capturing={isSynchronizedShoot && isCapturing}>
      {wizard}
    </div>
  )
}
