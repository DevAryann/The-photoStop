# M4 feature matrix and implementation plan

**Status:** planning only; all new work awaits approval.

**References:** [Assessment](M4_ASSESSMENT.md) · [Architecture and contracts](M4_ARCHITECTURE.md).

## 1. Classification and phase key

- **REUSE:** functionality already exists; preserve it or extract a small compatible helper. Does not mean the entire proposed feature is implemented.
- **FE:** new frontend work (including controlled extraction/adaptation).
- **API:** new/extended protected server endpoint, projection or RPC integration.
- **DB:** additive migration/RPC/integrity changes required for persistence.
- **FUTURE:** intentionally outside initial M4; not a hidden dependency.

Features can have multiple classifications. **P1:** read-only gallery; **P2:** favourites/recovery persistence; **P3:** shared composition; **P4:** host lock/export; **P5:** operational hardening/release. The planning task itself creates no source, migration or dependency changes.

## 2. Feature-by-feature matrix

| Feature | Class | Existing foundation / new work | Phase | Dependencies, risks and acceptance |
| --- | --- | --- | --- | --- |
| Six synchronized moments / twelve source images | REUSE | Existing capture moments/attempts/images, verified complete-pair constraints, migration 008 scheduling. | Baseline | Check actual deployment through 008. No source re-upload/recapture or capture polling expansion. |
| Canonical completed gallery source set | REUSE + API | Existing images/dimensions/time; new safe complete-pair resolver/projection. | P1 | Exactly six unambiguous complete A/B pairs; exclude failed/partial history; foreign refs never resolve. |
| Camera-free post-capture handoff | FE + API | Existing single `useCamera` owner and completion state; add durable bootstrap/resume/navigation. | P1 | Current completion UI is camera/lease-gated. Stop stream/release WebRTC only after server confirms completion; refresh with denied camera works. |
| Protected gallery route/deep-link | FE + API | Existing room Server Component/cookie guard patterns; new `/room/[code]/gallery`. | P1 | View restored from durable state, not Presence/local mode. Wrong/expired cookie gets generic unavailable state. |
| Six-pair responsive photo presentation | FE | Existing photo/grid/button patterns, spacing/system fonts; new grouped gallery. | P1 | Twelve images with moment/owner labels, no masonry chronology loss, no horizontal overflow at narrow/zoomed sizes. |
| Warm cream/subtle rose keepsake styling | REUSE + FE | Current cream/rose presets; scoped gallery tokens and contrast-checked dark ink/action states. | P1–P4 | Preserve global dark capture design; no new theme/UI/font dependency, excessive gradients or romantic clutter. |
| Image detail dialog | REUSE + FE | Existing native dialog preview/focus patterns; new individual source view/navigation. | P1 | Explicit close/focus return, keyboard/touch navigation, no nested dialog/buttons. |
| Batched private preview signing | REUSE + API | Private JPEG bucket and five-minute signing pattern; new max-12 ref endpoint. | P1 | Full gallery currently lacks earlier pair URLs. Clip new TTL to remaining room lifetime; explicit expiry/per-entry failures, no path input. |
| Preview cache/URL refresh/Blob cleanup | REUSE + FE | Classic stale-response and object URL ownership techniques; new independent cache hook. | P1 | Deduplicate near-expiry/error refresh, lazy-load, bound retry, clear on access loss. Metadata edits must not refetch all sources. |
| Individual persistent favourites | FE + API + DB | No existing favourite persistence. Add actor/image boolean rows, versions/tombstones and desired-state PUT. | P2 | Actor derived from cookie, any source owner eligible, only own picks writable; refresh restores committed picks. |
| Self/partner/both pick indicators and filters | FE + API | Server-derived A/B labels; new authorized pick projection/filter UI. | P2 | Picks visible only in protected gallery; public Broadcast contains none. Heart and composition selection are separate controls. |
| Favourite concurrency and response-loss retries | FE + API + DB | Existing idempotent capture methods provide patterns, not M4 contract. New per-row CAS/queue and request receipts. | P2 | Rapid taps/same-identity tabs; late old retry cannot undo newer pick. False tombstones avoid version-reset/ABA. |
| Independent gallery revision/snapshot | API + DB | Capture has revision triggers; add separate gallery revision and consistent read RPC. | P2 | Do not mutate capture revisions/phases. Snapshot revision must match read items/picks/config. |
| Gallery Broadcast invalidation and fallback polling | REUSE + FE + API | Existing public room channel/subscription/focus patterns; new minimal gallery event/10-second visible poll. | P2 | Untrusted hints, no private picks/config/URLs, same-identity tab updates, forged high revisions cannot block recovery. |
| Shared composition initialize/get | FE + API + DB | No synchronized draft. One composition per session and idempotent explicit initialization. | P3 | Both initialize concurrently → one default draft; reopening never resets partner edits. Gallery GET remains read-only. |
| Persistent ordered source selection | FE + API + DB | Existing capture source rows; new composition item slots/composite FKs. | P3 | Sources from same canonical complete session only; unique photos, contiguous slots, exact final template count. |
| “Paired six” all-twelve layout | FE | New versioned template geometry/renderer; reuse frame/preset semantics only. | P3 | Two columns × six moment rows, canonical A/B order, source aspect-preserving crop. Recommended default/first template. |
| Four-image strip and 2×2 layouts | FE | New M4 templates, not classic editor conversion. | P3 follow-on | Explicit four-source selection, no silent truncation of twelve; switching four-template layouts preserves order. |
| Accessible selection/reordering | FE | Existing labelled button/control conventions; new slot chooser/move controls. | P3 | Tap/keyboard equivalent; drag not required. Favourite filter never automatically changes output. |
| Preset filters/backgrounds/frame styles | REUSE + FE | Values/filter definitions currently inline in classic editor and finalization helpers; extract pure/controlled pieces carefully. | P3 | Separate validated M4 schema; no classic config change, no broad refactor prerequisite. Browser filter parity must be tested. |
| Caption wrapping/plain text | REUSE + FE + API + DB | Existing caption/Canvas measurement pattern; new versioned shared field. | P3 | Proposed 80 code-point limit with TS/SQL parity; bounded footer; no HTML/control-character input. |
| Fixed-corner stickers | REUSE + FE + API + DB | Existing emoji presets, fixed-corner concept; M4 uses template-aware slot/corner placements. | P3 follow-on | Proposed max 8 overall; no `% 4` reuse. Emoji/OS rendering may differ; no arbitrary asset URLs. |
| Shared draft save/conflict experience | FE + API + DB | New revision CAS, receipts, saved/dirty buffers and deliberate conflict review. | P3 | No silent last-writer-wins/rebase, no durable offline promises, incoming updates never discard local unsaved work. |
| Host-only immutable final composition | REUSE + FE + API + DB | Reuse immutable existing host identity and dialog patterns; new composition-only finalize RPC/guards. | P4 | Lock exact reviewed revision, source/config pin atomic. Guest/Presence cannot finalize; do not set classic `rooms.finalized_*`. |
| Final preview/download on both devices | FE + API | Stored final source/config projection plus new Canvas render; reuse Blob preview/download patterns. | P4 | Exact generated PNG preview uses same Blob as download; sources must all decode. No permanent hosted final artifact. |
| Aspect-preserving preview/export renderer | REUSE + FE | Canvas and filter helpers reused selectively; new geometry/crop renderer. | P3–P4 | Current classic Canvas stretches. New DOM/Canvas geometry agrees across portrait/landscape sources; pinned renderer version. |
| Bounded PNG export/memory fallback | FE | Native Canvas/toBlob; new selected-only fetch/decode/output budgets. | P4 | Starting budget 8 MP/8192px edge; validate mobile. Downscaled 1600px JPEG detail cannot be restored by PNG. |
| Native file sharing/download fallback | REUSE + FE | Existing browser file share/download patterns. | P4 | Feature detect `canShare`; user gesture/cancellation, iOS/Android actual file checks. No new public photo link. |
| Absolute expiry warnings | FE + API | Existing SQL/capability expiry; new safe deadline/DB-time projection and warnings. | P1–P5 | 30 minutes from creation, not inactivity/download. Cookie replacement/loss ends recoverability; no renewal. |
| Ended completed-gallery read access | FE + API | Base capability helper accepts ended; current room UI/classic photos do not show results after end. | P1–P5 | Proposed M4-specific view-only access to original expiry; all new writes blocked. Classic ended behaviour unchanged. |
| Mutation authorization and lifecycle race guards | REUSE + API + DB | Existing service-only/capability/origin/RLS patterns; new in-RPC room locks/fresh DB clock. | P2–P4 | Serialize against end/classic finalize; expiry sampled after lock; cross-session input rejected; final rows/items immutable. |
| Capture/gallery-aware retention cleanup | API + DB | Existing documented classic cleanup approach; no implemented scheduled capture job. Extend trusted job/metadata cascade and operational deployment. | P5; design early | Storage API delete before metadata cascade; abandoned attempts/orphans/retries, protect active final refs. Verify cadence before deletion SLA. |
| Contract/helper regression tests | REUSE + FE + API + DB | Existing isolated scripts/pattern checks; add pure M4 tests. | Every phase | Passing scripts does not prove SQL/RLS/browser behaviour. Re-run capture/WebRTC/classic regressions. |
| Real DB/API/two-device/mobile acceptance | FE + API + DB | New staging integration and physical browser/device evidence. | Every phase/P5 | Separate capabilities, concurrent edits/lock/end/expiry, missing Broadcast, Storage/CORS, filters/decode/memory/accessibility. |
| Permanent/account galleries, identity recovery | FUTURE | Requires authentication, new retention/authorization/product model. | Later | Explicitly not M4; temporary-room choice is settled. |
| Public result links/cloud final PNG | FUTURE | Would require new protected sharing grants/artifact storage and revocation rules. | Later | Do not infer from current native file share; no public object policy. |
| Themes/custom layouts/full sticker manipulation | FUTURE | New bundles/geometry/transforms, not current completed functionality. | Later | Avoid blocking usable preset templates with advanced editor scope. |
| Custom crop, per-photo tuning, undo/redo, multiple drafts/unlock | FUTURE | Requires new operation/history/product contracts. | Later | One shared draft/immutable final only; first release uses centered cover crops and global presets. |
| Server/deterministic byte-identical rendering | FUTURE | Canonical fonts/assets/filter implementation and server artifact lifecycle. | Later | Client Canvas v1 does not promise identical PNG bytes across devices. |
| Thumbnail derivatives/image transformations, Worker render, durable outbox/CRDT | FUTURE | Optional performance/concurrency infrastructure. | Later | Not assumed to be supported/deployed; only introduce on measured need and approval. |

