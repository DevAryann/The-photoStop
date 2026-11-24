# M4 architecture proposal

**Status:** proposed, awaiting implementation approval. No code, SQL migration, configuration, or dependency change is authorized by this document.

**Baseline:** [M4_ASSESSMENT.md](M4_ASSESSMENT.md), repository migrations 001–008.

**Confirmed:** shared composition editing with existing host-only final lock; temporary access until room creation + 30 minutes.

## 1. Product and lifecycle contract

### Journey

`Synchronized capture → shared twelve-image gallery → individual picks → shared composition → host locks final → generated PNG preview → download/share file`

1. After the server confirms all six complete A/B pairs, offer **View our photos**. Camera shutdown waits for authoritative upload completion, not a local count of twelve.
2. Both participants see the same six chronological moments, each with A/B source photos. Stable member labels identify ownership; labels relative to the viewer identify “You” and “Partner.”
3. Each can favourite any of the twelve photographs. Favourites are individually owned, visible to the two authorized participants, and restored after refresh. Hearting an image is not adding it to the shared output.
4. **Create our composition** initializes one shared draft exactly once. A second caller opens the existing draft, never overwrites it.
5. Both participants change selection, ordering and bounded render settings. Acknowledged edits persist; unacknowledged edits remain visibly local/unsaved. Presence does not block editing when the other participant is offline.
6. The host reviews the acknowledged current draft, confirms an immutable lock, then both participants can render/download that pinned configuration. A guest sees **Waiting for the host to lock**, not an enabled finalize button.
7. Downloads do not end or extend the room. A native file share is optional; no new public result URL is created.

### Independent state, not capture-phase reuse

Keep `room_capture_sessions.phase = 'completed'` throughout M4. Current readiness/completion RPCs can write capture phases; repurposing its existing `selecting/editing/finalized` enum values would conflict with those rules and mix transport with post-capture state.

- Capture lifecycle: current capture phases, ending at `completed`.
- Gallery availability: derived from authorized access plus a valid complete twelve-image source set; no explicit “viewed” state.
- Composition lifecycle: `absent → draft → finalized` in new metadata.
- Client views: `gallery`, `composition`, `final-preview`, subordinate to server access/lifecycle. They are navigation, not DB completion authority.

### Access matrix

All permissions also require a matching valid capability, current-session membership, DB-clock unexpired room, and a valid completed source set.

| Room/composition condition | Gallery/preview reads | Favourite writes | Initialize/edit composition | Final lock |
| --- | --- | --- | --- | --- |
| Capture incomplete or absent | No completed gallery; return safe not-ready state | No | No | No |
| Active, completed, no composition/draft | Both members | Own picks, any source photo | Both members | Existing host only; complete valid draft required |
| Active, M4 finalized | Both members | Own picks allowed; cannot alter final output | No | Exact original request may replay; no second lock |
| Active, classic `rooms.finalized_*` already set | Both members may read completed M4 sources/draft/final | No | No | No; retain classic room-wide write lock |
| Ended, unexpired | Both members, read-only; includes saved draft/final if present | No | No, including initialization | No new lock |
| Expired, missing/foreign capability, invalid membership | Deny further data/URL delivery generically | No | No | No |

**Proposed ended behaviour is an intentional M4-specific change:** completed synchronized results remain readable until the original expiry. Classic `/photos` and classic ended UI behaviour remain unchanged. A saved draft in an ended room can be previewed/exported only as clearly labelled **Draft**, never represented as host-approved final. Incomplete capture does not become a gallery merely because the room ended.

Existing room-wide classic finalization blocks M4 writes, but M4 finalization only locks its composition: it must not set `rooms.finalized_*`, end the room, mutate source JPEGs, or reinterpret classic final state. An M4 lock is not a generic global room lock.

## 2. Frontend boundaries and navigation

### Suggested future files (not created by this plan)

| Boundary | Responsibility |
| --- | --- |
| `src/components/gallery/capture-gallery.tsx` | Six-moment gallery, source ownership, favourite controls/filter, image detail dialog. |
| `src/components/gallery/capture-gallery-client.tsx` | Authorized gallery/composition view orchestration and recovery state. |
| `src/components/editor/capture-composition-editor.tsx` | Shared slot selection/reordering, controlled render controls, conflict/save feedback, host lock UI. |
| `src/components/editor/capture-composition-preview.tsx` | Template-driven preview using shared geometry. |
| `src/hooks/use-capture-gallery.ts` | Authoritative metadata, revisions, invalidation/polling, favourite write queues, access loss. |
| `src/hooks/use-capture-gallery-previews.ts` | In-memory signed URL/Blob lifecycle and bounded refresh/fetch. |
| `src/hooks/use-capture-composition.ts` | Shared draft CAS, local unsaved edits, initialization/finalize/retry. |
| `src/lib/capture-gallery.ts` / `capture-gallery-server.ts` | Safe contracts/validation and server source resolution/projections. |
| `src/lib/capture-composition.ts` / `capture-composition-renderer.ts` | Versioned presets, template geometry, render/export validation. |

Names are implementation suggestions; preserve local conventions when splitting files. Do not make a broad editor refactor a prerequisite to the read-only gallery.

P1 exposes browsing only: hide favourite actions and composition creation until their phases are enabled. Do not ship working-looking buttons for unimplemented write/export features.

### Camera-free bootstrap

