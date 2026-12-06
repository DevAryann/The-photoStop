'use client'

import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Button } from '@/components/ui/button'
import styles from './invite-step.module.css'

export function InviteStep({ code, joined, autoAdvance, onContinue, onEndRoom }: {
  code: string
  joined: boolean
  autoAdvance: boolean
  onContinue: () => void
  onEndRoom?: () => void
}) {
  const codeRef = useRef<HTMLElement>(null)
  const [feedback, setFeedback] = useState('')

  useEffect(() => {
    if (!joined || !autoAdvance) return
    const timer = window.setTimeout(onContinue, 1200)
    return () => window.clearTimeout(timer)
  }, [joined, autoAdvance, onContinue])

  function inviteLink() {
    return new URL(`/room/${encodeURIComponent(code)}`, window.location.origin).href
  }

  async function copy(value: string, confirmation: string) {
    try {
      await navigator.clipboard.writeText(value)
      setFeedback(confirmation)
    } catch {
      const selection = window.getSelection()
      if (selection && codeRef.current) {
        const range = document.createRange()
        range.selectNodeContents(codeRef.current)
        selection.removeAllRanges()
        selection.addRange(range)
      }
      setFeedback('Couldn’t copy automatically. Select and copy the room code above.')
    }
  }

  async function share() {
    const url = inviteLink()
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Photobooth', text: `Join me with room code ${code}.`, url })
        return
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return
      }
    }
    await copy(url, 'Invite link copied.')
  }

  return (
    <div className={styles.card}>
      <span className="sr-only">Room code: {code}</span>
      <code className={styles.code} aria-hidden="true" ref={codeRef}
        style={{ '--tile-count': code.length - 1 } as CSSProperties}>
        {Array.from(code, (character, index) => (
          <span key={index} className={character === '-' ? styles.separator : styles.tile}>
            {character}
          </span>
        ))}
      </code>
      <div className={styles.actions}>
        <Button className={styles.action} variant="secondary" onClick={() => void copy(inviteLink(), 'Invite link copied.')}>
          Copy link
        </Button>
        <Button className={styles.action} variant="secondary" onClick={() => void share()}>Share</Button>
      </div>
      <p className={styles.waiting} role="status" aria-atomic="true">
        {joined ? (
          <>
            <svg className={styles.joined} aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="none">
              <path d="m4.5 9 3 3 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Partner joined
          </>
        ) : <><span className={styles.spinner} aria-hidden="true" />Waiting for your partner…</>}
      </p>
      <div className={styles.utilities}>
        <button type="button" className="booth-focus" onClick={() => void copy(code, 'Room code copied.')}>
          Copy code
        </button>
        {onEndRoom && <button type="button" className="booth-focus" onClick={onEndRoom}>End room</button>}
      </div>
      <p className={styles.feedback} role="status">
        {feedback || 'First time joining? Use the code on the home page.'}
      </p>
    </div>
  )
}

export function JoinInviteButton({ code }: { code: string }) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function join() {
    setPending(true)
    setError('')

    try {
      const response = await fetch('/api/rooms/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomCode: code }),
      })
      if (response.ok) {
        // Re-request the room so the server can authorize the new cookie.
        window.location.reload()
        return
      }
      setError(response.status === 404
        ? 'This invite may have expired or the room may be full.'
        : 'Couldn’t join the room. Try again.')
    } catch {
      setError('Couldn’t join the room. Try again.')
    }
    setPending(false)
  }

  return (
    <div className="grid w-full gap-2">
      <Button disabled={pending} onClick={() => void join()}>{pending ? 'Joining…' : 'Join room'}</Button>
      {error && <p className="text-ink-2" role="alert">{error}</p>}
    </div>
  )
}