## 3. Proposed database and API change summary

**Read-only P1:** dedicated protected gallery metadata GET and preview batch POST over existing capture rows/private JPEGs; camera-free route/refresh. Existing source projection lacks the earlier ten URLs and URL expiry metadata. No new M4 persistence table required for this first slice.

**Proposed 009:** `capture_gallery_state`, `capture_image_favourites`, `capture_gallery_mutation_requests`, `capture_images(session_id,id)` unique constraint, audited one-complete-attempt-per-moment integrity index, consistent snapshot and desired-state favourite RPCs. All browser table/function privileges remain closed.

**Proposed 010:** `capture_compositions`, `capture_composition_items`, versioned config validation/final immutability, initialize/CAS update/host CAS finalize RPCs, snapshot extension. Do not alter classic `room_photo_sets`, `/photos`, `/finalize`, `rooms.finalized_*`, or capture completion semantics.

**New route family:** `/api/rooms/[code]/capture-session/gallery` plus `/previews`, `/favourites`, `/composition`, `/composition/finalize`. The architecture defines bodies, revisions, request receipts, failures and origin/no-store rules. Final output is a client PNG; no PNG Storage migration is required.

## 4. Dependency graph and rollout gates

```text
Verified deployed 001–008 + completed source shape + private Storage
  └─ P1 camera-free read-only gallery + preview lifecycle + classic regression
       └─ P2 approved 009 + favourites + consistent snapshot + receipts + polling
            └─ P3 approved 010 + shared draft + paired template + conflict UX
                 └─ P4 immutable host lock + actual-Blob preview/PNG + file fallback
                      └─ P5 full lifecycle/device/security/cleanup verified release

Capture-aware cleanup design and staging test preparation start during P1;
their release verification is not deferred until after privacy claims ship.
```

