import Link from 'next/link'
import styles from './capture-gallery.module.css'

/** Can render on the server without mounting either camera owner or transport. */
export function CaptureGalleryResume({ code, expiresAt, ended = false }: {
  code: string
  expiresAt: string
  ended?: boolean
}) {
  return (
    <section className={styles.resume} aria-labelledby="capture-gallery-resume-title">
      <h1 id="capture-gallery-resume-title">Six moments, one shared session</h1>
      <p>Your twelve photos are ready to revisit. Your camera and live partner connection are not needed.</p>
      <p>
        {ended ? 'The room has ended. Completed photos remain view-only' : 'Both of you can return here'} until{' '}
        <time dateTime={expiresAt}>{new Date(expiresAt).toISOString().slice(11, 16)} UTC</time>, the original room deadline.
      </p>
      <div className={styles.resumeActions}>
        <Link href={`/room/${encodeURIComponent(code)}/gallery`} prefetch={false} className="booth-button">
          View our photos
        </Link>
        {!ended && (
          <Link href={`/room/${encodeURIComponent(code)}?experience=classic`} prefetch={false} className="booth-button" data-variant="secondary">
            Open classic four-photo booth
          </Link>
        )}
      </div>
    </section>
  )
}
