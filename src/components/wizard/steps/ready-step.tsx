'use client'

import { useId, useState, type KeyboardEvent } from 'react'
import { DualCameraStage } from '@/components/camera/dual-camera-stage'
import { Button } from '@/components/ui/button'
import type { UseCameraReturn } from '@/hooks/use-camera'
import type { UseRoomWebRtcReturn } from '@/hooks/use-room-webrtc'
import { CAPTURE_COUNTDOWN_MS, CAPTURE_MOMENT_COUNT } from '@/lib/capture-session'
import { BACKGROUND_IDS, FILTER_IDS, type BackgroundId, type FilterId } from '@/lib/room-setup'
import cards from './setup-steps.module.css'
import styles from './ready-step.module.css'

const tabs = [
  { id: 'background', label: 'Background' },
  { id: 'filter', label: 'Face filter' },
] as const

interface ReadyStepProps {
  camera: UseCameraReturn
  webrtc: UseRoomWebRtcReturn
  localLabel: string
  remoteLabel: string
  roomActive: boolean
  backgroundId: BackgroundId
  filterId: FilterId
  onBackgroundChange: (id: BackgroundId) => void
  onFilterChange: (id: FilterId) => void
  onContinue: () => void
}

export function ReadyStep({
  camera, webrtc, localLabel, remoteLabel, roomActive,
  backgroundId, filterId, onBackgroundChange, onFilterChange, onContinue,
}: ReadyStepProps) {
  const id = useId()
  const [activeTab, setActiveTab] = useState<(typeof tabs)[number]['id']>('background')
  const cameraActive = camera.status === 'active'
  const requesting = camera.status === 'requesting'
  const paired = webrtc.status === 'connected' && webrtc.remoteStream !== null
  const connectionError = cameraActive && webrtc.error?.code !== 'access_lost' ? webrtc.error : null
  const cameraErrorId = `${id}-camera-error`
  const partnerStatusId = `${id}-partner-status`

  function handleTabKey(event: KeyboardEvent<HTMLDivElement>) {
    let nextIndex: number
    switch (event.key) {
      case 'Home': nextIndex = 0; break
      case 'End': nextIndex = 1; break
      case 'ArrowLeft':
      case 'ArrowRight': nextIndex = activeTab === 'background' ? 1 : 0; break
      default: return
    }
    event.preventDefault()
    setActiveTab(tabs[nextIndex].id)
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[nextIndex]?.focus()
  }

  return (
    <div className={styles.layout}>
      <div className={styles.preview}>
        <div className={styles.cameraStage} data-background={backgroundId} data-filter={filterId} data-paired={paired}>
          <DualCameraStage
            variant="paired"
            localVideoRef={camera.videoRef}
            remoteStream={webrtc.remoteStream}
            connectionStatus={webrtc.status}
            connectionError={webrtc.error}
            localLabel={localLabel}
            remoteLabel={remoteLabel}
          >
            {!cameraActive && (
              <div className={styles.cameraPrompt}>
                <svg viewBox="0 0 32 32" width="44" height="44" fill="none" aria-hidden="true" className={styles.cameraIcon}>
                  <path d="m6 9 3-4h6l3 4h7a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V12a3 3 0 0 1 2-3Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
                  <circle cx="16" cy="17.5" r="4.5" stroke="currentColor" strokeWidth="1.5" />
                </svg>
                <Button
                  variant="secondary"
                  className={styles.shareCamera}
                  onClick={() => void camera.startCamera()}
                  disabled={requesting}
                  aria-describedby={camera.error ? cameraErrorId : undefined}
                >
                  {requesting ? 'Opening camera…' : camera.error ? 'Try again' : 'Share camera'}
                </Button>
                <p className={styles.cameraHint} role="status">
                  {requesting ? 'Allow access in your browser.' : 'Video only. Your microphone stays off.'}
                </p>
              </div>
            )}
            <p id={partnerStatusId} className={styles.partnerNotice} role="status">
              {paired ? <span className="sr-only">Partner camera connected.</span> : 'Waiting for partner…'}
            </p>
          </DualCameraStage>
        </div>
        {camera.error && <p id={cameraErrorId} className={styles.error} role="alert">{camera.error.message}</p>}
        {connectionError && (
          <div className={styles.error}>
            <p role="status">{connectionError.message}</p>
            {connectionError.code !== 'unsupported' && (
              <button type="button" className={`booth-focus ${styles.cameraAction}`} onClick={webrtc.reconnect}>
                {connectionError.code === 'another_tab' ? 'Use this tab' : 'Reconnect cameras'}
              </button>
            )}
          </div>
        )}
        <div className={styles.captureHeader}>
          <h2 id={`${id}-capture-order`}>Capture order</h2>
          <div className={styles.cameraControls}>
            <span role="status">{cameraActive ? 'Camera on' : ''}</span>
            {cameraActive && (
              <button type="button" className={`booth-focus ${styles.cameraAction}`} onClick={camera.stopCamera}>
                Stop sharing
              </button>
            )}
          </div>
        </div>
        <ol className={styles.slots} role="list" aria-labelledby={`${id}-capture-order`}>
          {Array.from({ length: CAPTURE_MOMENT_COUNT }, (_, index) => (
            <li key={index + 1}>
              <span className="sr-only">Moment </span>{index + 1}<span className="sr-only">, empty</span>
            </li>
          ))}
        </ol>
      </div>

      <div className={styles.panel}>
        <div className={styles.tabs} role="tablist" aria-label="Camera preview options" onKeyDown={handleTabKey}>
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className="booth-focus"
              role="tab"
              id={`${id}-${tab.id}-tab`}
              aria-controls={`${id}-${tab.id}-panel`}
              aria-selected={activeTab === tab.id}
              tabIndex={activeTab === tab.id ? 0 : -1}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div role="tabpanel" id={`${id}-background-panel`} aria-labelledby={`${id}-background-tab`} hidden={activeTab !== 'background'}>
          <p className={styles.help}>Add a colour around your camera preview.</p>
          <fieldset className={styles.backgrounds}>
            <legend className="sr-only">Background colour</legend>
            {BACKGROUND_IDS.map((background) => (
              <label key={background} className={`${cards.option} ${styles.choice}`}>
                <input
                  className="sr-only"
                  type="radio"
                  name="camera-background"
                  value={background}
                  checked={backgroundId === background}
                  onChange={() => onBackgroundChange(background)}
                />
                <span className={styles.swatch} data-background={background} aria-hidden="true" />
                {background}
              </label>
            ))}
          </fieldset>
        </div>

        <div role="tabpanel" id={`${id}-filter-panel`} aria-labelledby={`${id}-filter-tab`} hidden={activeTab !== 'filter'}>
          <p className={styles.help}>Try a filter on your preview. Your photos stay unchanged.</p>
          <fieldset className={styles.filters}>
            <legend className="sr-only">Face filter</legend>
            {FILTER_IDS.map((filter) => (
              <label key={filter} className={`${cards.option} ${styles.choice}`}>
                <input
                  className="sr-only"
                  type="radio"
                  name="camera-filter"
                  value={filter}
                  checked={filterId === filter}
                  onChange={() => onFilterChange(filter)}
                />
                {filter}
              </label>
            ))}
          </fieldset>
        </div>

        <div className={styles.toolbar}>
          <span><span className="font-extrabold">{CAPTURE_COUNTDOWN_MS / 1000}s</span> countdown</span>
          <button type="button" disabled>Song <span>Soon</span></button>
        </div>
      </div>

      <div className={`${cards.nextBar} ${styles.continueBar}`}>
        <Button onClick={onContinue} disabled={!roomActive} aria-describedby={roomActive ? undefined : partnerStatusId}>
          I&apos;m ready
        </Button>
      </div>
    </div>
  )
}
