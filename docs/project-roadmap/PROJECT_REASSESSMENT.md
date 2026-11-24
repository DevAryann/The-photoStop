# Photobooth project reassessment

**Date:** 2026-11-10 · **Status:** planning deliverable; awaiting user review.

This reassessment replaces stale readiness assumptions, not the original specifications or existing implementation. It authorizes no application changes, migrations, configuration, deployment, commits, or pushes.

## 1. Outcome

Photobooth has a substantial working foundation, but is **not yet evidenced as launch-ready for its intended end-to-end collaborative journey**. The correct response is to finish and validate that foundation, not restart the product.

- Anonymous room capabilities, host controls, classic four-photo capture/editor/export, protected WebRTC, authoritative synchronized capture, private JPEG persistence, and a camera-free twelve-image gallery exist in source.
- The **default synchronized journey stops at read-only browsing**. Shared selection/composition, collaborative editing, host final lock, and synchronized output/download do not exist.
- Classic has an independent local editor/export, not a reusable twelve-photo collaborative editor. Its existence does not close the default-flow gap.
- Invitation controls and direct-link participant admission are missing. Copying a protected room URL into a fresh browser currently produces denial, not joining.
- Fresh isolated checks pass, but deployed SQL/RLS/Storage, TURN, physical devices, complete classic journeys, and actual downloaded-file quality remain unverified.
- Admission abuse controls, consistent request protection, reliable cleanup, privacy wording, and release/operations evidence are launch gates, not cosmetic follow-ups.