- Add a protected `/room/[code]/gallery` route with the same server capability guard as the room page. It is reachable only for completed synchronized capture; not-ready rooms offer a return to capture, not an empty editor. Deep-link refresh must work with camera denied/never started.
- `/room/[code]` must check durable synchronized completion before showing camera consent. Show a gallery resume action for completed sessions; keep classic selection explicit. Never start/claim a camera simply to discover completion.
- Keep view restoration in the gallery route/query (`?view=composition` or `?view=final`); verify requested view against the server state and safely fall back. No localStorage photo credentials.
- The room owner stops `useCamera()` on gallery transition; `useRoomWebRtc()` disables/releases the old lease, timers/peer connection are cleaned up. Unmount cleanup must also cover browser Back/deep navigation.
- Preserve camera recovery for an actually incomplete capture. Do not change capture scheduling, upload handling or verified missing-side recovery while adding the handoff.
- Handle M4 ended-results access before the current generic ended-room early return, using a separate gallery branch. Do not hydrate the classic context with synchronized photographs.
- Keep classic editor and `PhotoStripProvider` semantics intact. A supported four-image synchronized template is still a separate composition, not a conversion into `room_photo_sets`.

## 3. Source photo identity and projections

Use existing `capture_images` rows. Expose a non-authorizing reference:

```ts
type GalleryPhotoRef = { attemptId: string; position: 'A' | 'B' }
// attemptId = capture_attempts.opaque_id, never the relational attempt UUID.
```

Every mutation/preview request includes the expected opaque `sessionId`; bootstrap GET may discover it without one, while subsequent GETs should supply it. The server resolves it only within the caller's room/current session and then resolves attempt + member position to the exact image. Never accept participant UUID, image-owner override, Storage path, arbitrary URL, or actor position from the client.

Canonical gallery sources must satisfy all of:

- Current session belongs to the authorized room; caller is one of its A/B members.
- Session phase is `completed`; six distinct indices 1–6 exist.
- Exactly one complete attempt is selected for each moment. Ambiguous duplicate complete attempts are integrity failures, not “take latest” decisions.
- Each chosen attempt has exactly two verified images belonging to that session's members, one A and one B, with verified dimensions/size/time.
- Ordered output is moment 1 A, moment 1 B, …, moment 6 A, moment 6 B. Failed/cancelled/unfinished attempts are excluded even if they contain a verified image.

Gallery photo metadata: reference, `captureIndex`, owner position, `capturedAt`, verified `widthPx`, `heightPx`, `fileSizeBytes`. Safe member display labels can accompany it. No relational room/member/image IDs, capability hashes, object paths, capture timing debug JSON, or signed URLs in the metadata snapshot.

## 4. Proposed persistence model

Keep sources immutable; persist only new relationships/settings. All new tables enable RLS, have **no browser policies**, revoke `PUBLIC/anon/authenticated` access, and are used through protected application routes/service-role-only RPCs with fixed `search_path`. This is not a Postgres Changes/publication design.

| New table | Principal columns / relationships | Invariants |
| --- | --- | --- |
| `capture_gallery_state` | `session_id` PK/FK, `revision bigint`, timestamps | Lazily created at revision 0 by first authorized write transaction; absent read projection is also revision 0. First actual favourite/composition change advances to 1, then each actual change increments once. Receipt-only/no-op writes do not advance it. Never increments capture revision. |
| `capture_image_favourites` | `session_id`, `actor_participant_id`, `image_id`, `is_favourite boolean`, `version bigint`, timestamps | Unique/PK `(session_id, actor_participant_id, image_id)`; actor FK to `(session_id, participant_id)` members; image FK to `(session_id,id)` sources. Either actor may pick either member's source. False rows are retained as versioned tombstones until room cleanup. Missing row = false/version 0. |
| `capture_compositions` | `id` internal PK, `session_id` UNIQUE/FK, `status`, `revision bigint`, `schema_version`, `render_config jsonb`, `created_by`, `updated_by`, timestamps, nullable `finalized_at/finalized_by` | At most one draft/final per session. Positive revision from creation. Validated bounded config; actor FKs to session members. Atomic final fields; finalized rows/items cannot mutate. Unique `(session_id,id)` for item FK. |
| `capture_composition_items` | `session_id`, `composition_id`, `slot_index`, `image_id` | PK `(composition_id,slot_index)`; unique `(composition_id,image_id)` prevents repeated photos. Composite FKs ensure composition/source share session. Slots contiguous and within template capacity; exact filled cardinality required for finalization. |
| `capture_gallery_mutation_requests` | `session_id`, `actor_participant_id`, `request_id uuid`, `operation`, `payload_fingerprint`, `receipt jsonb`, `created_at` | Unique `(session_id,actor_participant_id,request_id)` across M4 write operations. Server-generated canonical fingerprint; minimal safe receipt of original outcome/revisions. Same request cannot execute twice or be reused with different payload. |

Use existing member composite keys for actor relationships. Add `capture_images UNIQUE(session_id,id)` to support new composite image FKs; do not add a second publicly exposed image identifier. Cross-row source eligibility and template validity need transactional RPC validation plus deferred integrity/final-immutability checks; FKs alone do not prove `verified`/complete eligibility.

### Migration sequence (proposed only)

