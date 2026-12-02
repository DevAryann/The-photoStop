# Photobooth feature status matrix

**Date:** 2026-11-10 · **Updated:** 2026-12-02 (`16be8e1`) · **Status:** evidence-backed planning baseline; not deployment certification.

[Reassessment](PROJECT_REASSESSMENT.md) · [Vision/priorities](PRODUCT_VISION.md) · [Roadmap](MASTER_ROADMAP.md) · [Workflow](DEVELOPMENT_WORKFLOW.md)

## Classification rules

- **A — implemented and verified:** the specific stated boundary was exercised freshly. A helper/contract pass is not an end-to-end pass.
- **B — implemented but not fully verified:** source exists; live backend/browser/device or complete journey acceptance is missing.
- **C — partially implemented:** only part of the stated requirement exists, or a material gap remains.
- **D — not implemented:** no applicable implementation found in the inspected repository. A specification, enum value, proposal or empty promise is not implementation.

Priority: **L** launch-essential; **I** important post-launch; **O** optional; **N** unnecessary/removable from the release plan. N does not authorize deleting existing work. Proposed reductions/promotions require approval; see the vision's decision list. No broad user journey is rated A on isolated tests alone.

### Evidence key

All references are current source unless labelled historical/proposed. Test scripts were run freshly; database statements were inspected, not executed.

| Key | Evidence |
| --- | --- |
| PROD / DESIGN | [Original product](../PRODUCT.md) / [Original design](../DESIGN.md). Intent, not implementation. |
| ENTRY | [Landing](../../src/app/page.tsx), [create API](../../src/app/api/rooms/route.ts), [join API](../../src/app/api/rooms/join/route.ts), [code generation](../../src/lib/room-code.ts). |
| ROOM | [Room page](../../src/app/room/[code]/page.tsx), [room client](../../src/components/room/room-client.tsx), [capability](../../src/lib/capability.ts), [authorization](../../src/lib/room-validation.ts). |
| CLASSIC | [Classic camera](../../src/components/camera/camera-view.tsx), [local context](../../src/context/photo-strip-context.tsx), [editor](../../src/components/editor/photo-strip-editor.tsx). |
| SHARE | [Classic photo API](../../src/app/api/rooms/[code]/photos/route.ts), [sharing hook](../../src/hooks/use-shared-room-photos.ts), [shared strip](../../src/components/room/shared-photo-strip.tsx). |
| FINAL | [Classic finalize API](../../src/app/api/rooms/[code]/finalize/route.ts), [validation](../../src/lib/photo-strip-finalization.ts), [end API](../../src/app/api/rooms/[code]/end/route.ts), migrations 003/004. |
| CAP | [Synchronized view](../../src/components/camera/synchronized-capture-view.tsx), [contracts](../../src/lib/capture-session.ts), [loader](../../src/lib/capture-session-server.ts), [capture API](../../src/app/api/rooms/[code]/capture-session/route.ts), [image API](../../src/app/api/rooms/[code]/capture-session/image/route.ts), [JPEG parser](../../src/lib/jpeg.ts). |
| RTC | [Camera hook](../../src/hooks/use-camera.ts), [WebRTC hook](../../src/hooks/use-room-webrtc.ts), [dual stage](../../src/components/camera/dual-camera-stage.tsx), [signaling API](../../src/app/api/rooms/[code]/webrtc/signaling/route.ts), [ICE config](../../src/lib/webrtc-ice.ts), [origin guard](../../src/lib/webrtc-origin.ts). |
| LIVE | [Room Realtime hook](../../src/hooks/use-room-realtime.ts), [presence](../../src/lib/room-presence.ts), SHARE. |
| GAL | [Gallery route](../../src/app/room/[code]/gallery/page.tsx), [UI](../../src/components/gallery/capture-gallery.tsx), [client](../../src/components/gallery/capture-gallery-client.tsx), [resume](../../src/components/gallery/capture-gallery-resume.tsx), [CSS](../../src/components/gallery/capture-gallery.module.css). |
| GAL-S | [Gallery contracts](../../src/lib/capture-gallery.ts), [server](../../src/lib/capture-gallery-server.ts), [API helpers](../../src/lib/capture-gallery-api.ts), [metadata route](../../src/app/api/rooms/[code]/capture-session/gallery/route.ts), [preview route](../../src/app/api/rooms/[code]/capture-session/gallery/previews/route.ts). |
| GAL-C | [Metadata hook](../../src/hooks/use-capture-gallery.ts), [preview hook](../../src/hooks/use-capture-gallery-previews.ts), [preview cache](../../src/lib/capture-gallery-preview-cache.ts), [client contract](../../src/lib/capture-gallery-client.ts). |
| DB | [Migrations 001–009](../../supabase/migrations). No deployed history/grants audit performed; 009 is unapplied. |
| OPS | [Health endpoint](../../src/app/api/health/route.ts), [package scripts](../../package.json), [classic operational notes](../SHARED_PHOTO_STRIP_V1.md). |
| TEST | [Capture tests](../../scripts/test-synchronized-capture.mjs), [gallery tests](../../scripts/test-capture-gallery.mjs), [WebRTC tests](../../scripts/test-webrtc.mjs), [origin tests](../../scripts/test-webrtc-origin.mjs), [admission tests](../../scripts/test-room-admission.mjs), [request-security tests](../../scripts/test-room-request-security.mjs). 13 + 30 + 10 + 14 + 25 + 38 = 130 groups passed (2026-11-28). |
| M4 | [M4 proposal](../reconstruction/M4_ARCHITECTURE.md); future write/render contract suggestions, not implementation. |
| HIST | [M4.1 historical completion](../reconstruction/M4_1_COMPLETION_REPORT.md); build/Chromium claims not rerun. |