| Phase | Acceptance before proceeding |
| --- | --- |
| P1 | Twelve canonical images load under both capabilities; refresh/deep-link without camera; earlier pairs sign privately; expiry/image retry works; no capture/classic regression or new public policy. |
| P2 | Picks persist independently across refresh/tabs; rapid toggles settle correctly; response-loss retries never replay stale edits; real RLS/RPC/source-FK/race tests pass; missed Broadcast recovers by poll. |
| P3 | One initialize winner; shared acknowledged draft restores; template/source/config constraints enforce in DB; concurrent edits produce reviewable conflict, not overwrite; selection/preset controls accessible. |
| P4 | Guest cannot lock; concurrent edit forces host rereview; final config/items immutable; both devices generate a complete valid PNG with exact generated preview, aspect/caption/filter parity and memory fallback. |
| P5 | Clean deployment/upgrade, build/typecheck/lint/tests, full two-device/mobile/classic/accessibility matrix, end/expiry/cookie loss, private Storage/CORS and capture-aware cleanup retries/cadence verified. |

Use scoped rollout flags with separate read/write/export enablement if needed; disabling M4 UI must not revert/delete capture data or bypass server permissions. Confirm migration drift and historical data before applying additive constraints. Flags/defaults/configuration are proposed future work, not changed in this task.