1. **P1:** read-only gallery can use existing tables/clock RPC and admin-scoped queries; no new M4 persistence migration is required. Recheck protected DB-clock access after source collection and before URL delivery. Completed source shape must already be validated.
2. **Proposed 009:** gallery revision/favourite/request-receipt tables, source composite key, bounded contracts, service-only favourite mutation and consistent snapshot read RPCs. Audit then add one-complete-attempt-per-moment partial unique index (`WHERE result_state = 'complete'`) as an integrity prerequisite. If audit finds duplicates, stop the rollout and report them for an explicit remediation decision; never delete history silently.
3. **Proposed 010:** composition/items, versioned config validation, final immutability, initialize/update/finalize RPCs; extend snapshot/receipts to composition outcomes without exposing internal IDs.

Numbers/names assume 008 is still the latest when implementation starts; recheck migrations then. These are design descriptions, **not SQL files**. No room lifetime change, source backfill/re-encoding, `room_photo_sets` cardinality change, public RLS policy, Storage bucket change, or PNG upload support is needed.

### Initialization and existing data

Read-only gallery GET must not create rows. Existing valid completed sessions show empty favourites/composition without backfill. First authorized write transaction creates gallery state at revision 0 under the room lock; only an actual favourite change/composition creation advances it. Composition initialization chooses version-1 defaults and the canonical twelve sources; callers racing to initialize both receive the same stored draft. `created_by` is an audit actor, not an owner/edit-permission switch. Invalid historical shape remains unavailable with an actionable server diagnostic, never a partial final composition.

## 5. API contracts (new, proposed)

Let `G = /api/rooms/[code]/capture-session/gallery`. Keep existing capture `GET/PATCH/image`, classic `/photos`, and classic `/finalize` contracts unchanged.

| Endpoint | Input | Output/responsibility |
| --- | --- | --- |
| `GET G` | Optional expected opaque `sessionId` | Consistent authorized metadata snapshot: source photos, own/partner favourite booleans and row versions, composition config/items/revision/status, `galleryRevision`, `roomState`, safe caller/host position, `expiresAt`, `serverTimeMs`, `canEdit/canFinalize`. No signed URLs. |
| `POST G/previews` | `{sessionId, photoRefs: GalleryPhotoRef[]}`; unique, max 12 | Narrow authorized batch of private read URLs with explicit `expiresAt` per entry, MIME type, and per-entry unavailable status. No write/receipt needed; this only issues expiring URLs. |
| `PUT G/favourites` | `{sessionId, photoRef, isFavourite, expectedVersion, requestId}` | Desired-state own favourite mutation; returns receipt, row state/version and committed gallery revision. Actor derived from cookie; never a toggle. |
| `POST G/composition` | `{sessionId, requestId}` | Create default draft exactly once or obtain existing one. Return existing/new composition and receipt. Never reset defaults on a second call. |
| `PUT G/composition` | `{sessionId, expectedRevision, requestId, items, renderConfig}` | Replace bounded full draft atomically with CAS; items use safe photo refs. Server validates schema, template, sources/slots and member permissions. |
| `POST G/composition/finalize` | `{sessionId, expectedRevision, requestId}` | Host-only CAS lock of current stored config/items. No arbitrary new render config or sources in finalize request. Return pinned final metadata/receipt. |

Safe response sketch (types are illustrative contracts, not shipped code):

```ts
type GallerySnapshot = {
  sessionId: string
  galleryRevision: number
  roomState: 'active' | 'ended'
  serverTimeMs: number
  expiresAt: string
  participantPosition: 'A' | 'B'
  hostPosition: 'A' | 'B'
  canEdit: boolean
  canFinalize: boolean
  photos: Array<{
    ref: GalleryPhotoRef
    captureIndex: number
    capturedAt: string
    widthPx: number
    heightPx: number
    fileSizeBytes: number
    favourites: {
      A: { value: boolean; version: number }
      B: { value: boolean; version: number }
    }
  }>
  composition: null | {
    status: 'draft' | 'finalized'
    revision: number
    schemaVersion: 1
    renderConfig: CompositionRenderConfigV1
    items: Array<{ slotIndex: number; photoRef: GalleryPhotoRef }>
    updatedByPosition: 'A' | 'B'
    finalizedAt: string | null
  }
}
```

Serialize bounded SQL bigint revisions only after checking JavaScript safe-integer range (the temporary room cannot practically approach the limit). Snapshot reads must not combine an old revision with newer items/config/favourites from independent queries; introduce one consistent database read RPC when writes ship. For P1 the completed source set is immutable and has no M4 mutable rows to aggregate.

### Validation and failures

- All responses, including errors/URL issuance, are private/no-store. No photos/base64 or sensitive credentials in Broadcast or mutation JSON.
- Reuse the strict `hasValidWebRtcOrigin()` same-origin pattern for **every new POST/PUT**, including previews; require JSON, enforce a byte limit before full parsing (proposed 16 KiB), reject invalid/unknown fields, bound arrays/text, and validate UUIDs/non-negative safe revisions.
- `401`: generic unavailable access, including expired/missing/foreign capability. `403`: invalid origin or authenticated guest attempting host lock. `400/415/413`: invalid payload/type/size. `409`: not completed, state/version conflict, finalized/ended/legacy-locked write, or idempotency-key payload mismatch. `429`: explicit rate/quota backpressure. `503`: transient DB/signing failure; retain local state for bounded retry.
- Responses include stable machine codes for recovery, but never internal SQL errors/relational IDs or confirmation that a foreign photo/room exists.
- `409` version responses return safe current affected state or require a fresh GET. Do not reload/re-download twelve images just because a caption conflicted.
- Suggested initial budgets: one in-flight snapshot per view; previews at most once/batch/ref expiry with a 2-second retry cooldown; writes rate-limited per actor/room, with a bounded receipt quota. Quota rejects new keys rather than evicting live-room receipts. Tune actual rate values in staging; do not silently weaken idempotency to save rows.

