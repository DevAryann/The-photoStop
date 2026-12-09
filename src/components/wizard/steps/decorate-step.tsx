import Link from 'next/link'
import { useRef, useState, type KeyboardEvent } from 'react'
import { CompositionStripPreview, STRIP_STICKER_ANCHORS, type CompositionStripPreviewProps } from '@/components/gallery/composition-strip-preview'
import { useCaptureComposition } from '@/hooks/use-capture-composition'
import { CAPTURE_COMPOSITION_SLOT_COUNT } from '@/lib/capture-composition'
import { resolveCaptureCompositionSetup } from '@/lib/capture-composition-client'
import type { CaptureGallerySnapshot } from '@/lib/capture-gallery'
import { FINALIZED_CAPTION_MAX_LENGTH, FINALIZED_STICKER_EMOJIS, MAX_FINALIZED_STICKERS } from '@/lib/photo-strip-finalization'
import { WizardShell } from '../wizard-shell'
import stepStyles from './style-step.module.css'
import styles from './decorate-step.module.css'

type DecorateStepProps = Pick<Parameters<typeof useCaptureComposition>[0], 'roomCode' | 'nowMs' | 'getServerNow' | 'onAccessLost'>
  & Pick<CompositionStripPreviewProps, 'entries' | 'onRetryPhoto' | 'onImageFailed'> & {
    gallery: CaptureGallerySnapshot
    onStripVisible: CompositionStripPreviewProps['onVisible']
  }

const COMPLETED_STEPS = ['Frame', 'Shoot', 'Pick'] as const
const TABS = ['Stickers', 'Draw', 'Text'] as const
type EditorTab = 'Stickers' | 'Text'
type StickerEmoji = (typeof FINALIZED_STICKER_EMOJIS)[number]
const STICKER_NAMES = { '❤️': 'Heart', '⭐': 'Star', '✨': 'Sparkle', '🌸': 'Flower', '😊': 'Smiley' } satisfies Record<StickerEmoji, string>
const DRAFT_NOTICES: Partial<Record<ReturnType<typeof useCaptureComposition>['status'], string>> = {
  conflict: 'Load the latest strip to replace your unsaved edits.',
  composition_locked: 'This strip is read-only.',
  composition_not_ready: 'The shared strip is read-only for this session.',
  session_changed: 'The capture session changed. Reopen the gallery to see its strip.',
  invalid_render_config: 'These decorations couldn’t be saved. Check your caption and try again.',
  unavailable: 'The shared strip couldn’t be loaded. Refresh the page to try again.',
}

function onStickerGridKeyDown(event: KeyboardEvent<HTMLUListElement>) {
  const { target, currentTarget: grid, key } = event
  if (!(target instanceof HTMLButtonElement) || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(key)) return

  const tiles = [...grid.querySelectorAll<HTMLButtonElement>('button:enabled')]
  const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length
  const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }
  event.preventDefault()
  tiles[tiles.indexOf(target) + offset[key as keyof typeof offset]]?.focus()
}

