# M4 assessment: shared gallery and final composition

**Status:** planning only; implementation requires approval.

**Assessment date:** 2026-11-09.

**Baseline:** repository source and migrations `001`–`008_capture_pipeline_performance.sql`, not an assertion about the deployed database.

## 1. Outcome and agreed boundaries

M4 can reuse the authoritative six-moment capture model and its private JPEG objects. It needs a new post-capture gallery, persisted participant favourites, and a separate collaborative composition/editor/export flow. The twelve-image gallery is **not** an enlarged instance of the classic four-photo editor.

Confirmed product choices:

- **Shared edit, host lock:** both participants edit one shared composition. Only the existing, server-derived host can lock its final version. There is no host transfer, second final version, or unlock in M4.
- **Temporary access:** retain room access until the existing absolute expiry, **30 minutes after room creation**. Capturing, editing, finalizing, and downloading do not extend it. Permanent galleries/accounts are future scope.
- Preserve classic four-photo capture, review, retake, publication, editor, finalization, and export contracts.
- Use existing React/Next.js/Tailwind and native browser capabilities. Extend the visual language with scoped warm cream/subtle rose gallery surfaces; do not replace the global dark camera experience or introduce a UI library.

Detailed proposed contracts are in [M4_ARCHITECTURE.md](M4_ARCHITECTURE.md); work classifications, dependencies, and rollout gates are in [M4_FEATURE_MATRIX.md](M4_FEATURE_MATRIX.md).

## 2. Actual user journey today

1. A participant creates or joins a capability-protected room. The host and room-local participant identities are assigned by trusted database functions.
2. `RoomSession` initially uses local `viewMode = 'camera'` and `captureExperience = 'synchronized'`. The participant can instead choose the independent classic flow.
3. The synchronized flow uses the sole `useCamera()` stream and the `useRoomWebRtc()` client-generation lease. Each browser captures its own local camera, not the remote video.
4. Both participants become ready. Database RPCs schedule a common deadline, reserve two image rows, and verify stored JPEG bytes before completing a moment.
5. Six distinct complete moments produce six verified A/B pairs: twelve authoritative images. `room_capture_sessions.phase` becomes `completed`.
6. The UI ends at “Six moments, one shared session.” It has no gallery CTA/completion callback, favourite action, composition draft, or synchronized export.
7. Classic capture separately produces four local images, enters review/editor, publishes a four-photo manifest, and can be finalized by the host.

### Important recovery gap

In `src/components/camera/synchronized-capture-view.tsx`, initial loading, invalidation, and polling effects depend on `webrtc.clientLease`; initial clock/state loading also requires an active camera. Its camera-consent return precedes the completed-session return. After refresh, a completed synchronized session therefore does not currently recover into a camera-free gallery/result view.

M4 must discover durable completion outside that camera-gated component. Entering the gallery must stop the existing camera and release WebRTC, not request another stream or preserve a live camera just to read photographs. Route/view restoration cannot depend exclusively on local React state or Presence.

## 3. Source-grounded inventory

