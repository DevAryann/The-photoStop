import { useId, useRef } from 'react'
import { useCaptureComposition } from '@/hooks/use-capture-composition'
import {
  FINALIZED_BACKGROUND_COLORS,
  FINALIZED_CAPTION_MAX_LENGTH,
  FINALIZED_PHOTO_FILTERS,
  FINALIZED_STRIP_STYLES,
  type PhotoFilter,
  type PhotoStripStyle,
} from '@/lib/photo-strip-finalization'
import { CompositionStripPreview, type CompositionStripPreviewProps } from './composition-strip-preview'
import styles from './composition-draft.module.css'

const BACKGROUND_LABELS: Record<(typeof FINALIZED_BACKGROUND_COLORS)[number], string> = {
  '#ffffff': 'White', '#000000': 'Black', '#faf8f3': 'Cream', '#d4f1f0': 'Mint', '#fde8e8': 'Rose',
}
const STRIP_LABELS: Record<PhotoStripStyle, string> = { plain: 'Clean', polaroid: 'Polaroid', retro: 'Retro' }
const FILTER_LABELS: Record<PhotoFilter, string> = { original: 'Original', vintage: 'Vintage', grayscale: 'Grayscale', warm: 'Warm' }

const DRAFT_NOTICES: Partial<Record<ReturnType<typeof useCaptureComposition>['status'], string>> = {
  conflict: 'The shared draft changed. Your changes weren’t saved. Loading the latest draft will replace your edits.',
  room_access_denied: 'Room access is no longer available.',
  composition_locked: 'The shared draft is locked and read-only.',
  composition_not_ready: 'The shared draft is read-only for this capture session.',
  session_changed: 'The capture session changed. Reopen the gallery to load its draft.',
  unavailable: 'The shared draft is unavailable. Refresh the gallery to load it again.',
  expired: 'The room has expired. The shared draft is no longer available.',
}

type CompositionDraftProps = Parameters<typeof useCaptureComposition>[0] & {
  preview: Omit<CompositionStripPreviewProps, 'config' | 'nowMs'>
}

export function CompositionDraft(props: CompositionDraftProps) {
  const draft = useCaptureComposition(props)
  const { config, status } = draft
  const id = useId()
  const feedbackRef = useRef<HTMLDivElement>(null)
  const titleId = `${id}-title`
  const captionHintId = `${id}-caption-hint`
  const captionErrorId = `${id}-caption-error`
  const settingsErrorId = status === 'invalid_render_config' && draft.canEdit ? `${id}-settings-error` : undefined
  const statusLabel = status === 'loading' ? 'Loading draft…'
    : status === 'saving' ? 'Saving…'
    : status === 'conflict' ? 'Conflict'
    : config ? (draft.saved ? 'Saved' : 'Not saved') : null
  const notice = DRAFT_NOTICES[status] ?? (
    props.roomState !== 'active' && config ? 'The shared draft is read-only because the room is no longer active.'
      : status === 'retryable' ? (config ? 'Couldn’t confirm your save. Your edits are still here. Try saving again.' : 'Couldn’t load the shared draft. Try again.')
      : null
  )

  return <section className={config ? `${styles.panel} ${styles.panelWithPreview}` : styles.panel} aria-labelledby={titleId}>
    <header className={styles.heading}>
      <h2 id={titleId}>Shared strip draft</h2>
      <p>Save your strip settings to share them with your partner.</p>
    </header>
    <form onSubmit={(event) => { event.preventDefault(); void draft.save() }}>
      {config && <fieldset className={styles.fields} disabled={!draft.canEdit} aria-labelledby={titleId} aria-invalid={settingsErrorId ? true : undefined}>
        <div className={styles.presets}>
          <label className={styles.field}>
            Background color
            <select value={config.backgroundColor} aria-describedby={settingsErrorId} onChange={(event) => draft.edit('backgroundColor', event.target.value)}>
              {FINALIZED_BACKGROUND_COLORS.map((color) => <option key={color} value={color}>{BACKGROUND_LABELS[color]}</option>)}
            </select>
          </label>
          <label className={styles.field}>
            Strip style
            <select value={config.stripStyle} aria-describedby={settingsErrorId} onChange={(event) => draft.edit('stripStyle', event.target.value as PhotoStripStyle)}>
              {FINALIZED_STRIP_STYLES.map((style) => <option key={style} value={style}>{STRIP_LABELS[style]}</option>)}
            </select>
          </label>
          <label className={styles.field}>
            Photo filter
            <select value={config.photoFilter} aria-describedby={settingsErrorId} onChange={(event) => draft.edit('photoFilter', event.target.value as PhotoFilter)}>
              {FINALIZED_PHOTO_FILTERS.map((filter) => <option key={filter} value={filter}>{FILTER_LABELS[filter]}</option>)}
            </select>
          </label>
        </div>
        <div className={styles.field}>
          <label htmlFor={`${id}-caption`}>Caption</label>
          <textarea
            id={`${id}-caption`}
            rows={2}
            maxLength={FINALIZED_CAPTION_MAX_LENGTH}
            value={config.caption}
            aria-invalid={draft.captionError ? true : undefined}
            aria-describedby={[captionHintId, draft.captionError && captionErrorId, settingsErrorId].filter(Boolean).join(' ')}
            onChange={(event) => draft.edit('caption', event.target.value)}
          />
          <p className={styles.hint} id={captionHintId}>Optional · Up to {FINALIZED_CAPTION_MAX_LENGTH} characters</p>
          {draft.captionError && <p className={styles.fieldError} id={captionErrorId} role="alert">{draft.captionError}</p>}
        </div>
        {settingsErrorId && <p className={styles.fieldError} id={settingsErrorId} role="alert">
          These settings weren’t accepted. Check the selections and caption, then try saving again.
        </p>}
      </fieldset>}
      <div className={styles.actions}>
        <div className={styles.feedback} aria-live="polite" aria-atomic="true" ref={feedbackRef} tabIndex={-1}>
          {statusLabel && <strong>{statusLabel}</strong>}
          {notice && <p>{notice}</p>}
        </div>
        {draft.retryLoad && <button type="button" className={styles.secondary} onClick={() => {
          feedbackRef.current?.focus({ preventScroll: true })
          void draft.retryLoad?.()
        }}>Retry draft</button>}
        {draft.loadLatest && <button type="button" className={styles.secondary} onClick={() => {
          feedbackRef.current?.focus({ preventScroll: true })
          draft.loadLatest?.()
        }}>Load latest draft</button>}
        {config && <button type="submit" className={styles.save} disabled={!draft.canSave}>Save</button>}
      </div>
    </form>
    {config && <CompositionStripPreview {...props.preview} config={config} nowMs={props.nowMs} />}
  </section>
}