## 1. Entry, rooms and access

| Feature / requirement | Status | Evidence and actual boundary | Priority | Next work / gate |
| --- | --- | --- | --- | --- |
| Create room without account | B | ENTRY + DB: server capability generation/hash/cookie and atomic RPC. | L | P1 limits/request policy; P2 live SQL/API acceptance. |
| Manual room-code join | B | ENTRY + DB: normalized code, protected insertion/capacity, cookie after success. | L | P1 bounded request/admission policy; race and failure acceptance. |
| Two participants / immutable existing host | B | DB 001/003/005, ROOM; server-derived authority. | L | Real concurrent joins and role tests; never trust Presence host. |
| Cryptographic capability and HttpOnly cookie | B | ROOM/ENTRY: 256-bit token, SHA-256 hash, SameSite=Lax, production Secure. | L | Real cookie/security/header checks; no identity recovery claim. |
| Protected room/content access | B | ROOM, SHARE, CAP, GAL-S; code/ref alone does not authorize reads. | L | Actual foreign/expired/role/Storage tests. |
| Absolute creation + 30-minute lifetime | B | DB and ROOM/GAL: activity/download do not renew. PROD inactivity wording is stale. | L | Post-lock clock/provider expiry tests and truthful copy. |
| Waiting/active/ended UI and host end | B | ROOM + FINAL + DB 003; not the original exact completed/expired state model. | L | P2 lifecycle/access-loss regression. |
| Copy room code | B | ROOM: copy button, selectable read-only code, aria-live feedback (`0711dc8`, 2026-11-29). Physical clipboard/AT unverified. | L | P2 device clipboard + screen-reader check. |
| Copy invite/admission URL | D | No invite-copy control found; protected room URL is not fresh-member admission. | L | P1 public non-content admission surface and join POST. |
| Fresh-browser direct-link join | D | ROOM denies absent/foreign capability; no admission branch. | L | P1 explicit join action; no state-changing GET or weakened gallery guard. |
| Native invitation share | D | CLASSIC shares output files, not invitations. | O enhancement within P1 | Feature-detect and retain copy fallback if included. |
| Room unavailable / full / expired guidance | C | ENTRY/ROOM have generic denial/retry/back actions, not all original distinct errors. | L | Actionable generic wording without discovery leaks. |
| Cross-room cookie replacement warning | D | ENTRY replaces one site-wide cookie on successful create/join. | L | P1 confirm before replacement; never discard old access on failed join. |
| Same-cookie resume with camera denied | B | ROOM + GAL + GAL-C, freshly isolated in TEST. | L | P2 authorized real-device refresh/deep-link. |
| Lost-cookie / cross-device identity recovery | D | Single cookie; URL cannot recover participant identity. | N | Disclose limitation; no credential transfer/account redesign in launch. |
| Independent simultaneous rooms in one cookie jar | D | Single cookie replacement prevents independent credentials. | N | Do not promise multi-room support. |
| Create/join rate limits and resource quotas | D | ENTRY lacks limits; RTC signaling has separate DB limits. | L | P1 shared/multi-instance-safe policy, 429/backpressure acceptance. |
| Cryptographically generated discovery codes | B | ENTRY: `randomInt` from `node:crypto` (`c17e9ea`, 2026-11-24); admission/collision retry tested. Code space is still ~9,000 and rate limits are absent. | L | P1 approve code-space/admission policy; add multi-instance-safe limits. |

