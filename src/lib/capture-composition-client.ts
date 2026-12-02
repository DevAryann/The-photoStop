import {
  isCaptureCompositionConfig,
  isCaptureCompositionRecord,
  isCaptureCompositionRevision,
  type CaptureCompositionRecord,
} from '@/lib/capture-composition'
import { FINALIZED_CAPTION_MAX_LENGTH, type PhotoStripRenderConfig } from '@/lib/photo-strip-finalization'

type DraftSnapshot = Pick<CaptureCompositionRecord, 'revision' | 'config'>
export type EditableCompositionConfig = Pick<PhotoStripRenderConfig, 'backgroundColor' | 'stripStyle' | 'photoFilter' | 'caption'>

const DEFAULT_CONFIG: EditableCompositionConfig = {
  backgroundColor: '#ffffff',
  stripStyle: 'plain',
  photoFilter: 'original',
  caption: '',
}

export function createCaptureCompositionDraft(snapshot: DraftSnapshot, confirmed = snapshot.revision > 0) {
  const { stickers, ...config } = snapshot.config ?? { ...DEFAULT_CONFIG, stickers: [] }
  return { revision: snapshot.revision, savedConfig: config, config, stickers, confirmed }
}

export type CaptureCompositionDraft = ReturnType<typeof createCaptureCompositionDraft>

export function isCaptureCompositionDirty({ config, savedConfig }: CaptureCompositionDraft) {
  return config.backgroundColor !== savedConfig.backgroundColor || config.stripStyle !== savedConfig.stripStyle ||
    config.photoFilter !== savedConfig.photoFilter || config.caption !== savedConfig.caption
}

export function buildCaptureCompositionBody(sessionId: string, draft: CaptureCompositionDraft) {
  const { backgroundColor, stripStyle, photoFilter, caption } = draft.config
  return {
    sessionId,
    config: { backgroundColor, stripStyle, photoFilter, caption, stickers: draft.stickers },
    expectedRevision: draft.revision,
  }
}

export function getCompositionCaptionError(caption: string) {
  if (caption.length > FINALIZED_CAPTION_MAX_LENGTH) return `Use up to ${FINALIZED_CAPTION_MAX_LENGTH} characters.`
  if (!isCaptureCompositionConfig({ ...DEFAULT_CONFIG, caption, stickers: [] })) return 'Remove unsupported characters from the caption.'
  return null
}

export type CaptureCompositionReply =
  | { status: 'ready'; draft: DraftSnapshot; locked: boolean }
  | { status: 'conflict'; draft: DraftSnapshot }
  | { status: 'room_access_denied' | 'composition_locked' | 'composition_not_ready' | 'session_changed' |
      'invalid_render_config' | 'retryable' | 'unavailable' }

export function parseCaptureCompositionReply(
  status: number, body: unknown, sessionId: string, deadlineMs: number, expectedRevision?: number
): CaptureCompositionReply {
  if (status === 401) return { status: 'room_access_denied' }
  if (status === 503) return { status: 'retryable' }

  if (status === 200 && isCaptureCompositionRecord(body) && Object.keys(body).length === 6 &&
    body.status === 'ready' && body.sessionId === sessionId.toLowerCase() &&
    Date.parse(body.expiresAt) === deadlineMs &&
    (expectedRevision === undefined || body.revision === expectedRevision + 1)) {
    return { status: 'ready', draft: { revision: body.revision, config: body.config }, locked: body.lockedAt !== null }
  }

  if (body && typeof body === 'object' && !Array.isArray(body) && 'code' in body &&
    'error' in body && typeof body.error === 'string') {
    const { code } = body
    if (status === 409) {
      if (code === 'composition_locked' || code === 'composition_not_ready' || code === 'session_changed') {
        return { status: code }
      }
      if (code === 'revision_conflict' && expectedRevision !== undefined && Object.keys(body).length === 4 &&
        'revision' in body && 'config' in body) {
        const { revision, config } = body
        if (isCaptureCompositionRevision(revision) && revision !== expectedRevision &&
          ((revision === 0 && config === null) || (revision > 0 && isCaptureCompositionConfig(config)))) {
          return { status: 'conflict', draft: { revision, config } }
        }
      }
    }
    if (status === 400 && code === 'invalid_render_config' && expectedRevision !== undefined) return { status: code }
  }

  return { status: 'unavailable' }
}