## 6. Transaction, idempotency and collaboration semantics

### Shared transaction ordering

Every write RPC derives room/member from capability hash and expected opaque session, locks the room first (matching existing end/finalize coordination), and samples a fresh `clock_timestamp()` **after acquiring the lock**. Expiry can pass while waiting for a lock; a pre-lock timestamp is insufficient. Then lock/create gallery state and affected favourite/composition rows in a consistent order.

Within the transaction:

1. Verify unexpired room and caller/session membership using the database, not cached route booleans.
2. Resolve a matching request receipt. For the same operation/canonical payload, return the original safe outcome without applying again. For a changed operation/payload using that ID, reject.
3. For a genuinely new request, enforce current room/composition/classic-lock/host permissions and source shape, then compare the affected version.
4. Apply a valid mutation, bump the relevant row/composition version and gallery revision once for an actual change, and store the receipt atomically. A matching desired-state no-op stores a receipt but does not bump revisions.
5. Commit before sending any Broadcast. A Broadcast failure is not a rolled-back edit; HTTP success and fallback reads must recover it.

Request replay after room end or M4 final lock may return a prior outcome to a still-authorized, unexpired caller; it is not permission for a new write. Expired access may not replay protected data. Authentication failures are not stored. Record authorized terminal CAS/lifecycle conflicts as safe receipts too, so the same request cannot unexpectedly succeed later; a revised intent uses a new request ID. Unexpected transactional failures roll back both mutation and receipt.

Fingerprint canonicalization includes operation, expected opaque session, safe photo/item refs, desired values/config and expected versions; it excludes caller-supplied actor and uses the server-derived actor key. Retain receipts for the complete access lifetime and cleanup afterward. Different tabs may generate different UUID request IDs, but identical retries retain their original ID and payload.

Original receipts contain original committed revisions/outcome, **not a promise that state is still current**. HTTP clients never apply an older receipt over a newer snapshot/version. Replayed outcomes trigger reconciliation as needed; initialization replay must not replace a subsequently edited draft with old defaults.

### Favourites

- Missing row is `{false, version:0}`. First changing PUT from absent false to true inserts version 1; an absent false-to-false PUT is a receipt-only no-op at version 0. False after true retains a tombstone with an incremented version. Expected-version checks happen before equality/no-op checks.
- “Favourite” is caller-owned, not source-owner-owned. A picks B's image by updating A's favourite row; B's row is unaffected.
- Serialize outgoing requests per caller/photo in the frontend. Coalesce rapid taps into the most recent desired value; allow different photos to save concurrently within a small bound.
- On response loss, retry the exact request ID/payload. A delayed old “true” retry after a newer “false” must return its old receipt, never reapply true.
- On conflict from another same-identity tab, reconcile the latest row, retain the latest explicit local intention, and offer a deliberate retry/new request against that version. Never oscillate with unbounded automatic rebase retries.
- Favourite changes remain allowed after M4 final lock while the room is active. They do not affect the pinned output and cannot be used to silently reorder it.

### Composition editing

- One shared draft, one revision. Full config/items CAS is preferable to many field-level operations for this small first release. It is not simultaneous cursor-level collaborative editing.
- Apply controls locally immediately; serialize/debounce saves (proposed 300 ms for caption, flush on blur/explicit action). Keep `Saved`, `Saving…`, `Not saved`, and `Updated by your partner` distinct.
- Acknowledged selection/config persist on the server. No durable offline draft queue is promised. Refresh recovers the last committed state; warn before abandoning known unsaved changes where browser navigation permits.
- On `409`, do not silently overwrite the other edit or retry the entire old draft automatically. Retain the unsaved local draft, show the latest shared preview and offer **Use shared version** or **Review my changes**. An intentional resave against the latest revision uses a new request ID.
- Incoming authoritative updates apply only when local state is clean. If dirty, show an update banner and hold the local working copy until reconciliation.
- Reorder using move-left/right (or earlier/later) buttons and keyboard actions first. Drag-and-drop can be progressive enhancement, never the only touch/keyboard path.

### Host final lock

- Disable lock until all local saves are acknowledged and all required slots/source previews are valid. Flush pending saves before opening the confirmation.
- Confirmation pins the acknowledged revision the host actually reviewed. Finalize sends that `expectedRevision`; a concurrent partner edit produces a conflict, not an invisible newer lock.
- Lock stores `status=finalized`, immutable config/items, `finalized_at` and the server-derived host actor; increments composition/gallery revisions once.
- Database guards prevent later config/item updates, not just disabled controls. Exact request replay remains idempotent. A different lock request against an already finalized composition returns `composition_finalized`; it never creates another final or unlocks.
- Both participant views converge by HTTP response/Broadcast/poll. Offline guest does not prevent host lock. Host absence cannot be solved by Presence election; immutable host choice deliberately means a guest cannot finish the lock alone.

## 7. Realtime and recovery