## 2. Camera, capture and transport

| Feature / requirement | Status | Evidence and actual boundary | Priority | Next work / gate |
| --- | --- | --- | --- | --- |
| Camera permission/live local preview | B | RTC + CLASSIC/CAP; single local stream owner, video/no audio. | L | Physical iOS/Android/desktop, permission and track cleanup. |
| Remote partner preview | B | RTC hook/stage with protected signaling/ICE. | L for remote journey | P2 TURN/NAT/media and lease turnover tests. |
| Front/rear camera switch | D | No device-switch control found in RTC/CLASSIC/CAP. | I | Separate stream/lease/permission acceptance; not advertised now. |
| Classic four-photo countdown/capture/review | B | CLASSIC/ROOM local images, thumbnails/review. | L regression | P2 complete classic journey and actual photos. |
| Classic sequence retake | B | CLASSIC/ROOM retake flow. | L regression | Confirm discard/confirmation/resource behavior on devices. |
| Countdown/shutter visual feedback | B | CLASSIC/CAP implement visual capture feedback. | L | Reduced motion, timing/readability/device checks. |
| Optional shutter audio/haptics | D | No sound/vibration implementation found. | O | Feature-detect/preferences if later justified. |
| Six moments / twelve persisted A/B source images | B | CAP + DB 005/007/008; verified-pair completion. TEST helper checks pass. | L | P2 real DB/upload/two-device acceptance. |
| Common-deadline synchronized scheduling | B | CAP + DB 008; normal 4–5s lead, three initial clock samples. | L | Physical alignment/background/throttling tests; no exposure-simultaneity claim. |
| Capture helper/timing contracts at tested boundary | A | TEST: 13 fresh capture groups exercise isolated functions/fixtures/source patterns. | L | Retain tests; broaden integration separately. |
| Missing-side retry / partial upload recovery | B | CAP + DB 007, five-second retry preserving verified side. | L | Drop connection/response, real Storage and lease races. |
| Synchronized completed capture restoration | B | ROOM + GAL no longer require camera/lease to discover completion. | L | P2 live cookie/session-change/ended behavior. |
| Complete synchronized retake-all/new-session review flow | D | Current targeted missing-side recovery is not completed-sequence retake-all. | O | Product decision and immutable-source/session contract needed. |
| WebRTC lease/generation/signal recovery | B | RTC + DB 006, isolated TEST passes. | L | Real same-member tabs, turnover, heartbeat/offline/TURN acceptance. |
| Signaling rate/inbox limits | B | DB 006 RPC limits, RTC payload validation. | L | Real role/load/backpressure execution. |
| Strict origin guard helper | A | RTC origin guard; 14 fresh isolated origin groups pass. | L | Other endpoints and actual proxy config are not thereby protected. |
| Protected ICE/TURN credential construction | B | RTC server env validation/HMAC/expiry; helper tests. | L | Actual deployed relay/network credentials; no secrets in browser except short-lived credentials. |
| Full image-decoding safety for all ingestion | C | CAP reads stored bytes/SOI/SOF dimensions; SHARE checks existence. Not a full decoder/pixel budget. | L | P2 bounded dimension/byte tests and approved full-decoding strategy. |

## 3. Gallery, persistence and collaboration

