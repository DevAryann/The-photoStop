'use client'

import Link from 'next/link'
import styles from './wizard-shell.module.css'

export type BackPillProps = { label?: string } & (
  | { href: string; confirmMessage?: string; onBack?: never }
  | { onBack: () => void; href?: never; confirmMessage?: never }
)

export function BackPill({ href, label = 'Back', confirmMessage, onBack }: BackPillProps) {
  const className = `${styles.pill} ${styles.back} booth-focus`
  const content = (
    <>
      <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path d="m12 4.5-5.5 5.5 5.5 5.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      Back
    </>
  )

  if (href === undefined) {
    return <button type="button" onClick={onBack} className={className} aria-label={label}>{content}</button>
  }

  return (
    <Link
      href={href}
      className={className}
      aria-label={label}
      onNavigate={(event) => {
        if (confirmMessage && !window.confirm(confirmMessage)) event.preventDefault()
      }}
    >
      {content}
    </Link>
  )
}