| Area | Existing source and behaviour | M4 implication |
| --- | --- | --- |
| Room orchestration | `src/components/room/room-client.tsx`: owns camera, synchronized/classic switch, classic review/editor, host dialogs, ended-room early return. | Add an isolated post-capture branch and camera-free restoration. Do not overload classic `viewMode`/finalization state. |
| Capture UI/pipeline | `src/components/camera/synchronized-capture-view.tsx`: six-moment progress, clock/deadline scheduling, Blob upload/retry, latest-pair preview, completion panel. | Reuse capture as-is; add a validated gallery handoff after authoritative completion. |
| Capture types | `src/lib/capture-session.ts`: six moments, capture phases/statuses, A/B state, JPEG/timing helpers. | Reuse capture correlation and limits; introduce distinct gallery/composition types. |
| Protected capture APIs | `src/app/api/rooms/[code]/capture-session/route.ts` and `image/route.ts`: capability authorization, same-origin mutation validation, service-role RPCs, actual JPEG verification. | Reuse protection patterns; post-capture edits must not require the camera lease. |
| Capture projection | `src/lib/capture-session-server.ts`: loads six ordered moment summaries; signs only the highest-index complete attempt's verified pair for five minutes. | Earlier pairs lack URLs. Add separate batched gallery preview signing, not twelve-image signing to capture polling. |
| Persisted images | `capture_images`: internal UUID, session/attempt/member relationship, status, dimensions, bytes, capture timestamp, random private Storage path. | Already enough source metadata; no image re-upload or duplicate source manifest is needed. |
| Room authorization | `src/lib/room-validation.ts`, `src/lib/capability.ts`: hash cookie capability, derive member/host, reject expired/foreign access; authorize waiting/active/ended rooms. | Reuse entry checks; new transactional read/write contracts must explicitly check lifecycle and DB-clock expiry. |
| Realtime | `src/hooks/use-room-realtime.ts`: public Broadcast/Presence, validated hints, protected room refresh, subscription recovery, 15-second room fallback poll. | Extend invalidation plumbing, not public database access. Presence is advisory and spoofable. |
| Classic sharing | `src/hooks/use-shared-room-photos.ts`, `src/app/api/rooms/[code]/photos/route.ts`, `shared-photo-strip.tsx`: fixed four-photo manifest, signed download, stale-response/Blob cleanup, publication recovery. | Reuse techniques, not the four-photo hook/manifest wholesale. Classic photos API rejects ended rooms. |
| Classic editor | `src/components/editor/photo-strip-editor.tsx`: inline presets/filter CSS, controlled actions, caption wrapping, native dialogs, Canvas PNG preview/download/share. | Extract small pure values/helpers and controlled controls with regression tests. Build a new template renderer. |
| Classic local state | `src/context/photo-strip-context.tsx`: in-memory photos/edits and Blob URL ownership. | Not a server-persisted collaborative draft and not a suitable twelve-image gallery store. |
| Classic finalization | `src/lib/photo-strip-finalization.ts`, `/api/rooms/[code]/finalize`, migration 004: host pins a four-photo source set and render config on `rooms`. | Keep untouched. M4 needs independent final-lock metadata and RPCs. |
| Styling/tooling | `src/app/globals.css`, editor option/preview UI, `docs/DESIGN.md`, `package.json`. | System fonts, 4px spacing, restrained radii, accessible controls already exist. Cream `#faf8f3` and rose `#fde8e8` are current editor presets. No required new runtime dependency. |

### What “reuse the editor” does and does not mean

Reusable candidates: existing background/filter/style/sticker preset values, option-selector interaction patterns, caption measurement/wrapping, native `<dialog>` focus/close patterns, Canvas-to-Blob preview, download and Web Share fallback, and disciplined Blob URL cleanup.

Not reusable unchanged:

- The renderer checks `photos.length !== 4`, uses fixed `1080 × 810` image frames and four-photo output height, maps stickers with `slot % 4`, and provides eight fixed corner positions.
- The DOM uses `object-cover`, whereas Canvas stretches the image into a 4:3 destination. Synchronized input aspect ratios vary; M4 must use aspect-preserving crop geometry in both previews and export.
- Classic editor settings are local until host finalization. They are not synchronized draft edits.
- Existing “strip styles” (`plain`, `polaroid`, `retro`) are not multi-photo layouts. Themes and freely draggable/resizable stickers described in older product docs are not implemented features.

## 4. Verified migration baseline