Extend the existing `room:${code}` Broadcast channel with one post-commit event:

```ts
// Minimal invalidation; no actor picks, caption, settings, image refs or URLs.
{ event: 'capture_gallery_changed', payload: { sessionId, revision } }
```

- The revision belongs to gallery state, not capture state. Validate size/UUID/positive bounded revision before using it as a wake-up hint.
- Public subscribers/Presence can lie. Never derive host, favourite ownership, locked state or access from these messages.
- Coalesce hints into one protected snapshot GET; apply only same-session non-stale responses. Do not mark a hinted revision as authoritatively loaded: a forged enormous revision must not suppress later real events.
- Do not ignore all same-position signals; the caller's other tab must see its edits. Deduplicate against actually loaded state/requests, with a cooldown to bound forged hint traffic.
- Refresh on mount, visible focus, online, resubscribe and a proposed **10-second visible-page fallback poll**. Pause regular hidden-page polls and retry with bounded backoff; refresh immediately when visible again.
- HTTP authoritatively recovers DB commits missed by Broadcast. No durable outbox is required for initial M4 because regular GET recovery exists; an outbox is future scope if reliable delivery beyond polling becomes necessary.
- Room end/classic finalization also invalidate permissions. Each M4 snapshot includes DB-derived lifecycle/expiry, so an omitted room Broadcast cannot leave writes authorized.
- Unmount/access loss aborts pending fetches, stops retries, clears/revokes image URLs and local buffers, and shows an unavailable-room action. Do not create unauthorized background fetch loops.

## 8. Private image URL and Blob lifecycle

Separate **metadata**, **URL cache**, and **decoded source/export cache**.

1. After metadata arrives, request a batch for currently visible refs. Lazy-load later moments; a twelve-photo set is small but twelve original decodes can still be expensive.
2. Authorize every ref against the canonical completed source set, not arbitrary same-bucket paths. Sign only resolved stored JPEGs. Unauthorized/foreign batches fail generically; signing failures for eligible entries can be reported individually without hiding other photos.
3. Proposed read TTL is at most `min(300 seconds, remaining room lifetime)`, rounded down with an issuance safety margin. Compute it against fresh DB time near signing, recheck access after signing/before delivery, and refuse issuance when less than one usable second remains. Return a conservative usable `expiresAt` per URL. Ended-but-unexpired M4 reads are allowed; expiry is not renewed. Provider signing latency/clock drift means TTL clipping is not proof of instant object-access revocation at the room deadline; app/API expiry still denies new delivery and existing bearer URLs/cached bytes have the limitations below.
4. Cache in memory by opaque session + ref. Re-sign visible/selected entries near expiry (proposed 30-second margin, adjusted for a shorter remaining lifetime), on focus/online, or after an image/fetch authorization error.
5. Deduplicate refreshes and retry a failed URL once per ref/expiry generation before offering **Retry photo**. Do not retry indefinitely or re-sign all twelve on every favourite/config revision.
6. `<img>` cards need not immediately turn every source into a Blob. Export fetches only selected images, checks response MIME/size, decodes actual bytes and validates natural dimensions before drawing.
7. Stale snapshot/URL/fetch responses from another session or an obsolete ref generation are discarded. Abort replaced fetches, revoke obsolete object URLs, and close `ImageBitmap`s when supported.
8. Do not persist signed URLs/Blobs in localStorage, a service-worker cache, analytics, logs, or public caches. On access loss/expiry, remove them from the app UI and stop server fetches. Downloaded files/previously decoded bytes and already issued URLs cannot be remotely recalled.

P1 may start with original JPEG signed URLs and lazy-loading. Supabase image transformations/thumbnail derivatives are future optimizations requiring deployment/plan checks; do not assume available transformation support.

## 9. Composition selection, settings and templates

### Recommended first-release template set

These are **new** layouts; only preset values/controls are reused.

| Template ID | Filled final slots | Selection/order | Purpose |
| --- | --- | --- | --- |
| `paired-six-v1` | 12 | Canonical moment order 1–6, A then B in each row; all sources | Default: preserve all six shared moments as a two-column paired keepsake. |
| `strip-four-v1` | 4 | Any four unique gallery sources, explicit editable order | Familiar vertical four-frame keepsake without routing into classic editor. |
| `grid-four-v1` | 4 | Same four-source selection, row-major editable order | Compact 2×2 output for mobile sharing. |

Initialization defaults to `paired-six-v1`, all twelve images, original filter, cream background, plain frame, empty caption and no stickers. Four-photo templates are implemented only after the paired template foundation; one template can ship first behind staged rollout.

- Switching between four-photo templates preserves selected refs/order. Switching from paired to four requires deliberate selection of four; do not silently take the first four or choose based on the most recent favourite order.
- Drafts may have 0–capacity contiguous filled slots while selecting. Finalize/export as final requires the template's exact count. Paired template always requires all twelve in canonical order; clients cannot shuffle moment ownership.
- Switching back to paired explicitly replaces selection with all twelve after confirmation. Any decorations tied to removed/reordered slots must be remapped deliberately or removed with notice.
- “My favourites”, “Partner's favourites”, and “Both picked” filter the source chooser only. They do not mutate the shared composition or cause final output to change when picks change later.
- Do not require both participants to appear in a custom four-photo selection unless a later product choice explicitly adds that rule.

### Versioned render config