| Feature / requirement | Status | Evidence and actual boundary | Priority | Next work / gate |
| --- | --- | --- | --- | --- |
| Canonical six-pair source resolver | A | GAL-S + TEST: ordering, missing/foreign/unverified/ambiguous shapes freshly checked. | L | A covers resolver fixtures, not historical live data/SQL invariants. |
| Shared twelve-photo read-only gallery | B | GAL/GAL-S exist; HIST no longer just a proposal; TEST boundaries pass. | L | P2 real images/authorization/device acceptance; do not rebuild. |
| Camera-free result route/resume/handoff | B | ROOM/GAL/CAP verified-pair and pending-upload handoff; no camera/RTC in gallery. | L | P2 inspect actual tracks/lease requests during live transition/refresh. |
| Paired chronology and You/Partner labels | B | GAL-S safe A/B projection + GAL display. | L | Two real identities/devices and all twelve actual images. |
| Detail dialog/navigation/fit/actual size | B | GAL native dialog/keyboard controls; TEST + historical Chromium. | L | Fresh screen reader/genuine zoom/other engines/touch acceptance. |
| Metadata separated from signed previews | B | GAL-S GET has no URLs; protected preview POST resolves canonical refs. | L | Actual Storage/CORS/source grants. |
| Gallery TTL/clipping and preview-cache contracts | A | GAL-S/GAL-C helpers; TEST freshly exercises TTL/demand/retries/stale/disposal boundaries. | L | Provider clock/network/real UI still unverified. |
| Demand-batched signing/lazy images/per-photo retry | B | GAL-C/GAL-S/GAL; bounded cache, no app localStorage photo persistence. | L | P2 actual signing volume/errors/reconnect/expiry. |
| Gallery visible-page poll/focus/online recovery | B | GAL-C: 10s visible fallback, one in-flight request/backoff, access-loss clearing. | L | Missed events/BFCache/live expired cookie acceptance. |
| Ended-but-unexpired completed-gallery reads | B | GAL-S/GAL implement read-only access until original deadline. | L | P2 live end/expiry and classic isolation. Already implemented, not new M4 work. |
| Complete-attempt uniqueness enforced by DB index | D | DB lacks one-complete-attempt-per-moment partial unique index; resolver rejects ambiguity. | L integrity gate | P2 audit historical duplicates before approved additive index. |
| Individually owned persistent favourites | D | No table/write API/control; M4 only proposal. | I | P7 approved ownership/visibility/CAS/receipt semantics. |
| My/partner/both favourite filters | D | M4 proposal only; not source selection. | I | Never gate composition on favourite availability. |
| One persisted shared composition | B | `1e9e497`, 2026-12-01: [migration 009](../../supabase/migrations/009_capture_compositions.sql) adds `capture_compositions` (session PK, `config` jsonb, `revision`, `locked_at`); [composition route](../../src/app/api/rooms/[code]/capture-session/composition/route.ts) GET/PUT calls service-role `load_`/`save_capture_composition`. `69eb1bd`, 2026-12-02: [draft hook](../../src/hooks/use-capture-composition.ts) GETs the draft from the gallery and PUTs explicit saves. Boundary: SQL never executed against Postgres; no live read/write observed. | L | Live SQL acceptance; P4 source/slot editing. |
| Shared source selection and ordered slots | D | Gallery browsing is not composition; classic fixed sources do not satisfy this. | L foundation; four-image chooser I | P3 canonical paired items; optional explicit selection templates after approval. |
| Collaboratively persisted render configuration | B | `1e9e497`, 2026-12-01: `config` jsonb persisted per session with revisions and initialize-once in [migration 009](../../supabase/migrations/009_capture_compositions.sql); [contract](../../src/lib/capture-composition.ts) enforces the exact classic preset shape. `69eb1bd`, 2026-12-02: [client draft contract](../../src/lib/capture-composition-client.ts) builds and saves background, frame style, filter and caption; [draft editor](../../src/components/gallery/composition-draft.tsx) writes them on request. Boundary: isolated Node/mock tests only — no live SQL or second-browser save observed. | L | P2 live SQL + two-browser save; P4 source/slot config. |
| Conflict-safe concurrent edits and retry receipts | B | `1e9e497`, 2026-12-01: `save_capture_composition` compares `p_expected_revision` under room/session locks and returns `revision_conflict` with current revision/config; [route](../../src/app/api/rooms/[code]/capture-session/composition/route.ts) maps it to 409. `69eb1bd`, 2026-12-02: [reply parser](../../src/lib/capture-composition-client.ts) turns that 409 into an adoptable revision/config pair; [draft editor](../../src/components/gallery/composition-draft.tsx) shows Saved / Not saved / Conflict and a load-latest action. Boundary: no receipt table (cut by scope), no live concurrent-save acceptance; mocked calls and SQL text only. | L | P2 live concurrent-save acceptance; P4 real two-browser conflict run. |
| Live presence/disconnect indicators | B | LIVE/RTC advisory state and resubscription behavior. | L feedback | P2 spoof/dropped-hint/access-loss tests; not authorization. |
| Universal access-loss/missed-publication recovery | C | GAL recovery exists; LIVE ignores non-OK room polls; SHARE lacks continuous photo poll. | L | P1/P2 targeted terminal handling/reconciliation; do not generalize gallery guarantees. |
| Durable offline edits | D | No offline draft queue; source persistence is not offline editing. | N | Launch restores acknowledged state only. |
| Synchronized immutable host final lock | D | FINAL handles classic only; capture enum fields are not a composition lock. | L | P5 separate host CAS/final guards; no host transfer/unlock. |

