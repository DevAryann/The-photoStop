# Photobooth product vision and scope

**Date:** 2026-11-10 · **Status:** proposed replacement planning baseline; user approval required.

[Reassessment](PROJECT_REASSESSMENT.md) · [Roadmap](MASTER_ROADMAP.md) · [Feature inventory](FEATURE_STATUS_MATRIX.md) · [Workflow](DEVELOPMENT_WORKFLOW.md)

## 1. Product promise

**Two people turn a shared camera moment into a personal keepsake, privately and without signing up.**

Keep the original emotional intent: playful, intimate, premium, nostalgic and effortless. The user should experience one continuous session, not a collection of camera, gallery and editing demos. Photos are the hero; the technology and UI recede.

Primary users remain couples, friends and family creating shared memories together or remotely. Mobile cameras are the primary capture context; desktop is also supported. Solo use is a secondary opportunity, not a reason to weaken the two-member synchronized contract. Do not market the two-member flow as solo-ready until separately designed and accepted.

## 2. What is settled versus proposed

| Category | Contract |
| --- | --- |
| Original intent to preserve | Anonymous two-person rooms; low-friction invitation; capture/review; one integrated customization interface; preview; reliable download; private temporary processing; web-first and mobile-first. |
| Confirmed evolution | Six synchronized moments with local A/B captures (12 sources), separate from classic four-photo capture. Both members edit one shared composition; existing server-derived host alone locks final, without transfer/unlock/second final. Absolute expiry is creation + 30 minutes. |
| Implemented today, pending live acceptance | Protected read-only twelve-image gallery, camera-free refresh/resume, ended-but-unexpired completed-gallery reads; classic independent editing/PNG/file sharing. |
| Proposed launch scope for approval | Paired all-twelve keepsake first; bounded shared customization; client-rendered PNG; invitation admission improvements; optional four-image composition templates later. No public result links or mandatory favourites for launch. |
| Explicitly unresolved | Final template set, admission strength, output quality/budgets, draft-download policy, retention SLA, supported-browser release matrix and handling of classic as a user-facing alternative. |

The older [M4 architecture](../reconstruction/M4_ARCHITECTURE.md) is a useful contract reference, not a requirement to build every proposed table/feature. In particular, favourite-first sequencing is not required. Do not silently convert recommendations into confirmed user decisions.

## 3. Intended release journey

```text
Create room → invite partner → join/admission → camera setup
→ six synchronized moments → shared twelve-image review gallery
→ create/open one shared composition → customize together
→ host reviews and locks → actual generated PNG preview → download/share file
```

1. **Entry:** one obvious create/join action. Invitation links lead to admission, not denied content or automatic GET mutation. Returning authorized members resume without consuming another participant slot.
2. **Room:** explain the two-member limit and actual deadline. Ask before replacing a capability for another room. Presence is informational, not authority.
3. **Camera:** request permission when capture needs it, not when browsing completed results. Clear denied/unavailable/connection recovery states; no promised rear-camera toggle until it works.
4. **Capture:** six ordered moments, two genuine local source photos per moment. Show readiness/countdown/progress; permit safe missing-side recovery. Do not claim hardware-perfect simultaneity.
5. **Review:** reuse the existing gallery. Both see identical canonical sources with opposite You/Partner labels. Detail/fit/actual-size views remain available; no camera needed to revisit.
6. **Composition:** initialize once and open the same saved draft thereafter. Proposed default is all six pairs in chronological order. Any four-image template requires deliberate selection/order, never silent first-four or favourite-driven replacement.
7. **Customize:** one preview and bounded filter/background/frame/caption/decoration controls. Both can edit; acknowledge save state and explicitly resolve concurrent changes. No claim of lossless offline editing.
8. **Final:** host locks exactly the saved revision reviewed. Guest can view/download but cannot take over host authority. Clearly warn that lock is irreversible and expiry is not renewed.
9. **Output:** show the actual generated Blob and use it for download/share. A file-share cancellation is not failure of the composition; download remains available. Do not claim the browser has saved a file just because it initiated a download.
10. **End/expiry:** completed synchronized reads remain view-only after end until the original deadline. No new edits/locks after end; no new protected data delivery after expiry. Downloaded/cached bytes cannot be recalled. Cleanup timing is a separately verified operational promise.