Proposed `CompositionRenderConfigV1` contains `schemaVersion:1`, template ID, preset background ID, frame style ID, global filter ID, plain-text caption, and bounded fixed-corner sticker placements (`slotIndex`, corner, preset sticker ID, opaque placement ID). Ordered photo refs belong in items, not duplicated in config JSON.

- Reuse current background/filter/frame preset semantics selectively; keep a new validated M4 schema so classic's `MAX_FINALIZED_STICKERS=8`/slot rules are not changed.
- Proposed caption maximum: 80 Unicode code points, normalize line endings, allow a bounded newline count, reject other control characters; define equivalent TS/SQL counting tests. Render as text, not HTML. Wrap predictably in a bounded footer (no clipping masquerading as a successful export). Enforce equality between the config's schema version and the composition's stored version.
- Proposed decoration maximum: 8 placements overall; at most one per supported corner on a filled slot. No arbitrary asset URLs, CSS strings, scripts, transforms, fonts, or JSON blobs from the browser.
- Filters are allowlisted preset definitions shared by preview/export. Verify Canvas filter support on supported browsers; use a tested equivalent pixel fallback for supported presets or explicitly disable unsupported options consistently. Do not export an “Original” image while previewing a filter silently.
- Frame geometry/color choices are stored by versioned preset ID so a future styling edit cannot change an old pinned composition. Do not support themes as a separate first-release feature: a theme later can be an explicit bundled preset action.
- Fixed corner stickers are sufficient for M4. Draggable/resizable/rotatable decorations and custom per-image crops are future enhancements. Emoji rasterization differs by OS; if v1 reuses current emoji stickers, disclose that limitation and test clipping. Bundled vector sticker assets would improve consistency in a later renderer version.

## 10. Preview, PNG export and file sharing

### One geometry contract

Build a pure versioned layout function returning output bounds, padding, slot rectangles, aspect-preserving cover crop, footer bounds and decoration anchors. The DOM preview uses its normalized geometry; Canvas uses pixel coordinates from the same geometry.

For source `(sw,sh)` and slot `(dw,dh)`, compute scale `max(dw/sw, dh/sh)`, centered visible source rectangle, then draw using the nine-argument `drawImage()` crop form. Never stretch input to 4:3. No raw source mirroring is added in export; match stored JPEG orientation and confirm preview/export parity on front/rear cameras.

### Export pipeline

1. Fetch/reconcile the authoritative final snapshot and revision. Draft preview is available before lock, but **Download final composition** uses only pinned final data. An explicitly labelled draft download may be offered before end/after end without final-status claims.
2. Freeze that render input for one generation. Resolve selected source refs, refresh stale URLs, fetch selected JPEGs with bounded concurrency (proposed 2), check byte/MIME/dimension limits, and decode one/small batches at a time.
3. Allocate Canvas under explicit limits. Initial engineering budget: **at most 8 megapixels total, 8192 px per edge**, and a conservative source/output memory estimate before starting. Size outputs from template geometry and available capture detail, not marketing claims of recovered 4K. Validate these starting limits on iOS Safari/Android Chrome before release.
4. Render background, cropped/filtered photos, frame, bounded decorations and wrapped caption. Release source decode buffers promptly; avoid keeping twelve full-resolution bitmaps plus a full output copy simultaneously.
5. Use `canvas.toBlob(callback, 'image/png')` through a Promise wrapper; handle null/exception/out-of-memory/tainted-canvas failures explicitly. Never silently omit a missing source or produce a partial final.
6. Show the **actual generated PNG Blob** in the final preview dialog and use that same Blob for download/share. This is the exact output preview, unlike a CSS approximation. Cache by frozen session/final revision/renderer version/output scale, revoke on replacement/unmount/access loss.
7. Filename: `photobooth-<date>-<room-code>-composition.png`. Download with a Blob URL/anchor; use `navigator.canShare({files})` before a user-initiated Web Share call and keep download fallback available. A browser initiating a download does not prove the file reached Photos/Downloads; do not falsely announce filesystem success.

If allocation fails, offer an explicitly labelled smaller export; record/show the chosen dimensions. Do not repeatedly allocate larger canvases in a retry loop. A Worker/OffscreenCanvas is a future performance improvement, not a required dependency for first release.

No final PNG upload/table/bucket policy is needed: final persistence is the pinned config/items plus retained source JPEGs, allowing regeneration during room access. Rendering on different browsers may vary in fonts, emoji, Canvas filtering and PNG encoding; byte-identical cross-device export is **not** promised. A canonical server renderer/stored artifact is future work if that becomes a requirement.

Any date printed inside the composition must derive from frozen capture/final metadata and a defined date convention (recommended UTC), not the time/device timezone of regeneration. Filename dates may also use that stored date. Persisted versioned presets/renderer behaviour must remain available for all still-accessible pinned compositions.

## 11. Mobile UX, visual direction and accessibility

**Mode:** gallery is photo-led Experience; composition tools are task-led Operate. Scene: two people browsing their just-captured photos on phones, often with one hand and a short remaining room lifetime. A warm light keepsake surface is a scoped extension of the existing editor presets, not a global redesign.