export function DecorateStep({
  roomCode, gallery, nowMs, getServerNow, onAccessLost, entries, onStripVisible, onRetryPhoto, onImageFailed,
}: DecorateStepProps) {
  const { photos, participants, participantPosition, sessionId, roomState, expiresAt } = gallery
  const draft = useCaptureComposition({ roomCode, sessionId, roomState, expiresAt, nowMs, getServerNow, onAccessLost,
    watchForLock: !gallery.isHost })
  const { config, savedConfig, status, saved, captionError } = draft
  const [tab, setTab] = useState<EditorTab>('Stickers')
  const stickerGridRef = useRef<HTMLUListElement>(null)
  const feedbackRef = useRef<HTMLDivElement>(null)

  // A revision-zero draft has suggested photos, so leave it for the Pick step to save.
  const previewConfig = savedConfig && config?.selectedPhotos.length === CAPTURE_COMPOSITION_SLOT_COUNT
    ? { ...config, ...resolveCaptureCompositionSetup(config, roomCode) } : null
  const canEdit = previewConfig !== null && draft.canEdit
  const canSave = canEdit && draft.canSave
  const stickers = previewConfig?.stickers ?? []
  const caption = previewConfig?.caption ?? ''
  const nextSlot = STRIP_STICKER_ANCHORS.findIndex((_, slot) => !stickers.some((sticker) => sticker.slot === slot))
  const isFull = nextSlot < 0

  function onTabKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    let next: EditorTab
    switch (event.key) {
      case 'Home': next = 'Stickers'; break
      case 'End': next = 'Text'; break
      case 'ArrowLeft':
      case 'ArrowRight': next = tab === 'Stickers' ? 'Text' : 'Stickers'; break
      default: return
    }
    event.preventDefault()
    setTab(next)
    event.currentTarget.querySelector<HTMLButtonElement>(`#decorate-${next.toLowerCase()}-tab`)?.focus()
  }

  function addSticker(emoji: StickerEmoji) {
    if (!canEdit || isFull) return
    draft.edit('stickers', [...stickers, { id: crypto.randomUUID(), emoji, slot: nextSlot }])
  }

  const saveLabel = status === 'loading' ? 'Loading shared strip…'
    : status === 'saving' ? 'Saving…' : previewConfig ? (saved ? 'Saved' : 'Not saved') : null
  const notice = DRAFT_NOTICES[status] ?? (roomState !== 'active' && previewConfig ? 'The room has ended. You can still view the strip.'
    : status === 'retryable' ? (config ? 'Couldn’t confirm the save. Your decorations are still here. Try saving again.'
      : 'Couldn’t load the shared strip.') : null)
  const needsPicks = status === 'ready' && !previewConfig
  const locked = status === 'composition_locked'
  const canFinish = status === 'ready' && previewConfig !== null && saved

  return <WizardShell currentStep="Style" completedSteps={COMPLETED_STEPS} expiresAt={expiresAt}
    back={{ href: `/room/${encodeURIComponent(roomCode)}/gallery?step=style`, label: 'Back to filters',
      confirmMessage: previewConfig && !saved ? 'Leave without saving these decorations?' : undefined }}>
    <section className={stepStyles.step} aria-labelledby="decorate-title">
      <header className={stepStyles.heading}>
        <h1 id="decorate-title">Decorate</h1>
        <p>Make the strip yours with stickers and a caption.</p>
      </header>
      <form className={stepStyles.layout} onSubmit={(event) => {
        event.preventDefault()
        if (!canSave) return
        feedbackRef.current?.focus({ preventScroll: true })
        void draft.save()
      }}>
        <aside className={`${stepStyles.preview} ${styles.preview}`} aria-labelledby="decorate-preview-title">
          <div>
            <h2 id="decorate-preview-title">Strip preview</h2>
            {needsPicks ? <p role="status">{roomState === 'active' ? 'Save four photos in Pick before decorating.'
              : 'There’s no saved strip for this room.'}</p> : <p>See your changes as you make them.</p>}
          </div>
          <div className={styles.print}>
            <CompositionStripPreview decorating config={previewConfig} photos={photos} participants={participants}
              participantPosition={participantPosition} entries={entries} nowMs={nowMs}
              onVisible={onStripVisible} onRetryPhoto={onRetryPhoto} onImageFailed={onImageFailed} />
          </div>
        </aside>

        <div className={`${stepStyles.choices} ${styles.controls}`}>
          <div className={styles.tabs} role="tablist" aria-label="Decoration options" onKeyDown={onTabKeyDown}>
            {TABS.map((label) => {
              const tabId = `decorate-${label.toLowerCase()}`
              const selected = tab === label
              return <button key={label} type="button" role="tab" id={`${tabId}-tab`} className="booth-focus"
                aria-selected={selected} aria-controls={label !== 'Draw' ? `${tabId}-panel` : undefined}
                tabIndex={selected ? 0 : -1} disabled={label === 'Draw'}
                onClick={() => { if (label !== 'Draw') setTab(label) }}>
                {label}{label === 'Draw' && <span>Soon</span>}
              </button>
            })}
          </div>

          <div id="decorate-stickers-panel" role="tabpanel" aria-labelledby="decorate-stickers-tab" hidden={tab !== 'Stickers'}>
            <p className={styles.hint} id="decorate-sticker-hint">{isFull ? 'All spots are filled. Remove a sticker to add another.'
              : 'Tap a sticker to fill the next open spot.'}</p>
            <ul className={styles.grid} ref={stickerGridRef} role="list" aria-label="Sticker pack"
              aria-describedby="decorate-sticker-hint" onKeyDown={onStickerGridKeyDown}>
              {FINALIZED_STICKER_EMOJIS.map((emoji) => <li key={emoji}>
                <button type="button" className={`${styles.sticker} booth-focus`} aria-label={`Add ${STICKER_NAMES[emoji]} sticker`}
                  disabled={!canEdit} aria-disabled={canEdit && isFull ? true : undefined} onClick={() => addSticker(emoji)}>
                  <span aria-hidden="true">{emoji}</span>
                </button>
              </li>)}
            </ul>

            <div className={styles.placed}>
              <div className={styles.row}>
                <h2 id="decorate-placed-title">Stickers on strip</h2>
                <p className={styles.count} aria-live="polite">{stickers.length} of {MAX_FINALIZED_STICKERS}</p>
              </div>
              {stickers.length === 0 ? <p className={styles.hint}>No stickers yet.</p>
                : <ul className={styles.placedList} role="list" aria-labelledby="decorate-placed-title">
                  {stickers.map(({ id, emoji, slot }) => <li key={id}>
                    <button type="button" className={`${styles.remove} booth-focus`} disabled={!canEdit}
                      aria-label={`Remove ${STICKER_NAMES[emoji as StickerEmoji]} sticker, ${STRIP_STICKER_ANCHORS[slot].label}`}
                      onClick={(event) => {
                        const tile = event.currentTarget.parentElement
                        const neighbor = tile?.nextElementSibling ?? tile?.previousElementSibling
                        const focusTarget = neighbor?.querySelector('button') ?? stickerGridRef.current?.querySelector('button')
                        focusTarget?.focus()
                        draft.edit('stickers', stickers.filter((sticker) => sticker.id !== id))
                      }}>
                      <span aria-hidden="true">{emoji}</span>
                      <svg aria-hidden="true" width="12" height="12" viewBox="0 0 16 16" fill="none">
                        <path d="m4 4 8 8m0-8-8 8" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
                      </svg>
                    </button>
                  </li>)}
                </ul>}
            </div>
          </div>

          <div id="decorate-text-panel" role="tabpanel" aria-labelledby="decorate-text-tab" hidden={tab !== 'Text'}>
            <div className={styles.row}>
              <label htmlFor="decorate-caption">Caption</label>
              <span className={styles.count} aria-hidden="true">{caption.length} / {FINALIZED_CAPTION_MAX_LENGTH}</span>
            </div>
            <textarea id="decorate-caption" className={`${styles.caption} booth-focus`} value={caption} rows={3} dir="auto"
              maxLength={FINALIZED_CAPTION_MAX_LENGTH} disabled={!previewConfig} readOnly={!canEdit}
              aria-describedby={captionError ? 'decorate-caption-hint decorate-caption-error' : 'decorate-caption-hint'}
              aria-invalid={captionError ? true : undefined} onChange={(event) => draft.edit('caption', event.target.value)} />
            <p className={styles.hint} id="decorate-caption-hint">Up to {FINALIZED_CAPTION_MAX_LENGTH} characters, printed below the photos.</p>
            {captionError && <p className={styles.error} id="decorate-caption-error" role="alert">{captionError}</p>}
          </div>
        </div>

        <div className={stepStyles.footer}>
          <div className={stepStyles.feedback}>
            <div aria-live="polite" aria-atomic="true" tabIndex={-1} ref={feedbackRef}>
              {status === 'conflict' ? <strong>Partner changed the strip —</strong> : saveLabel && <strong>{saveLabel}</strong>}
              {notice && <p>{notice}</p>}
              {locked && previewConfig && !saved && <p>Your unsaved decorations are still here.</p>}
              {tab !== 'Text' && captionError && <p className={styles.error}>Check your caption in the Text tab.</p>}
            </div>
            {draft.loadLatest && <button type="button" className={`booth-button ${stepStyles.secondary}`} data-variant="secondary" onClick={() => {
              feedbackRef.current?.focus({ preventScroll: true })
              draft.loadLatest?.()
            }}>Load latest</button>}
            {draft.retryLoad && <button type="button" className={`booth-button ${stepStyles.secondary}`} data-variant="secondary" onClick={() => {
              feedbackRef.current?.focus({ preventScroll: true })
              void draft.retryLoad?.()
            }}>Retry draft</button>}
          </div>
          {locked || canFinish ? <Link href={`/room/${encodeURIComponent(roomCode)}/gallery?step=done`} prefetch={false}
            className="booth-button w-full">{locked ? 'View final strip' : 'Finish'}</Link>
            : <button className="booth-button w-full" type="submit" disabled={!canSave}>Save decorations</button>}
        </div>
      </form>
    </section>
  </WizardShell>
}