## 4. Editor, preview, download and sharing

| Feature / requirement | Status | Evidence and actual boundary | Priority | Next work / gate |
| --- | --- | --- | --- | --- |
| Classic integrated local editor/live preview | B | CLASSIC one preview/control surface; four images only. | L regression | P2 actual journey; selectively reuse pure values/patterns. |
| Original 8–12-filter inventory | C | CLASSIC has four including Original. | L bounded / I expansion | P4 approve curated subset; do not claim original inventory complete. |
| Original 10–15-background inventory | C | CLASSIC has five backgrounds. | L bounded / I expansion | P4 approve subset. |
| Plain/polaroid/retro frame styles | B | CLASSIC/FINAL allow three frame treatments, not spatial layouts. | L bounded | P2/P4 preview/export parity. |
| Original freely placed 20–30 stickers | C | CLASSIC has five emoji options/eight fixed corner slots; no free transforms. | L fixed-slot / O transforms | P4 bounded decorations; larger asset inventory later. |
| Sticker drag/resize/rotate/layering | D | Not found in CLASSIC; M4 recommends fixed slots. | O | Dedicated touch/keyboard/history/render contract. |
| Caption/metadata footer | B | CLASSIC/FINAL: 80-character bounded caption and footer behavior. | L bounded | P2/P4 Unicode/wrapping/date/orientation/device checks. |
| General text-overlay tool | D | Footer caption is not arbitrary positioned text. | O | Original later-scope feature; not a launch prerequisite. |
| Bundled themes | D | No theme schema/control; frame style is not a theme. | I | Explicit preset action after scope approval. |
| Selectable spatial layouts | D | Classic fixed vertical geometry; no actual grid/collage selector. | I by default | P3/P4 four-image synchronized templates if approved; no classic cardinality change. |
| Undo/redo | D | No edit-history stack found. | I | Conflict-aware bounded history; explicit conflict recovery remains L. |
| Filter intensity | D | Presets only; no intensity slider. | O | Preview/export/persistence contract if added. |
| Unified synchronized composition editor | B | `16be8e1`, 2026-12-02: [strip preview](../../src/components/gallery/composition-strip-preview.tsx) renders all twelve cached photos in a fixed vertical strip using the draft's current filter, background, frame preset and caption, mounted by [composition-draft.tsx](../../src/components/gallery/composition-draft.tsx) with visibility demand shared through [the gallery client](../../src/components/gallery/capture-gallery-client.tsx); [preview helpers](../../src/lib/capture-strip-preview.ts) hold the classic filter values and frame tokens. `69eb1bd`, 2026-12-02: persisted background/frame/filter/caption controls in the same editor. Boundary: a DOM/CSS preview of signed preview URLs, not the export renderer; no photo selection/ordering, no lock; tests defined in `scripts/test-capture-strip-preview.mjs` were not recorded as run and no browser was used. | L | P5 lock and canvas render; P2 real-browser preview check. |
| Classic host final source/config pin | B | FINAL + DB 004 server validation/host authority. | L regression | Real guest/changed-source/concurrent-finalize/end acceptance. |
| Classic generated PNG preview/download | B | CLASSIC Canvas/toBlob/Blob preview/download. | L regression | P2 actual file inspection, CORS, memory/browser behavior. |
| Faithful crop/filter parity for variable-aspect classic sources | C | DOM cover versus Canvas stretched fixed 1080×810 frames. | L quality | P2 targeted geometry/filter fixes with tests; no unsupported print claim. |
| Classic native output file sharing/fallback | B | CLASSIC navigator.canShare/share with download fallback. | L regression | Actual supported/cancelled/unsupported mobile sharing. |
| Synchronized rendered final preview/PNG/download | D | No composition renderer/final artifact path. | L | P5 pinned inputs, shared geometry, bounded decode/output, actual Blob preview. |
| Exact generated-Blob preview for synchronized output | D | M4 proposed only. | L | Preview/download/share same generation; no CSS-only final promise. |
| View-only public result link/Open Graph | D | No public result route/access model; invitation and file sharing are different features. | O deferred | Separate privacy/retention/viewer authorization design. |
| QR invite / multiple export formats | D | Original V1.5 plans only. | O | After core invitation/output acceptance. |
| Print-quality output acceptance | C | Classic tall Canvas exists; synchronized JPEG sources capped 1600px/0.86; no accepted composed output. | L truthful quality | Define source-aware dimensions and inspect actual files; pixel height alone is not print certification. |