- Scope tokens to gallery/composition: cream `#faf8f3`, light photo surface, subtle rose `#fde8e8`, dark readable ink, and a deeper rose for selected/focus/actions after contrast validation. Pink is a supporting material, not low-contrast text or a large gradient.
- Preserve existing system font stack, 4px spacing scale, 8–12px radii, recognizable button/option/dialog patterns and monospace room code. Romance comes from paired moments, a small heart action and an optional caption—not confetti, cursive slogans, floating hearts or decorative UI noise.
- First gallery viewport: concise “Our six moments” title, twelve-photo count, original access deadline, first large A/B moment pair, small self/partner pick legend, and **Create/Open our composition** action. Do not bury photos under a dashboard of metric cards.
- Mobile: six stacked moment groups with two photos side by side; at very narrow/zoomed widths allow each photo to stack without horizontal overflow. Keep ownership/capture-index captions outside the image and hearts/selection controls separate from image-open buttons (no nested buttons).
- Wider screens: two/three moment groups per row while preserving pair grouping; avoid masonry that obscures chronology. Editor uses preview + controls side by side on desktop and preview above segmented controls on mobile.
- Mobile action bar respects safe-area insets and reserved content space; never hides the last photo/slot or focused caption behind fixed controls/keyboard. Use 16px inputs, 44px minimum touch targets, 8px target separation, visible labels and explanatory disabled reasons.
- Heart buttons use `aria-pressed` and labels such as “Favourite moment 2, Partner's photo”; shared slot selection uses a separate checkbox/button and count. Colour alone cannot distinguish self/partner/both picks.
- Native dialog/sheet patterns: explicit close, Escape, focus trap/return, labelled heading; no nested confirmation dialog over an image dialog. Reorder has keyboard and tap controls, not drag-only interaction.
- Brief 150–250ms opacity/transform transitions for gallery handoff, loaded images and heart feedback. Reduced-motion disables decorative transitions; do not animate every tile or delay access with a twelve-photo reveal sequence.
- Screen-reader save/conflict/access announcements use restrained live regions. Check 320px width, landscape, 200% zoom, high contrast, VoiceOver/NVDA and keyboard-only operation; meet 4.5:1 normal-text and 3:1 control/non-text contrast.

### Required states and copy intent

| State | User feedback / action |
| --- | --- |
| Loading metadata | Stable six-pair placeholders; no fabricated favourites/completion. |
| Capture not completed | “Your session is still capturing.” Return to capture; no initialize/edit. |
| URL/image missing | Keep other photos visible; “This photo couldn't load.” Retry specific photo. |
| No picks/filter results | “No favourites here yet.” Show all photos; do not treat empty filter as missing captures. |
| Saving or failed mutation | Immediate local feedback + Saving/Not saved; retry retains desired state/request identity. |
| Partner update/conflict | Latest shared state + retained local changes; review choice, no silent overwrite. |
| Partner offline | Informational presence only; browsing/saving still possible while authorized. |
| Guest awaiting lock | Shared draft preview, host label, no suggestion Presence can elect a new host. |
| Finalized | “Locked by the host.” Both can preview/download; favourites remain separate. |
| Ending/ended | Confirm end stops edits; completed M4 photos/draft/final remain view-only until original expiry. |
| Near expiry | Show actual expiry/time left; proposed warnings at 5 minutes and 1 minute, without renewal claims. |
| Expired/access lost | Stop data requests, clear view caches, “Room access is no longer available.” Create new room; no promise room link restores identity. |
| Export failure | Explain missing source/connection/memory issue; retry specific prerequisite or use labelled smaller size. |

## 12. Privacy, cleanup and operations

- Service-role keys stay server-only. Neither opaque session/attempt refs nor room links authorize photo access. Origin checks complement HttpOnly/SameSite cookies; they are not replaced by cookie attributes.
- New RPCs re-authorize inside the database under the room lock. API prechecks are useful for errors, not final mutation authority. New table grants/final guards must be exercised against real `anon/authenticated/service_role` roles.
- Private signed URLs are bearer access to a particular object until expiry. Clip new TTLs to remaining room lifetime; existing issued links may have outlived a state change. Strong immediate revocation would need a protected byte proxy or object deletion, outside first-release assumptions.
- Do not add photos/config/captions/picks to public Realtime, application logs or analytics. Safe diagnostics: operation code, request ID, latency/count/status; redact Storage URLs and credentials. Presence labels/activity remain public room hints with existing limitations.
- Implement/deploy a trusted cleanup job **before promising any deletion SLA**. Extend the documented classic approach to expired rooms, capture image rows from abandoned/cancelled/partial attempts, gallery favourites, compositions/items and request receipts.
- Enumerate database-owned Storage paths first; delete via Storage API in bounded batches; retain retryable manifests until deletion succeeds; only then delete source/room metadata and cascade M4 tables. SQL cascade alone never removes Storage bytes. Never delete directly from `storage.objects`.
- Protect active/completed source refs from stale-upload cleanup; account for in-flight verification and use a grace period for abandoned attempts. Include orphan objects uploaded before a failed DB verification/metadata commit and recovery after partially completed cleanup.
- Choose and publish job cadence, grace period, alerting and retention envelope during deployment review; a 30-minute access window is not evidence of 30-minute physical deletion. Existing operational docs suggest a daily job but no such deployed job is verified here.

## 13. Test strategy and acceptance

Existing isolated capture/WebRTC tests remain necessary but insufficient. Add pure helper/contract tests in the current script style where appropriate; add real staging database/API/browser acceptance before release. Tooling dependencies, if any are later needed, require separate approval.