| Migration | Relevant responsibility | Boundary to retain |
| --- | --- | --- |
| `001_initial_rooms.sql` | Rooms/participants, capability hashes, absolute 30-minute expiration, protected create/join, closed browser access. | Room code is discovery, not authorization. |
| `002_shared_photo_strips.sql` | Four-photo `room_photo_sets`; private JPEG-only `room-photos` bucket, maximum `10485760` bytes/object. | No public Storage policies; no PNG source upload required for M4. |
| `003_host_controls.sql` | Trusted immutable host ownership, room end RPC, ended-room photo mutation protection. | Reuse host identity/end authority; serialize new writes against end. |
| `004_photo_strip_finalization.sql` | Validated classic config and atomic `rooms.finalized_*` pin; classic photo mutations become read-only. | Never use these fields or `/finalize` to lock synchronized compositions. Respect an existing classic room-wide lock when authorizing M4 writes. |
| `005_authoritative_capture_sessions.sql` | Current session, exact A/B membership, six moments, attempts/images, relationship/verified-pair constraints, revision triggers, random object keys. | Reuse source of truth, closed RLS and internal IDs. |
| `006_secure_webrtc_signaling.sql` | Protected signaling inboxes/messages, single-client generation leases, lease claim/renew/release. | Essential during capture; not an M4 edit permission. |
| `007_synchronized_capture_v1.sql` | Adds `completed`, opaque attempt IDs, unfinished-attempt uniqueness, missing-side recovery, readiness/pair-completion/clock RPCs. | Capture remains completed while M4 progresses independently. |
| `008_capture_pipeline_performance.sql` | Normal scheduling lead uses latest verified-pair RTT, bounded to 4–5 seconds including visible three-second countdown. | Do not regress the timing-critical polling/signing path. Missing-side recovery still uses migration 007's five-second schedule. |

The baseline has uniqueness for `(attempt_id, participant_id)` images and for an unfinished attempt per moment. It does **not** have a partial unique index guaranteeing only one **complete** attempt per moment. RPC scheduling ordinarily avoids that state. New gallery reads must fail safely on ambiguous completed pairs; a proposed additive integrity index must first audit historical data, not silently choose/delete duplicates.

## 5. Persistence and private preview reality

- Twelve verified source images and all six moment associations already survive refresh in Postgres/Storage, provided the room/capability are still valid.
- `CapturePhotoState` exposes position, upload status and `capturedAt`, not image IDs, dimensions, bytes, or URL expiry. Gallery metadata needs its own safe projection.
- Existing opaque attempt ID plus A/B position can identify a photograph in protected APIs. These are non-authorizing references, resolved server-side into existing image rows; exposing new relational image UUIDs is unnecessary.
- Paths are generated as `capture-sessions/<opaque-session-uuid>/<random-uuid>.jpg`. Explicit relational IDs/paths are omitted from capture JSON metadata, but a signed Storage URL itself necessarily contains its path. Do not claim URLs are path-free or confidential after delivery.
- Read URLs currently last five minutes. There is no explicit expiry metadata or comprehensive gallery URL cache/refresh-on-image-error mechanism.
- Source now caps the longest image edge at **1600 px**, encoding JPEG at **0.86**. A large/lossless PNG composition cannot restore discarded detail.
- The capability is a 256-bit server-generated token, SHA-256 hashed in the database, delivered in `session_capability`: HttpOnly, SameSite=Lax, production Secure, path `/`, cookie max age 30 minutes.
- Joining/creating another room replaces the single capability cookie. A room link alone does not recover a lost participant credential; M4 cannot promise cross-device recovery, identity transfer, or simultaneous independent rooms in the same cookie jar.
- API authorization expiry is not physical deletion. Signed URLs already issued and decoded/downloaded bytes cannot be recalled from participants' devices.

## 6. Documentation drift: code wins