## 5. UX, security and operational readiness

| Feature / requirement | Status | Evidence and actual boundary | Priority | Next work / gate |
| --- | --- | --- | --- | --- |
| Responsive photo-led dark UI / scoped warm gallery | B | DESIGN, global CSS, CLASSIC/GAL breakpoint styles. HIST synthetic review only. | L | P2/P4/P6 real devices/reflow/keyboard/safe areas. |
| Accessible keyboard/dialog/label/error experience | C | GAL has focused dialog behavior/isolated regression; no full app screen-reader/keyboard pass. | L | P2/P4/P6 WCAG AA acceptance. |
| High-contrast global text/actions | C | Static tokens: tertiary/background 2.55:1; white/primary 2.75:1; white/secondary 3.22:1. | L | P1/P4 targeted role-aware contrast correction and rendered verification. |
| App-wide reduced-motion alternatives | C | GAL scoped support; global CSS has none. | L | P2/P4 inventory and informative nondecorative alternatives. |
| Truthful landing/progress/expiry copy | B | ENTRY rewritten to six moments/twelve photos/classic editor/30-minute rooms; room shows local deadline (`0711dc8`, 2026-11-29). No AT pass. | L | P2 rendered copy + device check; update again after P5 output ships. |
| Loading/empty/not-ready/photo-error/connection states | B | ROOM/CLASSIC/CAP/GAL state branches exist. | L | Live recovery/no-dead-end acceptance, not simply branch presence. |
| New collaborative saving/conflict/lock/export states | C | `69eb1bd`, 2026-12-02: [draft editor](../../src/components/gallery/composition-draft.tsx) announces Loading draft / Saving / Saved / Not saved / Conflict, plus locked, not-ready, expired and access-denied notices. Boundary: lock and export states absent; no screen-reader or device pass. | L | P4/P5 lock and export states; P2 announced-state device check. |
| Private JPEG Storage / closed browser DB grants | B | DB migration definitions and server routes. | L | P2 actual anon/authenticated/service-role and object-policy execution. |
| Uniform mutation origin/body/header protection | B | `room-request-security.ts` applied to room mutations (`c17e9ea`, 2026-11-24); 38 isolated groups pass. Deployed proxy origins unverified. | L | P2 real deployment Origin/Host/proxy checks. |
| Consistent remaining-room-lifetime read URL policy | C | GAL clips/rechecks; SHARE/latest capture use five-minute TTL. | L | P2 explicit expiry policy/provider testing. |
| Privacy-safe public hints/logging | C | GAL minimal safe logging; LIVE advisory public channels; older routes raw provider errors. | L | P1/P2 redaction and spoof/dropped-signal tests. |
| Capture-aware scheduled cleanup/orphan reconciliation | D | No deployed job evidenced; OPS proposal, SHARE opportunistic classic cleanup only. | L | Design P1/P2, implement/verify P6 before public retention promises. |
| Retry-safe classic superseded-object cleanup | C | Opportunistic cleanup exists but metadata-first deletion can leave orphans. | L | P2/P6 object-first retryable manifests, partial failure tests. |
| Verified deletion cadence/grace/SLA | D | Access expiry does not delete physical objects on schedule. | L | P0/P6 approve and observe operational retention envelope. |
| Comprehensive readiness / operational diagnostics | C | OPS health checks only public URL/key presence; not DB/Storage/TURN/schema. | L | P6 bounded internal readiness and alert/runbook acceptance. |
| CI/release/migration deployment gate | D | No established automated pipeline/release process found in audited repo. | L process | P6 approved process; provider/config changes separately authorized. |
| Fresh typecheck | A | `npx --no-install tsc --noEmit --incremental false` passed. | L validation | Rerun on each affected implementation slice; not runtime proof. |
| Fresh lint execution | A | `npm run lint`: 0 errors, 156 warnings. Not a warning-free result. | L validation | No unrelated skill-script lint cleanup; no new warnings in changed app files. |
| Fresh production build acceptance | B | HIST records success, not rerun here. | L implementation gate | Build in an approved writable environment before release. |
| Physical browser/device / real backend acceptance | D | Not performed in this reassessment; TEST/HIST cannot substitute. | L verification work | P2/P5/P6 authorized staging/device matrix. |
| Measured load time, output memory, capture/download success rates | D | Original targets unmeasured here; lazy/batched loading is implementation, not benchmark evidence. | L budgets / I funnel | Define method/sample, profile real devices; no invented score/percentage. |
| Minimal operational telemetry/product funnel | C | Some error logging exists; no established privacy-safe monitoring/funnel instrumentation. | L operations / I product | P6 safe error/health signals; product metrics only after approval. |

