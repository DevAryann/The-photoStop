# Photobooth replacement master roadmap

**Date:** 2026-11-10 · **Status:** proposal for review, not implementation authorization.

[Reassessment](PROJECT_REASSESSMENT.md) · [Product scope](PRODUCT_VISION.md) · [Feature evidence](FEATURE_STATUS_MATRIX.md) · [Development workflow](DEVELOPMENT_WORKFLOW.md)

## 1. Delivery strategy

Finish the existing anonymous private keepsake journey. **Do not restart the application, rebuild the read-only gallery, merge twelve images into classic context, or make favourites a prerequisite for composition.**

Dependency order:

```text
P0 scope/evidence approval
 → P1 entry/invites/safety
 → P2 existing capture/gallery/classic validation + targeted corrections
 → P3 separate persistent shared composition
 → P4 bounded unified customization
 → P5 reviewed host lock + faithful output
 → P6 verified operations/privacy/full release gates
 → P7 individually approved demand-led enhancements

Retention/admission/security design starts in P0/P1.
Cleanup implementation/operational proof must be complete before public release.
Favourites and extra templates are not dependency edges for P3–P5.
```

No automatic phase progression. Each phase is split into small reviewed slices, tested, manually accepted, and committed only on explicit instruction. Deployment, SQL execution, environment/configuration changes, dependency installation and production access need separate authorization. A complete phase is not authorization for the next one.

### Scope invariants across all phases

- Preserve original private anonymous two-person, photo-led continuous-session intent and confirmed shared-edit/existing-host-only lock/creation + 30-minute lifetime.
- Preserve classic source cardinality, context, photo manifests, finalization and explicitly selected room flow. Classic regressions block acceptance.
- Capture lifecycle remains independent from composition; do not drive post-capture editing with camera leases or rewrite capture phases.
- Server/DB derive actor, membership, host, access and object paths. Browser role grants remain closed; Broadcast/Presence are only hints.
- Keep source JPEGs immutable and reference existing images. No source re-upload, PNG bucket expansion or stored final PNG is assumed.
- Acknowledged state is recoverable; unsaved edits must be visible. No silent last-writer-wins, unbounded retry/rebase or offline-losslessness promise.
- No deletions of historical duplicate attempts or user work without explicit targeted approval.
- New files named below are **proposed**. Reinspect existing structure/migration order before choosing exact additions; never reserve/overwrite migration numbers from this plan.

### Common automated and manual acceptance

Every implementation slice runs relevant isolated tests, `npx --no-install tsc --noEmit --incremental false`, lint of changed application files plus the established project lint, and `git diff --check`. Do not “fix” unrelated skill lint warnings. Run a production build in an approved writable environment before release or when route/bundling changes require it; build success does not replace runtime acceptance.

Baseline commands: `npm run test:capture`, `node scripts/test-webrtc.mjs`, `node scripts/test-webrtc-origin.mjs`. Current passing counts are in the reassessment, not a promise future changes pass automatically. Add contract tests in the existing script style; new dependencies/test infrastructure require approval. Source/SQL-pattern assertions cannot substitute for actual Postgres/API/Storage tests.

Physical acceptance requires separate A/B cookie jars, disposable staging rooms, actual HTTPS camera access, verified schema/private Storage, laptop and phones on same and different networks. Record browser/OS/device/network, migration state, scenario, observed result and unresolved limitations. Do not use real participant photographs for destructive cleanup/failure tests.

## P0 — approve scope, evidence and acceptance ownership

**Objective:** establish a reviewed product and delivery contract before any implementation.

**Current state:** original specifications and confirmed evolution exist; proposal details conflict with older plans. Read-only gallery is already implemented. Deployed backend and physical acceptance are unknown. This task creates five planning documents only.

**Exact work:**

