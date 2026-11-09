import {
  CaptureGalleryRequestError,
  GALLERY_RETRY_COOLDOWN_MS,
  galleryPhotoKey,
  galleryPreviewNeedsRefresh,
  isCaptureGalleryPreviewResponse,
  type CaptureGalleryPreviewResponse,
  type GalleryPhotoRef,
} from '@/lib/capture-gallery'

export interface GalleryPreviewEntry {
  status: 'loading' | 'ready' | 'unavailable'
  generation: number
  url?: string
  expiresAtMs?: number
  refreshing?: boolean
}
export type GalleryPreviewEntries = Record<string, GalleryPreviewEntry>
type RequestReason = 'visible' | 'renewal' | 'image_error' | 'recovery' | 'manual'
interface CacheItem {
  ref: GalleryPhotoRef
  entry: GalleryPreviewEntry
  issuedAtMs: number
  requestedAtMs: number
  imageRecoveryUsed: boolean
  connectionRecoveryUsed: boolean
  renewalBlocked: boolean
}

/** Session-scoped, in-memory cache. Never fetches or persists image bytes. */
export class CaptureGalleryPreviewCache {
  private items = new Map<string, CacheItem>()
  private visible = new Set<string>()
  private selected: string | null = null
  private pending = new Map<string, { reason: RequestReason; afterMs: number }>()
  private timer: ReturnType<typeof setTimeout> | null = null
  private active: { controller: AbortController; keys: Set<string>; timeout: ReturnType<typeof setTimeout> | null } | null = null
  private epoch = 0
  private disposed = false
  private paused = false

  constructor(private readonly options: {
    sessionId: string
    photoRefs: GalleryPhotoRef[]
    now: () => number
    fetchPreviews: (refs: GalleryPhotoRef[], signal: AbortSignal) => Promise<CaptureGalleryPreviewResponse>
    onChange: (entries: GalleryPreviewEntries) => void
    onAccessLost: () => void
    onMetadataInvalidated: () => void
  }) {
    for (const ref of options.photoRefs) {
      this.items.set(galleryPhotoKey(ref), {
        ref, entry: { status: 'loading', generation: 0 }, issuedAtMs: 0,
        requestedAtMs: -Infinity, imageRecoveryUsed: false, connectionRecoveryUsed: false,
        renewalBlocked: false,
      })
    }
  }

  private notify() {
    if (this.disposed) return
    const entries: GalleryPreviewEntries = {}
    for (const [key, item] of this.items) {
      if (item.entry.generation > 0 || this.pending.has(key) || this.active?.keys.has(key)) {
        entries[key] = { ...item.entry }
      }
    }
    this.options.onChange(entries)
  }

  setVisible(refs: GalleryPhotoRef[], visible: boolean) {
    if (this.disposed) return
    let changed = false
    for (const ref of refs) {
      const key = galleryPhotoKey(ref)
      if (!this.items.has(key)) continue
      if (visible) this.visible.add(key)
      else {
        this.visible.delete(key)
        if (this.selected !== key && ['visible', 'renewal'].includes(this.pending.get(key)?.reason ?? '')) {
          changed = this.pending.delete(key) || changed
        }
      }
    }
    if (visible) this.ensure(refs, 'visible')
    else if (changed) this.notify()
  }

  select(ref: GalleryPhotoRef | null) {
    if (this.disposed) return
    const previous = this.selected
    const key = ref ? galleryPhotoKey(ref) : null
    this.selected = key && this.items.has(key) ? key : null
    if (previous && previous !== this.selected && !this.visible.has(previous) &&
      ['visible', 'renewal'].includes(this.pending.get(previous)?.reason ?? '')) {
      this.pending.delete(previous)
    }
    if (ref) this.ensure([ref], 'visible')
  }

  refreshVisible(recoverConnection = false) {
    if (this.disposed || this.paused) return
    const refs = [...new Set([...this.visible, ...(this.selected ? [this.selected] : [])])]
      .map((key) => this.items.get(key)!.ref)
    this.ensure(refs, 'renewal')
    if (recoverConnection) {
      const failed = refs.filter((ref) => {
        const item = this.items.get(galleryPhotoKey(ref))!
        if ((item.entry.status !== 'unavailable' && !item.renewalBlocked) || item.connectionRecoveryUsed) return false
        item.connectionRecoveryUsed = true
        return true
      })
      this.ensure(failed, 'recovery')
    }
  }

  retry(ref: GalleryPhotoRef) {
    this.ensure([ref], 'manual')
  }

  reportImageError(ref: GalleryPhotoRef, failedUrl: string) {
    if (this.disposed || this.paused) return
    const key = galleryPhotoKey(ref)
    const item = this.items.get(key)
    // Old <img> events cannot invalidate a newer URL or duplicate its refresh.
    if (!item || item.entry.url !== failedUrl || this.active?.keys.has(key) || this.pending.has(key)) return
    if (item.imageRecoveryUsed) {
      item.entry = { status: 'unavailable', generation: item.entry.generation + 1 }
      item.connectionRecoveryUsed = true
      this.notify()
      return
    }
    item.imageRecoveryUsed = true
    this.ensure([ref], 'image_error')
  }