## 6. Deliberately deferred product families

| Original future/excluded capability | Status | Priority | Disposition |
| --- | --- | --- | --- |
| Accounts, profiles, personal permanent galleries, later re-edit | D | N this release | Original V2 possibility; temporary shared gallery is not an account gallery. |
| Premium content, paywalls/subscriptions/payment providers | D | N this release | Validate free core first; no payment groundwork now. |
| AI enhancement/background removal/style/sticker generation | D | N this release | New privacy/cost/latency commitment, not an unfinished capture feature. |
| Physical strips/merchandise/print fulfillment | D | N this release | Separate commerce/logistics/support product. |
| Public social gallery/feed/likes/comments/following/moderation/admin product | D | N this release | No public social or moderation product added; operational readiness is distinct from an admin dashboard. |
| 3+ participants, events/white-label/embed/B2B/custom room templates | D | N this release | No weakening of exact A/B capture/member contract. |
| Video/GIF/animation/music/streaming product | D | N this release | WebRTC partner preview exists, but is not a recording/audio/video-call product. |
| Advanced crop/rotate/color sliders/custom background uploads/layout builder | D | N this release | Shared renderer's aspect-preserving crop is internal geometry, not an advanced editing tool. |
| Localization, email/SMS invitations, native apps/PWA packaging | D | N this release | English web-first; links instead of notifications; reconsider only with demand. |
| Chat, gamification, NFTs/blockchain, extensions, developer API/custom domains | D | N | Preserve original exclusions; no relevant core-user value established. |

## Approval and verification notes

This matrix intentionally does not calculate a completion percentage: A helper, a partially implemented original inventory and a missing live acceptance gate have different weights. A/B status never means permission to skip release tests. Update rows only with a source change plus specific dated evidence; distinguish mocked, SQL-integrated, rendered-browser and physical-device results.

Review proposed priority reductions in [PRODUCT_VISION.md](PRODUCT_VISION.md) before implementation. No source, migration, policy, dependency, deployment, commit or push is authorized by this inventory.