1. Review these documents and the [vision decisions](PRODUCT_VISION.md#8-decisions-requested-before-implementation). Confirm paired-all-twelve default versus launch four-image templates; bounded customization versus original large inventory; favourite/history/theme deferrals.
2. Agree admission risk/strength, code-space policy, invitation behavior, single-cookie replacement warning and no cross-device recovery/public result links.
3. Confirm immutable host lock and no transfer/unlock; choose final-only download (recommended) versus explicitly labelled draft downloads; approve client-rendered PNG assumptions.
4. Assign product/manual acceptance and deployment/retention owners, authorized staging target and browser/device availability. Decide who can authorize SQL, configuration and deployment.
5. Agree initial source/output budgets and a process to tune them using device evidence. Define retention cadence/grace/retry/deletion envelope and logging policy now; do not postpone cleanup thinking to release day.
6. Capture working-tree baseline and scope exclusions. Create the first bounded P1 ticket; estimate only that slice after inspecting its files.

**Affected files/systems:** these five `docs/project-roadmap/` documents and acceptance/task records approved by the user. Existing product/reconstruction documents are historical references, not overwritten. No source/config changes.

**Database changes:** none; no DB access/execution authorized by P0. Request read-only deployed-history inspection separately if needed.

**Security:** settle admission and retention commitments without secrets/production data; preserve capability boundaries and closed grants.

**Automated testing:** local document paths, phase fields, whitespace and working-tree scope. Application checks already recorded; no unnecessary build for document edits.

**Manual testing/acceptance:** user approves scope reductions, unresolved decisions and P1 boundaries; records environment/access permissions and acceptance owners. No runtime/device test is needed for this documentation-only phase.

**Completion criteria:** no unresolved choice changes P1 behavior/schema; later open questions have explicit owners/gates. Only P1's first slice is authorized, not the full roadmap.

**Dependencies:** user review; authoritative original and confirmed decisions; baseline inventory. No schema migration or feature dependency.

## P1 — truthful room entry, invitations and safety baseline

**Objective:** make starting/resuming a two-person room honest, usable and safe before expanding its writes.

**Current state:** manual create/join and protected room access exist; fresh direct links deny access; no invitation controls. One cookie is replaced on another successful room entry. Create/join lack limits; origin/body protection varies; landing promises the wrong default journey.

**Exact work, delivered as separate reviewed slices:**

1. **P1a admission/request baseline:** inventory all room mutations/credential issuance; define endpoint-specific strict same-origin, content-type, allowed-field, body-size and private-response policies. Apply to create/join/classic publication/end/finalize/capture creation as appropriate without changing legitimate existing payloads/signaling limits. Handle deployment proxy origins explicitly; never weaken the existing guard to make a smoke test pass.
2. Replace discovery-code RNG with cryptographic generation and collision tests. Implement the approved code-space/admission policy and multi-instance-safe create/join rate/resource limits (not process-local counters). Choose DB-backed or existing trusted-edge enforcement only after approval; surface bounded 429 retry guidance and generic unavailable errors.
3. **P1b public non-content admission:** either a dedicated join route or safe admission branch for an invite URL. Existing authorized members resume through protected routing without rejoining. New members use an explicit join POST; failed/full/expired admission never replaces the current cookie. Do not auto-admit on GET or render participant data on the public surface.
4. Add code-copy/link-copy controls and useful clipboard failure/manual-selection feedback. Optional native invitation share is user-initiated/feature-detected with copy fallback; it is not output-file sharing.
5. Confirm before creating/joining a different room when this may replace current capability access; explain that the link cannot restore lost identity. Preserve identity on failed entry and avoid accidental duplicate participant consumption on repeated actions.
6. **P1c truthful room/UI baseline:** correct default-flow/four-photo/download/unlimited-room claims to match shipped functionality; keep classic explicitly labelled. Display the actual deadline/appropriate next action. Do not advertise upcoming composition/export yet.
7. Handle terminal non-OK room refresh/access loss distinctly from retryable failures; stop protected work and provide a new-room action. Add privacy-safe logging and targeted entry/action contrast corrections, not a global redesign.
8. Specify object-first cleanup manifests, orphan identification, upload-token grace and cadence/ownership as implementation requirements for P6. No deletion-timing promise before operational verification.

**Affected files/systems:** `src/app/page.tsx`, `src/app/room/[code]/page.tsx`, `src/components/room/room-client.tsx`, `src/lib/room-code.ts`, `src/lib/room-validation.ts`, `src/lib/webrtc-origin.ts`, `src/hooks/use-room-realtime.ts`, `src/app/globals.css`; room APIs at `src/app/api/rooms/route.ts`, `join/route.ts`, `[code]/photos/route.ts`, `[code]/end/route.ts`, `[code]/finalize/route.ts`, `[code]/capture-session/route.ts`. Proposed public admission component/route and narrow shared request helper only if needed. Add focused `scripts/` tests. Do not refactor all room/camera/editor files together.

**Database changes:** none for invitation/copy/routing alone. Admission limits or approved code format may require an additive quota/RPC/constraint migration; spell out the exact choice in the slice plan. Do not modify applied 001–008, add browser table policies, or rely on a new cache/service without approval. Define cleanup metadata needs, but no live cleanup run here.

**Security:** protect credential-issuing routes against cross-origin requests; admit at most one new second member atomically; code/URL is not a content credential. RNG alone does not enlarge the ~9,000-code space. Validate actor server-side, redact provider errors, and keep generic access denial. Limits must work across deployed instances and bound storage/signaling resource amplification.

**Automated testing:** create/join origins/content types/streamed limits/unknown fields; RNG format/collisions/quota behavior; repeated admission and failed-entry cookie preservation; protected content unchanged; terminal polling behavior; clipboard/share fallbacks; updated copy. Real DB tests for limits/capacity when schema changes. Run common checks and origin/capture/WebRTC regression suites.

**Manual testing:** create on device A; invite/copy/open on fresh B; complete admission once and resume; third browser/full/expired/invalid invite; same-room refresh versus different-room confirmation; clipboard unavailable/native cancellation; real deployment Origin/Host/proxy behavior; keyboard/mobile entry and readable controls. Do not infer live acceptance from a static link test.

**Completion criteria:** manual code and link admission work without content leaks or capability replacement on failure; rate/request controls are deployed/tested in the authorized environment; truthful next steps and current lifetime are visible; access loss fails closed; classic/gallery guards pass regressions. User accepts P1 before any commit/next phase.

**Dependencies:** P0 admission/cookie/code-space decisions, deployment origin/enforcement availability. P1 does not need favourites/composition schema or a gallery rebuild.

## P2 — validate existing capture/gallery/classic and fix proven gaps

**Objective:** prove the current source foundation against real backend/device boundaries before adding collaboration.

**Current state:** 67 isolated test groups pass; gallery/resume/private preview recovery already exist. Live migration/RLS/Storage/TURN, hardware capture, classic output parity, clock-wait races and orphan handling are unverified or have source-grounded gaps.

**Exact work:**

1. In an authorized environment, compare deployed migration history and actual functions/grants/bucket configuration to 001–008. Verify upgrade behavior with existing valid complete/partial sessions, without changing production data.
2. Exercise actual anon/authenticated/service-role boundaries, capability/member/host authorization, private JPEG object access, CORS, upload/read credentials and provider expiry. Audit logs/Realtime for sensitive payloads.
3. Run physical A/B capture across networks: readiness/common countdown, all six complete pairs, verified upload response loss/missing-side retry, tab/lease takeover, background/visibility/offline/TURN, and camera/peer cleanup after handoff.
4. Run existing gallery acceptance: all twelve correct photos/labels, camera-denied deep-link/refresh/resume, ended-but-unexpired access, URL renewal/per-photo retry, dropped Broadcast, BFCache/session conflict, cookie replacement and absolute expiry. No all-twelve signing in timing-critical capture polls.
5. Audit duplicate complete attempts. If clear, add a reviewed partial unique complete-attempt index where appropriate; if not, stop for explicit data remediation. Test DB-clock reauthorization after `FOR UPDATE` waits/lease changes; correct relevant RPC timestamps with an additive migration and targeted tests.
6. Define and enforce source dimension/byte/decoded-pixel limits for both publication paths. Test actual malformed/truncated/high-dimension JPEGs. Select an approved full-decoding validation strategy if header parsing is insufficient; new decoder dependencies need separate approval. Do not claim SOF parsing proves valid image content.
7. Align read signing with the agreed room-lifetime policy (including classic/latest-pair paths), while documenting provider token/cached-byte limits. Fix only demonstrated retry/convergence/access-loss gaps, including classic missed-publication handling where necessary.
8. Execute full classic capture/review/retake/publication/local editor/host-final/export/share/ended regression. Correct cover-crop versus stretched Canvas geometry and any demonstrated filter/orientation/actual-file defects through small tested helpers.
9. Address blocking reduced-motion/accessibility/reflow issues revealed on these journeys. Prepare the cleanup failure/manifest/orphan acceptance cases and retention rollout plan; no public launch before P6.

**Affected files/systems:** existing camera/room/gallery components; `src/hooks/use-camera.ts`, `use-room-webrtc.ts`, `use-room-realtime.ts`, `use-shared-room-photos.ts`, `use-capture-gallery.ts`, `use-capture-gallery-previews.ts`; `src/lib/jpeg.ts`, capture/gallery/server/cache/shared-photo/finalization helpers; capture/image/gallery/previews/classic photos APIs; `src/components/editor/photo-strip-editor.tsx`; additive migrations for targeted 006/007/008 function corrections/integrity; `scripts/` integration/fixture regressions. Actual Supabase Postgres/Storage/Realtime, HTTPS/proxy and TURN are acceptance systems, not automatically authorized configuration edits.

**Database changes:** no gallery persistence migration needed. Only approved additive integrity/function/security corrections found by tests; audit duplicates before uniqueness. If source-safety constraints change, document existing-data compatibility and rollout; no silent re-encoding/deletion. Never rewrite applied migration files.

**Security:** fresh post-lock expiry/lease checks, actual role execution, no foreign refs/paths, bounded image resource use, conservative credential lifetimes and fail-closed access. Treat suspected races as hypotheses until integration demonstrates the outcome.

**Automated testing:** real Postgres concurrency across expiry/end/lease waits; complete/partial/duplicate source histories; actual upload verification/Storage failures; bounded decoder/JPEG adversarial fixtures; missing-side response loss; stale snapshots/URL/session disposal; classic crop geometry/filter constraints. Retain all common suites and build if route/bundle changes require it.

**Manual testing:** iOS Safari, Android Chrome, laptop Chrome/Edge and other approved engines; same/different networks and forced relay where available; all capture/gallery/lifetime scenarios; actual private photo decode/download/share; genuine zoom, VoiceOver/NVDA, keyboard, landscape/reduced motion. Record untested engines rather than claiming universal support.

**Completion criteria:** actual schema/grants/private delivery/transport and source integrity are accepted; demonstrated timing/ingestion/expiry/crop/recovery defects are fixed or explicitly release-blocked; gallery remains camera-free; classic outputs remain four-image and faithful; acceptance record distinguishes tests from observations. No unresolved critical source/admission issue proceeds to public writes.

**Dependencies:** P1 accepted entry/safety; authorized staging/credentials/device/network access and migration history. No new favourites/editor dependency. Findings may change estimates/scope; stop and replan instead of expanding silently.

## P3 — separate persisted shared composition and selection foundation

**Objective:** both members open/edit the same acknowledged composition without silent overwrites or duplicate initialization.

**Current state:** sources/gallery are durable; no composition/item/write-receipt schema or shared draft exists. Classic editor is local until classic finalization.

**Exact work:**

1. Define a versioned composition contract independent of capture revision/phase and classic `rooms.finalized_*`. Minimum lifecycle: `absent → draft → finalized`. Ended rooms remain read-only; an existing classic room-wide lock blocks new synchronized writes.
2. Initialize one draft per current completed session transactionally. Proposed default is all twelve canonical moment/A/B items and approved preset defaults. Concurrent callers/retries open the existing draft, never reset it. GET remains read-only; no backfill for valid old sessions is needed.
3. Store bounded config, ordered same-session source relationships, composition revision and durable per-actor/request receipts. Add a consistent protected snapshot for mutable draft data; do not assemble old revision/new items from unrelated reads.
4. Define initialize/update API contracts using expected opaque session, request UUID and expected revision. Actor/host/path/source eligibility are derived server-side. Updates use compare-and-swap (CAS) and canonical payload fingerprints; exact response-loss retries return prior receipts without reapplying stale intent.
5. Add one controlled composition view/hook with Saved/Saving/Not saved/Partner updated feedback. On dirty-state conflicts retain the local working copy, load shared state and offer explicit reconciliation. No automatic full-draft overwrite/rebase or fabricated “saved” from Broadcast.
6. Reconcile via post-commit minimal invalidation plus protected GET on mount/focus/online/resubscribe and a bounded visible-page poll. Validate hints but never let forged high revisions suppress authoritative future refresh. Same-identity tabs must converge; capture's own-position signal suppression is not copied blindly.
7. Paired template items preserve all six A/B rows. If four-image templates are approved here, implement explicit unique four-ref selection/ordering with tap/keyboard move controls, exact counts and confirmation on destructive template switches. Otherwise keep that chooser post-launch; favourites are not required.

**Affected files/systems:** proposed `src/lib/capture-composition.ts`, `capture-composition-server.ts`, `src/hooks/use-capture-composition.ts`, `src/components/editor/capture-composition-editor.tsx`; narrow gallery client/metadata integration; proposed protected `src/app/api/rooms/[code]/capture-session/gallery/composition/route.ts`; `src/lib/capture-gallery.ts`, `capture-gallery-server.ts`, gallery client helpers and focused `scripts/` tests. Existing classic editor/context/finalize stay separate.

**Database changes (proposed additive, exact SQL reviewed before execution):**

- Composition table unique on session, status/config/schema/revision/actor/final metadata; item table with ordered slots and composite same-session source/composition FKs; request-receipt table unique on session/actor/request ID.
- Needed composite image keys and source/slot/config checks; no favourites table prerequisite and no mandatory five-table M4 proposal adoption. Use composition revision as its own consistency token; add a separate gallery revision only if the approved mutable snapshot actually needs it.
- Service-only snapshot/initialize/update RPCs, RLS enabled with no browser policies, revoked public/browser grants and fixed search paths. Lock room first, sample fresh DB time after lock, then compose/receipt rows in fixed order. Cross-row source eligibility and immutability need transactional guards, not FKs alone.
- Receipts commit atomically with outcome; retain through live access window. Same ID/different operation or payload is rejected. Exact replay after later edits/end/lock can return original outcome only while still authorized/unexpired; expired callers cannot replay protected data. Bound quotas without evicting active deduplication records.

**Security:** no actor override/relational IDs/Storage paths/raw URL/CSS/HTML config; strict origin/bounded JSON/private no-store on writes; source eligibility, active room/classic lock and capability revalidated inside RPC. Broadcast is non-sensitive invalidation only. New grants tested as actual roles.

**Automated testing:** initialize/initialize races; unique/cross-session relationships; unknown/bad config/slots/refs; no-op/revision rules; update/update/edit-end/edit-expiry concurrency; request replay after newer edit/end, reused-key mismatch and receipt rollback; consistent snapshots; same-identity tabs/stale receipt/forged hints; explicit conflict reducer/save queues. Real SQL integration required for write acceptance.

**Manual testing:** both devices open same draft/refresh; edit while other offline; dropped Broadcast converges within approved polling interval plus latency; simultaneous edits and same-member tabs show deliberate conflict recovery; response loss does not reapply old changes; end/expiry stops saves and clears credentials; no camera or favourite requirement to compose.

**Completion criteria:** one acknowledged shared draft, no reset on retry, no silent overwrite, recoverable saved state, actual service-only authorization/concurrency accepted; independent capture/classic lifecycle preserved. Public collaborative write rollout remains blocked until DB tests pass.

**Dependencies:** P2 source/authorization/concurrency baseline accepted; P0 default/template/conflict scope approved. No favourites schema, new image upload or CRDT required.

## P4 — bounded unified customization and shared render geometry

**Objective:** a clear integrated editor that keeps one shared preview and a faithful rendering contract.

**Current state:** classic has four filters/five backgrounds/three frame styles/fixed emoji slots/caption; no synchronized customization or renderer. Original larger inventories/themes/layouts/transforms/history are unimplemented or partial.

**Exact work:**

1. Implement approved bounded preset IDs for filter/background/frame, plain caption and fixed decoration anchors. Reuse pure values/selector/dialog patterns selectively; do not increase classic slot/cardinality rules or extract its entire renderer as “shared.”
2. Keep config versioned/allowlisted with equivalent server/SQL validation. Proposed caption bound is 80 Unicode code points; agree newline/control-character rules and footer wrapping. Proposed decoration bound is eight total fixed-corner placements; no arbitrary URL/font/CSS/transform/HTML.
3. Build pure versioned layout geometry for output bounds, normalized preview/slot rects, aspect-preserving cover crop, frame/footer and decoration anchors. DOM preview and Canvas consume the same contract; don't stretch portraits or add new source mirroring.
4. Implement the paired template first. Add explicit four-image strip/grid templates only if approved priority requires them; preserve deliberate selection/order, validate exact slots and template-switch effects. Themes/extra layouts/free sticker transforms/history remain separate later work.
5. Controls edit the P3 draft through its save/conflict mechanism. Dirty local previews are marked unsaved; partner updates and disabled reasons remain clear. Preview actions do not silently finalize.
6. Validate filter support/equivalence on approved browsers. If a preset cannot render faithfully, implement an approved tested fallback or disable it consistently in preview/export; do not silently export Original. Define emoji/font variation expectations or approve bundled deterministic assets.
7. Apply scoped photo-led preview/control layouts, readable selected states, 44px targets, keyboard/tap alternatives, label/error/live announcements, caption-keyboard/safe-area behavior and reduced-motion feedback. Fix only affected visual tokens/styles; no global redesign.

**Affected files/systems:** proposed `src/lib/capture-composition-renderer.ts`, pure layout/preset module(s), `src/components/editor/capture-composition-preview.tsx`, composition editor/hook/validator; scoped editor styles; focused pure renderer/config tests. `src/components/editor/photo-strip-editor.tsx` only for a narrow tested preset/helper extraction or P2 regression preservation. Gallery structure is reused, not redesigned.

**Database changes:** extend approved versioned config validation if needed through additive migration/RPC changes; no separate table for each control, no source rewrite/public policies. Persisted preset/renderer version behavior must remain stable for accessible drafts/finals. If a schema changes, define compatibility before rolling it out.

**Security:** bounded schema/text/decorations/output geometry; no executable config, external assets or unsanitized markup. Server validation matches client rules. Do not persist photos/URLs/unsaved drafts in localStorage or analytics.

**Automated testing:** portrait/landscape/extreme aspect crops, no stretch/orientation drift; exact slot counts/order; unknown IDs/schema/fields/unsafe text; Unicode/wrapping/bounded decorations; normalized DOM/Canvas geometry; local-save/conflict rendering; version compatibility. Common suites/type/lint/build as applicable.

**Manual testing:** both devices see acknowledged same settings; explore all approved presets/caption/sticker boundaries; deliberate template switches; partner update while dirty; keyboard/VoiceOver/NVDA, 320px/genuine 200% zoom/landscape/keyboard/safe areas/forced colors/reduced motion. Compare preview geometry/filter choices with test renders in each supported engine.

**Completion criteria:** all approved launch customization controls work in one surface, persist safely and are accessible; geometry/preset parity is evidenced; reduced scope is described honestly. No invented themes/layouts/free transforms claimed. Existing classic tests/journeys remain intact.

**Dependencies:** P3 CAS/shared-draft accepted; P0 customization/template bounds approved; P2 classic crop and source acceptance. P5 output uses this geometry rather than another renderer design.

## P5 — reviewed host lock, actual preview and reliable output

**Objective:** the default journey ends in a real faithful keepsake file, not read-only browsing or CSS preview alone.

**Current state:** classic host pin/Canvas output exists; synchronized final lock/export does not.

**Exact work:**

1. Add separate composition finalize RPC/API with server-derived host and expected acknowledged revision. Flush pending saves before confirmation; host reviews the revision being locked. A racing partner edit causes conflict, not locking an unseen newer draft.
2. Atomically store final status/config/items/final actor/time, increment revision once and enforce final immutability in DB guards. Exact original request replay is idempotent; no second final/unlock/host transfer. Do not set classic `rooms.finalized_*`, end the room or mutate JPEGs.
3. Both members reconcile the pinned final via protected snapshot. Guest sees host-waiting/locked state, not an enabled finalize button or a suggested Presence-based host election. Host absence is a deliberate product limitation.
4. Freeze one authorized final render input. Fetch only selected private sources with bounded concurrency (initial proposal: two), verify response size/MIME and actual decoded dimensions, refresh eligible expired URLs and fail explicitly if any required image is missing/invalid.
5. Allocate under explicit measured output/source memory limits. Initial engineering proposals: at most 8 megapixels output and 8192px per edge, tuned on low-memory phones; long twelve-image outputs may require smaller slots. These are budgets to test, not validated limits or source-detail upgrades.
6. Render with P4 geometry/presets, stored source orientation and frozen date convention (recommended UTC). Release bitmaps promptly; handle toBlob null/exception/taint/OOM. Offer one explicitly smaller-size fallback, never partial output or escalating allocation retry loops.
7. Preview the **actual generated PNG Blob** and reuse it for download/share. Cache per pinned revision/renderer/scale; abort stale work, revoke Blob URLs/close bitmaps on replacement/unmount/access loss. Native file share is feature-detected/user-initiated with reliable download fallback/cancellation feedback.
8. Final-only download is the recommended launch behavior. If draft download is approved, label it Draft and never imply host approval; ended rooms cannot initialize/edit/lock. Update landing/journey promises only after actual output acceptance.

**Affected files/systems:** proposed `src/app/api/rooms/[code]/capture-session/gallery/composition/finalize/route.ts`, composition server/validator/hook/editor, proposed final preview/export component and renderer helpers; private preview cache integration; focused lock/render/export tests; truthful landing copy after acceptance. Classic `/finalize` and four-image renderer are not repurposed.

**Database changes:** additive final lock RPC and immutability triggers/checks for composition/config/items; reuse P3 receipts and actor/source relationships. No PNG upload/bucket/table required for proposed client rendering; final persists as pinned metadata + retained source JPEGs. Exact request replay may return safe prior outcome to an authorized unexpired caller; new locks after end/expiry fail.

**Security:** host authority/active lifecycle/source count/expected revision checked under room lock with fresh DB time. Final cannot mutate via direct service-write mistakes. Protected private sources remain required; cached/downloaded bytes cannot be recalled. Do not claim byte-identical cross-device output from Canvas/fonts/emoji.

**Automated testing:** host/guest/foreign/end/expiry lock denial; update/finalize and finalize/finalize races; response loss/receipt replay; invalid final cardinality/config/final guards; missing/invalid/decode/CORS-like failures; source/output bounds, deterministic geometry/date/config; Blob generation/fallback/stale/disposal/download/share capability branches. Real SQL/API tests plus browser decode/render tests.

**Manual testing:** host/guest on separate devices review/lock identical acknowledged state; guest offline then resume; inspect the actual saved PNG for each template/preset and orientation/caption/sticker case; private CORS/Canvas filters/iOS memory/long output, share support/cancel/download fallback, near expiry/access loss. Verify files on device, not only anchor invocation or screenshots.

**Completion criteria:** host locks precisely reviewed saved revision; both produce a complete faithful output from the pinned state; actual Blob preview/file parity accepted on supported devices; failure/retry/smaller-size states are honest; no source loss, memory retry storm, partial final or classic regression. User accepts before commits/release progression.

**Dependencies:** P3 transactions/receipts and P4 geometry/presets accepted; P2 actual source/private delivery; P0 renderer/quality/draft-download decisions. Public result URLs/canonical server artifacts remain out of scope.

## P6 — privacy, operations and full release gates

**Objective:** safely operate and release the accepted end-to-end product with truthful retention and supportability.

**Current state:** access expiry exists, but no verified scheduled capture-aware cleanup/orphan reconciliation/deletion SLA/readiness/release process. Historical builds/fixtures are not launch acceptance.

**Exact work:**

1. Implement a trusted bounded scheduled cleanup job based on the P0/P1 contract. Enumerate/retain retryable DB-owned object manifests, delete via Storage API first, acknowledge success, then cascade source/room/composition/receipt metadata. Never delete directly from `storage.objects` or drop metadata before object deletion is recoverable.
2. Include expired rooms, abandoned/partial/cancelled attempts, superseded classic sets and orphan objects from failed upload/verification/metadata commits. Protect active/completed current refs; account for live upload/verification and provider upload-token lifetime with approved grace periods.
3. Make retries/checkpoints/idempotency/race handling explicit. Test worker crash/partial batch/Storage failure/DB failure/late upload/orphan listing; operationally observe repeated job runs in disposable staging. Existing classic metadata-first opportunistic cleanup must no longer lose deletion evidence.
4. Approve and deploy cadence/grace/retention envelope, least-privilege scheduler credentials and alerts for backlog/failures. Public copy distinguishes access deadline from physical deletion and cannot overpromise instant revocation.
5. Separate cheap liveness from bounded trusted readiness checks: necessary server config/schema/RPC compatibility and dependency failure reporting without public secret leakage/expensive create-room probes. Actual TURN/CORS/camera acceptance remains a separate check, not inferred from env presence.
6. Establish privacy-safe logs/error metrics, quotas/backpressure monitoring, dependency/migration/config inventory, runbook, staging→release checklist and rollback/forward-fix plan. CI/provider/job/environment additions require explicit approval; use the existing toolchain until a change is justified.
7. Run complete P1–P5 security/lifecycle/concurrency/capture/gallery/classic/editor/export/accessibility/device regression against release-candidate schema/config. Review package/security findings without automatic upgrades or unsolicited dependency churn.
8. Confirm supported browsers and untested limitations, consent/retention/support copy, gated rollout and acceptance owners. Build and record release-candidate evidence; deploy only on explicit instruction. Observe a controlled rollout and pause on critical failures.

**Affected files/systems:** proposed trusted cleanup script/job/function, retry manifest support and tests; classic publication cleanup code; `src/app/api/health/route.ts` and any separate protected readiness helper; operational/release documents; approved CI/scheduler configuration. Supabase Postgres/Storage/Realtime, TURN, HTTPS/proxy, hosting and monitoring are deployment systems requiring separately approved changes. No public admin dashboard is required.

**Database changes:** only approved additive manifest/checkpoint/index/support RPC schema if needed; cascade all composition/items/receipts with room cleanup after objects. Define FK/deletion ordering and preserve evidence across failures. Do not execute deletion against user rooms/photos; production cleanup rollout must have explicit scope/approval.

**Security:** scheduler authentication/least privilege, no client-triggered unrestricted deletes, no active-object deletion, sensitive-log redaction, actual role/tenant/path validation, conservative retention statements and dependency review. No application-controlled mechanism can erase participants' saved files/browser bytes.

**Automated testing:** cleanup interruption/retry/orphan/late-upload/race fixtures and real disposable Storage; manifest-to-byte deletion proof; readiness failure/no-secret behavior; all isolated + real SQL/API suites; release-candidate type/lint/build/whitespace/security review. Track known warnings, not a falsely clean lint claim.

**Manual testing:** full two-device flow and actual file verification on approved engines/networks; entry/denied/expired/ended/host absent/offline/conflict states; screen readers/keyboard/zoom/reduced motion/mobile memory; scheduler repeated runs/backlog alert/runbook/rollback rehearsal. Trace a disposable object's lifetime and deletion, not just a DB row count.

**Completion criteria:** end-to-end manual acceptance signed off; real authorization/concurrency/private delivery tests pass; retention job/SLA is evidenced; readiness/logging/runbooks/release checklist accepted; no critical unresolved issue or misleading claim. Only explicit user release/deployment approval enables public rollout.

**Dependencies:** P1–P5 accepted, retention design approved early, staging/device/scheduler/deployment access and operations owner. Cleanup may be implemented as an earlier separately approved slice if safety demands; it must not wait until after public launch.

## P7 — individually approved post-launch enhancements

**Objective:** improve a demonstrated keepsake journey without recreating the original oversized backlog.

**Current state:** favourites, additional synchronized templates, themes/history/camera switch/extra formats/public result sharing and original larger editor inventory are absent or partial. No validated usage demand is supplied.

**Exact work:** collect qualitative completion/recovery/output feedback and minimal approved privacy-safe metrics. Choose one feature and write its own bounded phase contract before implementation. Recommended candidates: explicit four-image strip/grid selection if deferred; individually owned favourites; camera switch; larger curated themes/assets; conflict-aware undo/history. Optional candidates: intensity/free sticker transforms/QR/audio/haptics/extra formats. Public result URLs require a separate privacy/viewer/retention design. Accounts/payments/AI/physical/social/group/B2B work is not automatically authorized by launch.

**Affected files/systems:** only those named in the selected enhancement plan, usually existing gallery/composition/camera/preset modules and focused tests. No broad refactor or new platform justified by “future extensibility.”

**Database changes:** none by default. Favourites would need approved caller-owned same-session rows, desired-state/version CAS, persistent false tombstones, consistent snapshots and receipts; either member may pick either source only if approved. Picks filter suggestions, never silently edit finalized/shared items. Other features require separately reviewed additive schemas only when necessary.

**Security:** retain all release authority/lifetime/source bounds; reassess each new sharing/asset/account surface. Partner-visible picks, after-lock favourite writes, public viewing and new retention are explicit decisions, not inherited permissions.

**Automated testing:** chosen feature contract plus affected isolation/real DB/API/render tests and full critical journey regression; favourite rapid-tap/response-loss/stale receipt/same-member-tab concurrency if selected. New dependency/tooling changes require approval.

**Manual testing:** chosen enhancement on supported devices and two participants, accessibility/fallbacks/conflicts/lifetime/output parity; no degradation of core completion or private retention.

**Completion criteria:** independently accepted enhancement meets demonstrated need and its exact phase contract; release evidence updated; no unrelated expansion. No feature proceeds simply because it appeared in original V2 or M4 proposals.

**Dependencies:** P6 accepted release, actual feedback and explicit feature approval. Favourites remain independent of the completed composition journey.

## 2. Estimates, blockers and phase handoff

Do not estimate by counting green helpers or calling the product “mostly done.” P1 is a bounded first integration/security phase; P2 is an evidence gate that can reveal backend/device blockers. P3–P5 add genuinely missing product capability, and P6 adds genuinely missing operations. Scope selection and staging evidence must precede calendar commitments.

For each slice report: approved objective, changed files, migration names/behavior and whether applied, config/deployment needs, exact commands/results, manual observations, untested boundaries, blockers and next recommended slice. Await user manual acceptance before small path-specific commits; pushing/deployment requires separate approval. Use [DEVELOPMENT_WORKFLOW.md](DEVELOPMENT_WORKFLOW.md) as the execution contract.

**Immediate next action:** review these documents and authorize P1a's exact scope, admission enforcement/code-space policy and test environment. Do not begin implementation, favourites, migrations or deployment from this plan alone.