### Pure/isolated tests

- Canonical six-pair resolver: missing member/moment/image, foreign session, duplicate complete attempt, unfinished verified source, stable order/ref resolution.
- Favourite desired-state reducer/queue: rapid taps, false tombstones, absent version 0, independent photos, stale receipt, response-loss retry and same-identity tabs.
- Config/templates: exact counts, contiguous slots, no duplicate refs, paired canonical ordering, unknown presets/fields, caption/code-point limits, decorations, safe output bounds.
- Revision and request contracts: canonical fingerprint equality, reused ID with changed payload, no-op versions, stale snapshot/generation suppression, forged hinted revision cannot suppress valid refresh.
- Crop geometry: portrait/landscape/extreme source ratios, no stretching, preview/export normalized rectangles, bounded output dimensions/memory estimates.

### Real Postgres/RLS/API tests

- Apply 001–008 plus approved additive migrations to a clean staging DB; also exercise upgrade with existing complete/partial sessions and deliberately duplicated historical complete attempts.
- Verify all new tables/functions inaccessible to browser roles, composite FKs reject cross-session actor/image/item associations, config guards match frontend validation, and finalized rows/items resist direct service-write mistakes.
- Two capabilities independently favourite either owner's image; attempts to modify the other's actor row or use foreign refs fail. No actor override accepted in JSON.
- Race initialize/initialize, favourite/favourite same row, composition/composition, partner update/host finalize, edit/end, favourite/end and a transaction waiting across expiry. Exactly one permitted write/CAS outcome; no expiry grace from pre-lock clock.
- Lose response after a committed mutation, retry exact request after newer edits/lock/end: receipt replay must not reapply old state. Changed payload with old key fails. Receipts and data commit/rollback together; quota never evicts live deduplication evidence.
- Signed previews require current capability and canonical refs, batch max 12, remaining-lifetime TTL, generic foreign access errors, private/no-store/origin checks and no public object policy.

### Browser/two-device tests

- Complete capture on separately authorized A/B devices; gallery shows exactly twelve actual images and moment/owner labels. Refresh/deep-link with camera denied and verify no `getUserMedia()` or WebRTC lease claim occurs.
- Drop Broadcast while HTTP works: favourite/draft/final/end changes converge on the visible-page fallback poll (target within one 10-second interval plus request latency). Spoof/duplicate hints cannot change authority or freeze convergence.
- Expire URLs with gallery open; focus/online/per-photo retry restores eligible images without downloading all twelve after every mutation. Expired/cookie-replaced access stops reads/retries and clears UI caches.
- Simultaneous edits on two devices and same-identity tabs exercise explicit conflict UX; host locks precisely the reviewed revision. Guest/offline presence cannot acquire final authority.
- Test every template with portrait/landscape inputs, all supported filters/stickers/caption boundaries, exact generated-Blob preview/download parity, failed fetch/decode, Canvas memory failure, reduced-size fallback and revoked Blob URLs.
- Test iOS Safari, Android Chrome, desktop Chrome/Firefox/Edge/Safari where available: actual private Storage fetch/CORS, Canvas filters, long PNGs, native share capability/cancellation and download fallback. Verify an actual file manually, not just anchor invocation.
- Full classic regression: four-photo capture/review/retake/publication/editor/presets/host finalize/export and ended-room behaviour; preserve capture clock/lease/missing-side recovery with migration 008.
- Accessibility/responsive acceptance as specified above, including expiry messages and unsaved/conflict controls.

### Release gates

No public M4 write release until real DB authorization/concurrency tests pass. No final-export release until private image decoding/rendering and low-memory mobile acceptance pass. No deletion-timing claim until trusted cleanup is operationally verified. Build/lint/typecheck and `git diff --check` are implementation gates, not claimed completed by this plan.

## 14. Phases and decisions for approval

| Phase | Deliverable | Gate/dependency |
| --- | --- | --- |
| **P1 — recommended first** | Read-only camera-free gallery, canonical metadata, batched private preview URLs, recovery/expiry, scoped responsive styling. | Existing migrations 001–008 deployed/verified, valid completed source data, actual Storage/CORS and classic/camera regression. No new M4 persistence schema required. |
| **P2** | Individual persistent favourites, gallery revisions/receipts, invalidation/polling, real role/concurrency tests. | Approved proposed 009; historical integrity audit; retry contracts and consistent snapshot RPC. |
| **P3** | Single shared draft, selection/controlled presets, paired template first, conflict UI. | Approved proposed 010; versioned geometry/config; P2 convergence and idempotency. Add four-photo templates after paired baseline. |
| **P4** | Host CAS lock, generated PNG preview/export/share fallback, mobile memory/quality acceptance. | Immutable final guards, current-source permissions, actual browser rendering/device tests. |
| **P5** | Capture-aware cleanup deployment, full lifecycle/security/device regression, staged rollout and operational documentation. | Verified deletion retries/cadence, release gates, no public privacy overclaims. Cleanup planning runs in parallel with earlier phases. |

User-confirmed choices are settled; the following are **recommendations to approve**, not additional implemented decisions: ended completed-gallery read access, partner-visible individually owned picks, all-twelve paired default plus optional four-photo templates, favourite editing after M4 lock, immutable single final/no unlock, and client-rendered non-byte-identical PNG output. None changes the chosen temporary room lifetime or classic editor contract.