  private ensure(refs: GalleryPhotoRef[], reason: RequestReason) {
    if (this.disposed || this.paused) return
    const now = this.options.now()
    let changed = false
    for (const ref of refs) {
      const key = galleryPhotoKey(ref)
      const item = this.items.get(key)
      if (!item || this.pending.has(key) || this.active?.keys.has(key)) continue
      if (reason === 'visible' || reason === 'renewal') {
        if (item.entry.status === 'unavailable') continue
        if (item.renewalBlocked) {
          if (item.entry.expiresAtMs! <= now) {
            item.entry = { status: 'unavailable', generation: item.entry.generation + 1 }
            changed = true
          }
          continue
        }
        if (item.entry.url && !galleryPreviewNeedsRefresh(item.entry.expiresAtMs!, item.issuedAtMs, now)) continue
      }
      if (reason !== 'image_error') item.imageRecoveryUsed = false
      if (reason === 'manual') item.connectionRecoveryUsed = false
      this.pending.set(key, { reason, afterMs: Math.max(now, item.requestedAtMs + GALLERY_RETRY_COOLDOWN_MS) })
      const preserveImage = item.entry.url && item.entry.expiresAtMs! > now && reason !== 'image_error'
      item.entry = preserveImage
        ? { ...item.entry, refreshing: true }
        : { status: 'loading', generation: item.entry.generation }
      changed = true
    }
    if (changed) {
      this.notify()
      this.schedule()
    }
  }

  private schedule() {
    if (this.disposed || this.paused || this.active || this.pending.size === 0) return
    if (this.timer) clearTimeout(this.timer)
    const earliest = Math.min(...[...this.pending.values()].map((request) => request.afterMs))
    // Coalesce IntersectionObserver callbacks into one small visible batch.
    this.timer = setTimeout(() => {
      this.timer = null
      void this.flush()
    }, Math.max(32, earliest - this.options.now()))
  }

  private async flush() {
    if (this.disposed || this.paused || this.active) return
    const now = this.options.now()
    const keys = [...this.pending].filter(([, request]) => request.afterMs <= now).map(([key]) => key)
    if (keys.length === 0) { this.schedule(); return }
    for (const key of keys) {
      this.pending.delete(key)
      this.items.get(key)!.requestedAtMs = now
    }
    const active = { controller: new AbortController(), keys: new Set(keys), timeout: null as ReturnType<typeof setTimeout> | null }
    this.active = active
    const epoch = this.epoch
    active.timeout = setTimeout(() => active.controller.abort(), 12_000)
    try {
      const refs = keys.map((key) => this.items.get(key)!.ref)
      const response = await this.options.fetchPreviews(refs, active.controller.signal)
      if (this.disposed || epoch !== this.epoch) return
      if (active.controller.signal.aborted) throw new Error('Photo preview request timed out')
      if (
        !isCaptureGalleryPreviewResponse(response) || response.sessionId !== this.options.sessionId ||
        response.previews.length !== keys.length ||
        response.previews.some((preview) => !active.keys.has(galleryPhotoKey(preview.ref)))
      ) throw new Error('Invalid photo preview response')
      for (const preview of response.previews) {
        const item = this.items.get(galleryPhotoKey(preview.ref))!
        const generation = item.entry.generation + 1
        const expiresAtMs = preview.status === 'ready' ? Date.parse(preview.expiresAt) : 0
        item.issuedAtMs = response.serverTimeMs
        item.entry = preview.status === 'ready' && expiresAtMs > Math.max(response.serverTimeMs, this.options.now())
          ? { status: 'ready', generation, url: preview.url, expiresAtMs }
          : { status: 'unavailable', generation }
        item.renewalBlocked = false
        if (item.entry.status === 'ready') item.connectionRecoveryUsed = false
      }
    } catch (error) {
      if (this.disposed || epoch !== this.epoch) return
      if (error instanceof CaptureGalleryRequestError && error.status === 401) {
        this.dispose()
        this.options.onAccessLost()
        return
      }
      if (error instanceof CaptureGalleryRequestError && error.status === 409) {
        this.pause()
        this.options.onMetadataInvalidated()
        return
      }
      for (const key of keys) {
        const item = this.items.get(key)!
        // Keep a still-usable image when a proactive renewal has a network error.
        item.entry = item.entry.url && item.entry.expiresAtMs! > this.options.now()
          ? { ...item.entry, refreshing: false }
          : { status: 'unavailable', generation: item.entry.generation + 1 }
        // One failed proactive renewal must not re-sign every second while the
        // old URL is still usable. Focus/online gets one recovery; then manual.
        item.renewalBlocked = true
      }
    } finally {
      if (active.timeout !== null) clearTimeout(active.timeout)
      if (this.active === active) this.active = null
      if (!this.disposed && epoch === this.epoch) {
        this.notify()
        this.schedule()
      }
    }
  }

  reset() {
    if (this.disposed) return
    this.epoch += 1
    this.active?.controller.abort()
    if (this.active?.timeout !== null && this.active?.timeout !== undefined) clearTimeout(this.active.timeout)
    this.active = null
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    this.pending.clear()
    for (const item of this.items.values()) {
      item.entry = { status: 'loading', generation: 0 }
      item.requestedAtMs = -Infinity
      item.issuedAtMs = 0
      item.imageRecoveryUsed = false
      item.connectionRecoveryUsed = false
      item.renewalBlocked = false
    }
    this.options.onChange({})
  }

  dispose() {
    if (this.disposed) return
    this.reset()
    this.disposed = true
    this.items.clear()
    this.visible.clear()
    this.selected = null
  }

  /** BFCache/conflict recovery must re-authorize metadata before re-signing. */
  pause() {
    if (this.disposed || this.paused) return
    this.paused = true
    this.reset()
  }

  resume() {
    if (this.disposed || !this.paused) return
    this.paused = false
    this.refreshVisible(true)
  }
}