Classic remains an explicit four-photo alternative with its own source/state/finalization rules. Do not deprecate/remove it during this plan or route synchronized photos into its context. Decide its long-term discoverability only after usage evidence and explicit approval.

## 4. Feature priorities

**L — launch-essential:** needed for the promised safe end-to-end release. **I — important post-launch:** useful next, not a prerequisite. **O — optional:** demand-led. **N — unnecessary/removable from this release's plan:** omit/defer; this is not permission to delete code.

| Scope | Priority | Rationale / bounded release choice |
| --- | --- | --- |
| Anonymous create/join, two-member capacity, protected resume | L | Fundamental journey and privacy. No account gate. |
| Copy code, copy admission link, recoverable invitation errors | L | Original invitation promise is currently incomplete. Native invitation sharing is progressive enhancement with copy fallback. |
| Admission rate limits, cryptographic generation, same-origin/body controls | L | Opening a waiting room grants real participation; the small code space needs an explicit admission threat decision. |
| Actual six-moment capture/TURN/gallery/device acceptance | L | Already implemented does not mean accepted. Validate rather than rebuild. |
| Clear access deadline, terminal recovery, camera shutdown | L | Short lifetime and privacy require honest recovery/resource handling. |
| One persisted shared composition, conflict-safe saves | L | Confirmed shared-edit intent moves this from original V1.5 into this release. |
| One paired twelve-image template | L (proposed) | Simplest complete default preserving all shared moments. Requires approval of layout/size. |
| Four-photo strip/grid synchronized templates and selection/reorder | I by default | Useful original keepsake formats, but not prerequisites to the paired flow. Promote only if approved launch scope requires them. Still separate from classic. |
| Curated filter/background/frame controls, caption and bounded stickers | L (bounded proposal) | Preserve customization identity without the original large inventory. Reuse current proven preset semantics where suitable. |
| Existing-host-only immutable lock | L | Confirmed collaborative authority; DB enforcement, not just a disabled button. |
| Faithful generated PNG preview/download; file-share fallback | L | Core keepsake outcome. Client rendering is a proposal, not a byte-identical cross-browser guarantee. |
| Accessibility, responsive/error states, verified cleanup/readiness | L | Essential trust/operability; not a final cosmetic pass. |
| Individually owned favourites and partner pick visibility | I | Helpful review personalization, not shared source selection. Visibility/lifecycle still require approval. |
| Camera switch | I | Original camera feature; device UX and stream/lease effects need dedicated acceptance. Do not advertise prematurely. |
| Undo/redo and conflict-aware edit history | I | Valuable editor safety; does not replace CAS/conflict resolution. Explicit conflict recovery is required at launch. |
| Bundled themes and larger curated asset/preset inventory | I | Extend only after core customization/output is good. Theme is an explicit preset action, not a new editor subsystem. |
| Free sticker drag/resize/rotate, layering and general text tool | O | Higher touch/keyboard/concurrency/export complexity; fixed slots and caption provide an initial alternative. |
| Filter intensity, optional sound/haptics, QR invites, extra output formats | O | Nice enhancements with fallbacks; no new architecture just for these. |
| Public view-only result links/Open Graph previews | O, deferred | Original sharing prose conflicts. Adds a distinct viewer authorization/privacy/retention model; file sharing satisfies launch. |
| Minimal privacy-safe operational telemetry | L for errors/health; I for product funnel | Measure necessary failures without photos/credentials/PII. No dashboard/product analytics dependency for launch. |
| Thumbnail derivatives/Workers/canonical server rendering | O | Introduce only after real performance or identical-artifact requirements justify them. |
| Accounts, persistent personal galleries, premium packs/payments | N for this release | Original V2 possibilities; incompatible with keeping the initial release small and temporary. Reconsider only after demonstrated repeat usage. |
| AI, physical fulfillment, public feeds, moderation products, B2B/events, groups | N for this release | Separate cost/privacy/support/product commitments, not unfinished core work. |
| Chat, gamification, blockchain/NFT, native apps/extensions/developer platform | N | Original exclusions or no demonstrated value for the core keepsake journey. |