## 5. Principal risks and dependencies

| Priority | Risk/dependency | Mitigation / decision |
| --- | --- | --- |
| High | Completed flow cannot currently restore without camera lease. | Move completion discovery into protected bootstrap/gallery route; test camera denied/no stream. |
| High | Latest-pair-only signing is insufficient; signing twelve on capture polls regresses timing/cost. | Dedicated batch preview endpoint/cache; independent metadata/invalidation path. |
| High | Short absolute expiry leaves less than 30 minutes for gallery/editor. | Actual deadline/warnings, efficient flow, download early; do not change agreed lifetime implicitly. |
| High | Concurrent shared edits/response-loss retries overwrite newer work. | Row/composition CAS plus transactional full-lifetime request receipts; conservative explicit conflict UI. |
| High | Guest/foreign session/client actor forgery or end/expiry races. | Capability-derived actor/host, composite FKs, service-only RPCs with room-first lock/fresh DB time; real role/race tests. |
| High | Capture phase/classic finalization collisions. | Independent gallery/composition lifecycle; never import twelve into classic context or set classic final columns. Respect existing classic room-wide lock. |
| High | Mobile Canvas memory, filter differences, portrait stretching or incomplete exports. | Shared crop geometry, decode only selected refs, bounded allocation, tested filter parity, actual PNG preview/failure paths. |
| High | Access expiry mistaken for object deletion; orphan private objects remain. | Deploy trusted capture-aware cleanup before retention claims; Storage-before-metadata deletion/retries. |
| Medium | Same cookie jar cannot maintain another room/restore lost capability. | Explain credential limits; no misleading “rejoin link” or cross-device persistence promise. |
| Medium | Historical multiple complete attempts invalidate a clean twelve set. | Audit and fail safely; additive unique index only after explicit data remediation if needed. |
| Medium | Public Presence/Broadcast can be spoofed or missed. | Hints only, bounded refresh/deduplication against loaded revisions, regular protected polling; no actor/content in hints. |
| Medium | Monolithic classic editor extraction causes regression. | P1 does not depend on refactor; extract small pure helpers/controlled controls with classic tests in P3. |
| Medium | 1600px/0.86 JPEG sources and OS text/emoji limit output quality/identity. | Honest export dimensions/quality, versioned renderer, no recovered-resolution/identical-byte claim. |
| Medium | Ended-gallery read behaviour differs from existing classic UI. | Explicit M4-only read matrix and isolated branch; no new writes after end; verify host end messaging. |
| Medium | Cleanup/Storage/CORS/browser behaviour are not proven by current scripts. | Require real staging and physical device evidence, not SQL-pattern success alone. |

## 6. Approval recommendation

Approve the architecture as a staged M4, beginning with **P1: read-only shared gallery**. It unlocks the existing twelve persisted images, fixes camera-free recovery, and validates privacy/image delivery without immediately taking on collaborative write races or editor refactoring.

Confirm the proposal-level choices in the architecture: ended-gallery view-only access, partner-visible individual picks, paired-all-twelve default and later four-photo templates, picks independent of final lock, and client-rendered PNG output. The previously confirmed shared-edit/host-lock authority and temporary lifetime remain unchanged.

**Planning handoff only:** the requested three documents are the entire deliverable. Wait for user approval before code, migrations, dependencies, database/configuration changes, implementation, commit or push.
