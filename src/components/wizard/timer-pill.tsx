'use client'

import { useSyncExternalStore } from 'react'
import styles from './wizard-shell.module.css'

function subscribeToClock(onChange: () => void) {
  const interval = window.setInterval(onChange, 1000)
  window.addEventListener('pageshow', onChange)
  document.addEventListener('visibilitychange', onChange)
  return () => {
    window.clearInterval(interval)
    window.removeEventListener('pageshow', onChange)
    document.removeEventListener('visibilitychange', onChange)
  }
}

function getServerSnapshot() {
  return null
}

export function TimerPill({ expiresAt }: { expiresAt: string }) {
  const deadline = Date.parse(expiresAt)
  const seconds = useSyncExternalStore(subscribeToClock, () => {
    if (!Number.isFinite(deadline)) return null
    return Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
  }, getServerSnapshot)
  const timeLeft = seconds === null
    ? '--:--'
    : `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`

  return (
    <div className={`${styles.pill} ${styles.timer}`} role="timer" aria-label="Time left in room">
      <svg width="17" height="17" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <circle cx="10" cy="10" r="7" stroke="currentColor" strokeWidth="1.5" />
        <path d="M10 6v4l2.5 1.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span>{timeLeft}</span>
    </div>
  )
}