Reducing preset counts, themes, transformable stickers and launch templates is a **recommendation requiring approval**, not fulfillment of the original inventory. The status matrix keeps those gaps visible.

## 5. Experience quality

- Preserve dark, photo-led camera theater and scoped warm gallery/keepsake surfaces; no global rebrand, paid fonts or UI-library requirement.
- Invite/join should be task-led; gallery lets the photos lead; composition tools emphasize clear preview, selection, save/conflict state and final authority.
- Prefer fewer well-tested presets to a crowded palette. Fixed decoration anchors are an explicit scope reduction, not “drag-and-drop support.”
- Every waiting/loading/error/permission/conflict/export/expiry state needs a clear next action. Never put a working-looking button in front of an unimplemented endpoint.
- Target WCAG AA with real keyboard/screen-reader/reflow/contrast checks, reduced-motion alternatives, 44px touch targets, readable labels and safe-area/keyboard handling.
- Preview/export must agree on crop, order, orientation, filters, frames, caption and decoration positions. Export resolution must reflect the 1600px/JPEG source, not a promise of recovered 4K or unspecified print quality.

## 6. Privacy contract

No account required; no public room photos; no permanent gallery in this release. Room codes/opaque refs discover/identify but do not replace capabilities. A newly admitted participant is authorized to that room, so admission strength matters.

Room access ends at creation + 30 minutes. Reconnect, capture, lock, download and signing do not extend it. Explain that creating/joining another room can replace access in this browser. No cross-device identity recovery is promised.

Signed URLs/tokens are bearer access with expiry and provider limitations; previously delivered bytes/downloads cannot be revoked. “Private” is not “never stored.” Publish actual temporary Storage processing and a separately approved cleanup/deletion envelope only after operational verification. Do not log or broadcast photographs, capabilities, private URLs, captions or picks.

## 7. Success and launch acceptance

Launch is a proven journey, not a feature count or a historical green build:

- Separately authorized participants can create/join, capture six moments, see twelve correct images, open/edit the same persisted composition, observe explicit conflicts, host-lock the reviewed revision, and receive a faithful actual output file.
- Refresh/offline/reconnect/missed Broadcast/URL expiry recover committed state without camera access for results or silent overwrites.
- Guest/foreign/expired callers cannot acquire authority or receive new protected content; actual SQL/RLS/Storage and admission controls are tested.
- Supported phone and desktop devices pass output, permission, responsive and accessibility acceptance; capture/TURN works across real networks.
- Cleanup retries/orphans and readiness/release procedures are operationally accepted. All unresolved launch risks have an owner and disposition.

Original completion/load/capture/download/reuse targets remain hypotheses. Define event meanings, consent/privacy, device/network sample and measurement method before quoting percentages. In particular, an initiated download is not a confirmed file receipt, and time spent editing is not necessarily satisfaction. Prefer observed completion, actual file inspection, few recovery dead ends and qualitative desire to use/share again.

## 8. Decisions requested before implementation

1. Approve default synchronized journey, classic separation, and paired-all-twelve launch template versus requiring four-image templates immediately.
2. Approve bounded launch customization instead of the original full inventory; confirm whether favourites/undo/themes are post-launch.
3. Approve admission policy: larger code space and/or stronger invite mechanism versus explicitly accepted code-join risk with robust limits. A host-approval workflow is not assumed.
4. Approve client-rendered PNG and measured dimensions/memory budgets; decide whether draft download is omitted (recommended) or clearly labelled.
5. Approve file sharing without public result URLs and acknowledge single-cookie/no credential-transfer limitations.
6. Assign staging/device acceptance and operations owners; approve retention cadence/grace/SLA and supported-browser matrix before release.

Then authorize [P1](MASTER_ROADMAP.md#p1--truthful-room-entry-invitations-and-safety-baseline) only. This document does not start implementation or authorize the remaining phases automatically.