| Claim/document | Observed source | Planning consequence |
| --- | --- | --- |
| M3 describes five initial clock/state samples. | Capture UI takes three initial clock samples and uses dedicated `?clock=1` and `?capture=1` paths. | Preserve focused clock/state work. |
| M3 describes unconditional five-second scheduling. | Migration 008 uses 4–5 seconds for normal attempts; missing-side recovery remains five seconds. | Include migration 008 in regression/deployment requirements. |
| M3 describes native-size JPEG at 0.92. | `capture-session.ts` and capture UI downsize longest edge to 1600 and encode at 0.86. | Export quality claims must be source-aware. |
| M3 describes 2.5-second polling. | UI uses selective 2-second recovery/10-second idle polling and 15-second clock refresh. | Gallery gets independent low-frequency polling; no capture-loop expansion. |
| M3 describes only session ID/revision Broadcast. | Actual payload is `{sessionId, revision, sourcePosition, attemptId}`; listener suppresses own-position echoes/deduplicates. | New gallery listener cannot copy self-echo suppression blindly: same participant's other tab must converge. |
| M3 broadly describes persisted private previews. | Loader signs only the latest/highest-index completed pair. | Twelve-image gallery needs new preview loading. |
| Old product docs describe inactivity expiry and 30 minutes after completion. | SQL sets `expires_at = created_at + 30 minutes`; activity/downloads do not renew it. | Display absolute deadline and warn users to download. |
| Old product/architecture docs describe themes, layouts, draggable stickers, collaborative editing or broad persistence. | Current four-photo editor/local context implement only a subset. | Classify these additions as new work, not completed reuse. |
| Operational notes describe cleanup. | Latest classic ready sets are cleaned during publication; no scheduled expired-room/capture-object cleanup job is implemented here. | Do not promise deletion timing until a trusted job is deployed and verified. |

The older `README.md`, `docs/ARCHITECTURE.md`, `docs/DATABASE.md`, `docs/PRODUCT.md`, and milestone documents remain unmodified in this planning task.

## 7. Missing M4 functionality and recommended approach

| Gap | Recommendation |
| --- | --- |
| Completed-session access | Dedicated gallery read APIs and camera-free bootstrap/navigation; validate six complete pairs before exposing the gallery. |
| Individual favourites | Persist desired boolean state for `(session, actor, image)` with row versions. Either actor can favourite either member's photo. Show self/partner/both picks; only the caller can change their own picks. |
| Shared selection/draft | One versioned composition per session, ordered same-session source-image references, persisted validated render settings. Favourites are suggestions, not automatic edits. |
| Concurrent edits | Explicit favourite state + per-row compare-and-swap; full composition revision compare-and-swap; durable request receipts for response-loss retries. No silent last-writer-wins or first-release CRDT. |
| Final lock | Host-only transaction pins the exact acknowledged composition revision and source items. Separate from capture phase/classic finalization. |
| Export | Template geometry shared between DOM preview and Canvas; selected-image-only fetch/decode; bounded pixel/memory budget; generated PNG preview reused for download. |
| Room end/expiry | Proposed M4 ended state is read-only until absolute expiry. No edits/initialization/lock after end. Expired/credential-lost rooms deny further reads/signing. |
| Realtime/recovery | Minimal post-commit invalidation + authoritative GET; regular visible-page poll and focus/online/resubscribe recovery; URL refresh separate from metadata edits. |
| Privacy/cleanup | Retain closed RLS/private Storage. Add trusted capture-aware object cleanup before cascading metadata deletion, with retries and explicit retention wording. |

## 8. Validation performed and limits

The assessment inspected source, migration definitions through 008, existing M1/M2/M3/shared-strip documentation, representative design tokens and controls, and isolated test scripts.

Executed against this baseline:

- `npm run test:capture`: **13 groups passed**.
- `node scripts/test-webrtc.mjs`: **10 groups passed**.
- `node scripts/test-webrtc-origin.mjs`: **14 groups passed**.

These scripts transpile helpers into isolated Node/VM contexts and include source/SQL-pattern assertions. They do **not** execute migrations/RLS/RPCs against Postgres, decode actual images in browsers, prove Storage/CORS configuration, or verify physical two-device synchronization/export behaviour. No live database changes, browser/device acceptance, build, lint, or deployment verification are claimed by this assessment.

No source, migrations, dependency manifests, database configuration, or existing docs were changed. No commit/push was made. The pre-existing modification to `supabase/.temp/cli-latest` is unrelated and must be preserved.

## 9. Recommendation

Approve the design before implementation. Start with **P1: a read-only, camera-free twelve-image gallery** using existing capture metadata/private objects, separate batched URL loading, expiry-aware recovery, and classic regression tests. This validates the highest-risk integration and access path before introducing write schemas, favourite concurrency, collaborative editing, or final export.