**Recommended first implementation:** [P1: truthful room entry, invitations, and safety baseline](MASTER_ROADMAP.md#p1--truthful-room-entry-invitations-and-safety-baseline), after scope approval. Then validate existing capture/gallery before introducing collaborative persistence. Do not rebuild the gallery or require favourites before composition.

## 2. Evidence and authority

### How to read this assessment

1. Original specifications establish the intended experience.
2. Later explicitly confirmed decisions establish deliberate evolution.
3. Current source/migrations establish what is implemented, not what is deployed or accepted.
4. Fresh tests establish only the boundaries they actually exercise.
5. Completion reports are historical evidence, not independent proof of current readiness.
6. Proposal-only choices remain recommendations requiring approval.

The full feature-by-feature A–D inventory is [FEATURE_STATUS_MATRIX.md](FEATURE_STATUS_MATRIX.md). Priority and future product boundaries are in [PRODUCT_VISION.md](PRODUCT_VISION.md); implementation contracts are in [MASTER_ROADMAP.md](MASTER_ROADMAP.md).

| Document | Role and important drift |
| --- | --- |
| [Original product](../PRODUCT.md), especially §§3–4, 8–12, 14–15 | Anonymous two-person capture → unified customization → preview → download/share. Four photos, extensive presets/layouts/stickers; synchronization/recovery originally later scope. Inactivity expiry and sharing sections contradict other sections. |
| [Original design](../DESIGN.md) | Premium/playful, nostalgic, photo-led dark foundation; system fonts, restrained spacing/radii, mobile-first and accessibility. Some token/button examples do not meet their own contrast/target requirements. |
| [Original architecture](../ARCHITECTURE.md) | Simplicity, browser processing, server security, privacy, incremental delivery. Its proposed file tree, minimal persistence, and public-route language are not today's implementation. |
| [Original database](../DATABASE.md) | Capability-based access and creation + 30-minute expiry already appear here. Minimal two-table/no-photo-storage proposal is superseded by migrations. Some lifecycle/inactivity prose is inconsistent internally. |
| [M1](../AUTHORITATIVE_CAPTURE_SESSION_M1.md), [M2](../DUAL_CAMERA_M2.md), [M3](../SYNCHRONIZED_CAPTURE_M3.md) | Authoritative paired capture and transport evolution. M3 timing/output/polling details drift from source and migration 008. Manual acceptance remains required. |
| [Classic sharing](../SHARED_PHOTO_STRIP_V1.md) | Private four-photo Storage/publication contracts. Scheduled cleanup is documented, not implemented or operationally verified here. |
| [M4 assessment](../reconstruction/M4_ASSESSMENT.md), [architecture proposal](../reconstruction/M4_ARCHITECTURE.md), [matrix](../reconstruction/M4_FEATURE_MATRIX.md) | Confirm shared edit/existing-host-only final lock and absolute lifetime. Their claims that the gallery/resume are missing are now stale. Favourite visibility/templates/rendering details are proposals, not settled implementation. |
| [M4.1 completion report](../reconstruction/M4_1_COMPLETION_REPORT.md) | Read-only gallery implemented on 2026-11-09; expressly awaits live acceptance. Historical build/Chromium results are useful but not rerun in this assessment. |

**Confirmed later decisions to preserve:** one shared composition editable by both members; only the existing server-derived host locks final; no host transfer/unlock/second final; room lifetime remains creation + 30 minutes; classic stays separate. Current ended-but-unexpired completed-gallery reads are implemented, even though older M4 proposals describe them as future work.

## 3. Actual architecture

### Technology and boundaries

[package.json](../../package.json) declares Next.js 16.3.1, React 19.2.8, TypeScript 5, Tailwind 4, Supabase JS/SSR and ESLint. Installed versions/deployed artifacts must be rechecked when implementing. There is no justification for a new framework, state library, image service, UI library, CRDT, or microservice merely to finish this release.

```text
Landing create/manual join → protected Next room route + HttpOnly capability
  ├─ default synchronized: one local camera + protected WebRTC transport
  │    → DB-authoritative six moments → private verified A/B JPEG rows
  │    → protected camera-free gallery (12 images; currently read-only)
  └─ explicit classic: four local photos → review/local editor
       → private four-photo publication + host-pinned classic final → Canvas PNG

Server routes → service-role Supabase queries/RPCs → closed browser DB grants
Public room Broadcast/Presence → hints only → protected HTTP reconciliation
Private Storage → authorized signed upload/read credentials → participant browser
```

- [Room page](../../src/app/room/[code]/page.tsx) defaults to synchronized. `?experience=classic` selects the independent classic branch. Durable completion is loaded before mounting camera consent; completed rooms offer gallery resume.
- [Room orchestration](../../src/components/room/room-client.tsx) owns the camera and capture/editor transitions. [use-camera](../../src/hooks/use-camera.ts) is the stream owner; [use-room-webrtc](../../src/hooks/use-room-webrtc.ts) handles transport/client-generation leases.
- [Synchronized UI](../../src/components/camera/synchronized-capture-view.tsx), [capture contracts](../../src/lib/capture-session.ts), and [capture server loader](../../src/lib/capture-session-server.ts) use authoritative timing/state rather than trusting Presence or local photo counts.
- [Gallery route](../../src/app/room/[code]/gallery/page.tsx), [server loader](../../src/lib/capture-gallery-server.ts), [gallery UI](../../src/components/gallery/capture-gallery.tsx), [metadata hook](../../src/hooks/use-capture-gallery.ts), and [preview cache](../../src/lib/capture-gallery-preview-cache.ts) already implement camera-free reads, canonical pairs, detail viewing, demand-batched signing, and bounded recovery.
- [Classic context](../../src/context/photo-strip-context.tsx) holds in-memory editor state. [Classic editor](../../src/components/editor/photo-strip-editor.tsx) assumes four images and fixed slot geometry. It is not collaborative persistence.
- [Classic finalization](../../src/lib/photo-strip-finalization.ts) and its [API](../../src/app/api/rooms/[code]/finalize/route.ts) pin a four-photo source/config on `rooms`. A synchronized composition must have a separate lifecycle; do not repurpose classic final fields or capture phase.

### What is already valuable

Keep server-derived identity/host authority, source-image immutability, private Storage, camera/lease ownership, safe opaque references, metadata/URL separation, gallery fail-closed integrity checks, and bounded stale-response/URL recovery. Reuse small pure contracts/control patterns rather than copying the entire classic editor or extending timing-critical capture polling to all twelve sources.

### Maintainability

At inspection, room orchestration was about 1,048 lines, classic camera 805, synchronized camera 871, classic editor 1,092, and WebRTC hook 1,510. These are concentrated change risks, not evidence that a rewrite is needed. Extract a small tested helper/controller only when a phase needs it. Preserve behavior first; avoid speculative shared abstractions across classic and synchronized flows.

## 4. Database reality

Repository migrations are evidence of intended schema/security, **not a deployed schema audit**. Later definitions override earlier functions; read 001–008 as a sequence.

| Migration | Implemented responsibility |
| --- | --- |
| [001_initial_rooms.sql](../../supabase/migrations/001_initial_rooms.sql) | Rooms/participants, hashes, protected create/join, capacity and absolute expiry. |
| [002_shared_photo_strips.sql](../../supabase/migrations/002_shared_photo_strips.sql) | Classic four-photo manifests; private `room-photos`, JPEG-only, 10 MiB/object; closed browser access. |
| [003_host_controls.sql](../../supabase/migrations/003_host_controls.sql) | Trusted immutable host and room end; later create/join definitions. |
| [004_photo_strip_finalization.sql](../../supabase/migrations/004_photo_strip_finalization.sql) | Validated classic config, atomic final source pin, read-only publication guards. |
| [005_authoritative_capture_sessions.sql](../../supabase/migrations/005_authoritative_capture_sessions.sql) | Session/member/moment/attempt/image tables, relationships, verified-pair checks, revisions, server object keys. |
| [006_secure_webrtc_signaling.sql](../../supabase/migrations/006_secure_webrtc_signaling.sql) | Protected inbox/message RPCs, leases, rate/inbox limits. |
| [007_synchronized_capture_v1.sql](../../supabase/migrations/007_synchronized_capture_v1.sql) | Completed capture, opaque attempt refs, readiness, scheduling/completion/retry/clock RPCs. |
| [008_capture_pipeline_performance.sql](../../supabase/migrations/008_capture_pipeline_performance.sql) | Normal capture scheduling lead bounded to 4–5 seconds using verified-pair RTT. Missing-side retry remains five seconds. |

There are **no favourite, composition, ordered composition-item, or collaborative mutation-receipt tables**. Read-only gallery needs no new persistence schema. Future composition metadata should reference existing verified images, not re-upload them or enlarge `room_photo_sets`.

Integrity and concurrency gates:

- Gallery requires exactly six moments, one complete attempt per moment, and one verified image for each actual A/B member. The resolver rejects missing/foreign/ambiguous sources rather than choosing a newer duplicate.
- DB has image/member uniqueness and unfinished-attempt uniqueness, but no partial unique index for one **complete** attempt per moment. Audit historical data before an additive index; stop for an explicit remediation decision if duplicates exist. Never silently delete history.
- Several signaling/capture RPCs initialize `v_now := clock_timestamp()` before a `FOR UPDATE` wait (006/007). Test waiting across expiry and lease turnover in actual Postgres, then move relevant checks to fresh post-lock time. This is a source-grounded race concern, **not a demonstrated exploit**.
- Verify grants, RLS, service-only execution, trigger behavior and migration upgrade in an authorized disposable environment. Mocked Supabase responses and SQL regex checks do not execute those rules.

## 5. Journey and feature gaps

### Room entry and invitations

[Landing](../../src/app/page.tsx) calls [create](../../src/app/api/rooms/route.ts) or [manual join](../../src/app/api/rooms/join/route.ts), then navigates into a protected room. [Room UI](../../src/components/room/room-client.tsx) asks users to share the code, but has no room-code clipboard, invite-link copy, or native invitation action. The room page denies fresh browsers without a matching capability. A direct invitation needs a **public non-content admission surface and protected join POST**, not weakened content authorization or a state-changing GET.

One `session_capability` cookie is used across the site. Successfully creating/joining another room replaces it. Existing links do not restore lost identity, transfer it to another device, or support independent simultaneous rooms within one cookie jar. Explain and confirm replacement; do not claim account-like recovery.

### Capture and review

- Classic: four local photos, countdown, thumbnails, review/retake and local editor exist. Camera switching, optional sounds and haptics were not found; do not advertise them.
- Synchronized: six common deadlines, twelve verified local A/B captures, missing-side retry and persisted recovery exist. Uses three initial clock samples, local decoded video frames, 1600px longest edge and JPEG quality 0.86. Scheduling alignment does not prove simultaneous hardware exposure.
- Gallery: all twelve canonical images, paired order/owner labels, camera-free deep-link/refresh, detail dialog/navigation, expiry notices and image-error recovery exist. It is read-only; it is not a persistent account gallery or an output composition.

### Customization and output

Classic implements four filters including Original, five backgrounds, three **frame styles**, five emoji options/eight fixed corner slots, and an 80-character caption. It does not implement the original 8–12 filters, 20–30 free-transform stickers, 10–15 backgrounds, 4–6 themes, selectable spatial layouts, or undo/redo. Frame styles are not layouts; a footer caption is not a general text tool.

Classic generated PNG preview/download and native file sharing exist. DOM photo preview uses cover cropping while Canvas stretches variable-aspect sources into fixed 1080×810 frames. Test portrait/landscape geometry, filtering, orientation, captions/emoji, CORS, memory, and actual saved files on devices. Do not equate a successful anchor click with a file received by the user.

No synchronized selection/order, persisted shared draft, live editor state, final composition lock, composed preview, download or file sharing exists. This is the largest product-completion gap. Build the paired composition foundation before optional selection templates and favourite personalization; never pass twelve images into classic context.

## 6. Security, privacy and operational risks

| Severity | Finding/evidence | Required response |
| --- | --- | --- |
| Launch blocker | [Code generator](../../src/lib/room-code.ts) uses `Math.random()` and approximately 9,000 combinations; create/join have no rate limiting. Code alone cannot read existing content, but successfully joining a waiting room grants a participant capability. | Use cryptographic randomness, multi-instance-safe admission limits/quotas and collision handling. Approve whether a larger code space or stronger invitation admission is needed; cryptographic RNG alone does not increase entropy. |
| Launch blocker | Strict origin/JSON/streamed-byte controls exist in signaling/gallery and some capture mutations, not consistently in create/join/classic photos/end/finalize/capture creation. | Establish an endpoint-specific same-origin/body/header policy, including credential-issuing routes. Test real deployment proxy origins; SameSite=Lax is not a complete policy. |
| Launch blocker | [JPEG parser](../../src/lib/jpeg.ts) checks SOI/SOF dimensions, not full decoding. Synchronized image verification downloads stored bytes; classic publication checks existence rather than actual JPEG bytes. | Bound dimensions/decoded-pixel budgets and test malformed/truncated/high-dimension inputs. Define a full-decoding strategy with approval if it needs a dependency; never label a header parse as proof of decodability. |
| Launch blocker | No scheduled capture-aware expired-room/object cleanup, orphan reconciliation, deletion SLA or verified job. Classic opportunistic cleanup may remove manifests before object deletion succeeds. | Design early, implement and operationally test retryable manifests/object-first deletion before release. DB cascades do not remove Storage bytes. |
| Major | Gallery clips signing TTL to remaining lifetime with DB-clock checks. Classic/latest-pair previews remain five minutes. Signed upload-token lifetime is provider-controlled and unverified here. | Bring delivery policies into an explicit common retention model; verify provider TTLs/CORS. Already-issued credentials and cached/downloaded bytes cannot be instantly recalled. |
| Major | Public Broadcast/Presence can be observed/spoofed; identity and permissions must come from protected HTTP/DB. [Room hook](../../src/hooks/use-room-realtime.ts) ignores non-OK room polling results. | Test forged/dropped hints and terminal access loss; fail closed and stop protected work on lost access. Do not make Presence authoritative. |
| Major | Classic [sharing hook](../../src/hooks/use-shared-room-photos.ts) refreshes on signals/resubscribe/manual retry, not continuous photo polling. | Verify missed-publication recovery; add bounded reconciliation only where needed. Do not claim universal polling recovery. |
| Major | Older routes log raw DB/provider errors; logging posture is less consistent than gallery. | Minimize/redact diagnostics; no capability, private URLs/paths, images, captions or picks in logs/analytics/public hints. |
| Major | [Health route](../../src/app/api/health/route.ts) only checks two public environment values. | Separate liveness from trusted readiness: required server configuration, schema/RPC compatibility, dependencies and actual TURN/Storage acceptance. Do not expose secrets or build an expensive public probe. |
| Major | Deployment migration history, actual bucket/policies, TURN/proxy origins and CI/release process are not verified. | Authorized staged verification and release checklist; no production-readiness claim from source inspection. |

“Anonymous” means no account required, **not** that photographs are non-personal or there is no data processing. “30-minute access” is application authorization, **not** physical deletion at exactly 30 minutes. Publish only an approved, tested retention envelope (access deadline + cleanup cadence/grace/retry limits). Private URLs are bearer credentials and contain object paths after delivery.

## 7. UX, design, accessibility and performance

Preserve the product's photo-led dark camera identity and scoped warm cream/rose gallery. A premium result depends more on clear entry, correct ownership, honest states and faithful output than extra decoration or a global redesign.

Verified static issues:

- [Landing](../../src/app/page.tsx): “Capture four moments … download in seconds” and “4 photos • Unlimited rooms” do not describe the default six-moment read-only flow. Update shipped claims first; advertise composition/download only when accepted.
- [Global tokens](../../src/app/globals.css): `#4a5563` against `#0a0e14` is about **2.55:1**. Where used for meaningful normal text/placeholders, this is below 4.5:1. Disabled/inactive content has different requirements; inspect actual use.
- Pure white against `#4a9eff` is about **2.75:1**; against `#ff4a7d`, **3.22:1**. Normal white text fails 4.5:1; the blue endpoint also fails 3:1 for large text. These static solid-color calculations are not a rendered gradient/background measurement.
- Global reduced-motion handling is absent while gallery has scoped handling. Inventory camera/countdown/hover/transition motion and preserve informative state feedback while removing unnecessary animation for reduced-motion users.

Required acceptance: keyboard/focus/label/error behavior, dialog containment/return, readable expiry/save/conflict states, 44px targets, 320px reflow, actual 200% browser zoom, landscape/keyboard/safe-area behavior, screen readers, forced colors and reduced motion. The original design's 40px icon example conflicts with its 44px target rule.

No fresh rendered-browser audit, accessibility score, bundle/profile measurement, load-time claim or device performance pass is asserted. Gallery demand-batching/lazy loading and bounded cache recovery are good foundations. Measure real sources/network/device memory before adding thumbnails, Workers, WebGL or other optimization systems. Original <2s/3G and >95%/>98% success targets remain hypotheses until the sample and measurement method are defined.

## 8. Fresh validation and limitations

Executed during this reassessment, against the inspected working tree:

| Command | Fresh result | What it does not prove |
| --- | --- | --- |
| `npm run test:capture` | **43 groups passed:** 13 synchronized capture + 30 gallery. | Real Postgres/RLS/Storage, full browser journeys or hardware capture. |
| `node scripts/test-webrtc.mjs` | **10 groups passed.** | Deployed TURN/NAT/device transport. |
| `node scripts/test-webrtc-origin.mjs` | **14 groups passed.** | Production forwarded-host/origin behavior. |
| `npx --no-install tsc --noEmit --incremental false` | **Passed.** | Runtime behavior; no incremental artifact was requested. |
| `npm run lint` | **0 errors, 156 warnings.** | Warning-free code or UI acceptance. Most warnings are bundled skill scripts; application warnings include deliberate hard navigation/classic `<img>`. |

**67 test groups total**, not 67 live integration tests. Scripts use isolated helpers/VMs, mocked boundaries, and source/SQL-pattern assertions. They were inspected before execution; no live DB/network/camera test was run through them.

Historical M4.1 report: production build passed, 20 Chromium assertions passed, synthetic desktop/mobile gallery review and unauthorized smoke checks. **Not rerun here.** Synthetic responses, emulated viewports and CSS zoom do not establish physical cameras, real authorized Storage, Safari/Firefox, screen readers or genuine browser zoom.

Not freshly run: production build, dev server, browser/device acceptance, DB commands/migrations, deployment, dependency installation, live schema/RLS/CORS/TURN checks. A build was deliberately excluded because it writes `.next` and potentially generated files; historical success is not fresh evidence.

Before the document additions, working-tree status matched the supplied baseline: modified `supabase/.temp/cli-latest`; untracked `docs/reconstruction/M4_ARCHITECTURE.md`, `M4_ASSESSMENT.md`, `M4_FEATURE_MATRIX.md`. These are preserved user work. Final document link/whitespace/scope results are reported in the handoff rather than inferred from this assessment.

## 9. Recommended recovery plan

Approve [the proposed product scope](PRODUCT_VISION.md), then implement one accepted slice at a time using [the workflow](DEVELOPMENT_WORKFLOW.md):

1. **P0:** agree decisions, evidence limits, environments and acceptance owners.
2. **P1:** truthful room entry/invites and admission/request-safety baseline; define cleanup requirements early.
3. **P2:** live-validate existing capture/gallery/classic; targeted timing/integrity/image/privacy/recovery fixes.
4. **P3:** separate persisted shared composition and source selection, with conflict-safe writes/reconciliation. No favourite prerequisite.
5. **P4:** bounded unified customization with shared preview/export geometry and accessible controls.
6. **P5:** host locks reviewed revision; both render/preview/download a bounded, faithful PNG.
7. **P6:** verified retention cleanup, readiness, device/security regression and controlled release.
8. **P7:** demand-led enhancements; no automatic expansion into accounts, payments, AI or social products.

No credible percentage-complete or fixed delivery date follows from current evidence. The first estimate should follow P0 scope and P2 live-system findings. Review these five documents before authorizing implementation.

## 10. Documentation handoff verification

- Exactly the five requested Markdown files exist in `docs/project-roadmap/`; no extra file was created there.
- Read-only document validator: **132 local links and 3 heading anchors resolved; no missing targets, trailing whitespace or missing final newlines.**
- Phase-contract validator: **8 phases, all 80 required fields present** (objective, current state, work, files/systems, DB, security, automated/manual testing, completion and dependencies).
- `git diff --check`: **passed**. Untracked document whitespace was checked separately by the document validator because ordinary Git diff does not include untracked files.
- Working-tree scope: only the five planning files added; the pre-existing Supabase temp modification and three untracked reconstruction documents remain. No application source, migration, dependencies, configuration or original specifications changed by this task; nothing staged, committed, pushed or deployed.
