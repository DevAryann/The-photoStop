# Photobooth progress ledger

**Snapshot:** 2026-12-09 · code `d2f0279` · **This file records reality, not intent.**

[Roadmap](MASTER_ROADMAP.md) · [MVP scope](MVP_SCOPE.md) · [Design system](../DESIGN.md) · [UI spec](../UI_CLONE_SPEC.md) · [Workflow](DEVELOPMENT_WORKFLOW.md)

This file answers the only question a new session needs: **where are we, what is the next milestone, and what proved the last one.**

---

## 1. Rules for this file

1. **No "done" without evidence.** Every status change cites a commit + a command result + a date. An agent's summary is not evidence.
2. **Never delete a failed attempt.** Record it; the dead end is the expensive knowledge.
3. **One milestone, one review.** Commit at the end of a milestone or a clearly useful checkpoint. Do not split into micro-slices.
4. **Deferred ≠ incomplete.** The cut list in [MVP_SCOPE.md](MVP_SCOPE.md) §3 is out of scope and excluded from every count.
5. **Counts are not a completion percentage.** A verified helper and a missing device journey are not interchangeable.

Status vocabulary: **A** verified · **B** implemented, not fully verified · **C** partial · **D** absent.

---

## 2. Current position

| Field | Value |
| --- | --- |
| Launch definition | [MVP_SCOPE.md](MVP_SCOPE.md) — active |
| Last shipped capability | M3.4/M3.5 lock + done: new `src/app/api/rooms/[code]/capture-session/composition/finalize/route.ts` (86 lines) accepts only an acknowledged revision, resolves the session and host server-side and maps refusals to typed errors; new `supabase/migrations/012_finalize_capture_composition.sql` (116 lines) adds `finalize_capture_composition`, which reuses the save lock order, requires an `active` room, a `completed` session and the host capability, stamps `locked_at` once without changing config or revision, and is revoked from PUBLIC/anon/authenticated; `src/hooks/use-capture-composition.ts` gains `finalize()`, `canFinalize`, `lockedAt` and a 10-second/focus lock watch for the guest that keeps unsaved edits, and `isHost` now travels in the gallery snapshot (`src/lib/capture-gallery.ts`, `capture-gallery-server.ts`); new `src/components/wizard/steps/done-step.tsx` (231 lines) + `.module.css` (52) mount `?step=done` with a read-only date-stamped preview, host `Lock strip`, guest "Waiting for the host", and `Save strip`/`Share` that pre-render `renderStripPng` into a Blob named `photobooth-{code}-{date}.png`, share natively with a download fallback and surface retryable render errors; `src/lib/strip-renderer.ts` now draws the locked UTC date in the footer (`showDate`, `getStripDate`, optional `lockedDate`), and style/decorate swap their CTA for "View final strip" once locked (`d2f0279`, 2026-12-09). Source and Node/contract tests only — `012` is unapplied and no browser has produced a PNG. Previous checkpoint: M3.3 shared strip layout + Canvas renderer: new `src/lib/strip-renderer.ts` (344 lines) is now the only strip geometry — per-style metrics for `plain`/`polaroid`/`retro`, per-size metrics for `4cut` (220/208) plus reserved `2x2`/`2cut` and `polaroid` (260/220), eight sticker anchors, 4:3 cover crop, caption normalize/wrap/colour, `getStripFilename`, and `renderStripPng`, a Canvas 2D export capped at 1200px wide / 4096px tall that clips photos, applies `PHOTO_FILTER_CSS`, draws stickers at the shared anchors and returns typed retryable errors; `src/lib/capture-strip-preview.ts` deletes its duplicate copies and re-exports the renderer, and `src/components/gallery/composition-strip-preview.tsx` + `.module.css` project `getStripLayout()` into CSS custom properties, so wizard and gallery previews use export metrics; `scripts/test-strip-renderer.mjs` (374 lines, 13 groups) joins `npm run test:capture` (`c93cae3`, 2026-12-09) |
| Active milestone | **M3 — style/decorate/render/lock/done** (in progress: all five deliverables now exist in source — filter, decorate, a shared renderer with a real caller, finalize/lock, and the done screen with Save/Share — but no browser has produced a PNG, `012` is unapplied and no two-device lock run exists); **M2 — camera setup, shoot, pick + config v2** (close-out); **M1 — brand and wizard shell** stays open until its verification and remaining UI kit land |
| Active task | M3.4/M3.5 close-out — apply `012` to `faiwhrqwpakfrnrdpmvi` and prove the journey end to end: a host lock, a guest turning read-only within one poll or focus event, and a real `Save strip` PNG in a browser. Deliverable 5's `Print` and `HD` cards are omitted entirely rather than marked `Soon`; the Done screen ships only Save strip and Share. M2 close-out — two-device pick sync at 375/768/1440, a visual pass on the pick/style/decorate previews, a live composition GET/PUT, and a disposable replay of `009`–`011` — stays open. M1 close-out (verify `9162e37`, `3118e2b`, `68083f0`, `3761ab7`, `d94607b`, `0f2ef0d`, `ae26fe5`, remaining UI kit) still outstanding |
| Next task | M3 verification — push `012`, run a two-device lock (host finalize, guest read-only without losing unsaved edits), then produce a real PNG on desktop Chrome and iOS Safari, where canvas-filter and emoji parity are the listed risks; fix whatever the browser exposes and run a 375/768/1440 pass. M2 two-device run stays open in parallel; M4 starts only after M3 is feature-complete |
| Blocked / waiting on you | **Migration `012` is not applied.** `npx supabase migration list --linked` run here on 2026-12-09 lists `012` as local with a blank remote for `faiwhrqwpakfrnrdpmvi`, so `POST /api/rooms/[code]/capture-session/composition/finalize` will call a missing RPC and answer 503 `composition_unavailable` on production until it is pushed. The earlier blocker stays closed: `011` was pushed on 2026-12-08, the MD5 of whitespace-stripped `prosrc` matches this repo for both validators, and live calls accept the v2 setup config and all 11 filters while rejecting the malformed cases. Still unverified: no two-device pick sync, no 375/768/1440 visual check, no live composition GET/PUT, no sticker/caption save proven against the route, and no disposable replay of `009`–`011`, which `MASTER_ROADMAP.md` lists as an M2 risk — `011` went straight to production. Also: no browser has produced a PNG yet (the renderer is Node-tested against a mocked canvas only), so iOS Safari canvas-filter parity is unproven; the done screen's Save/Share, share cancellation and render-failure fallbacks have never run in a browser; the setup flow still reads per-device `sessionStorage` and shares nothing until someone saves a draft; get-ready toolbar is reduced versus the spec (`1 by 1`, `Guide`, `Flash`, `Flip` absent); ngrok tunnel origin path untested |
| Working tree | Clean at `d2f0279`; `a7d4166` is the M3.3 docs checkpoint, `4318c22` the M3.2 docs checkpoint, `359b233` the M3.1 docs checkpoint and `a1a56fd` the migration-status sync. `supabase/.temp/` is untracked and ignored since `fac6335`, so CLI cache churn cannot dirty the tree |

### What changed on 2026-12-03 (docs + tooling committed)

- Replaced the dark visual system with the light/pink system from the reference screenshots.
- Added a screen-by-screen clone spec (11 screens, copy, data, states).
- Replaced the 7-phase roadmap with 4 large milestones.
- Archived the old product/vision/reassessment/matrix and M1–M4 reconstruction docs under `docs/archive/`.
- Deleted unused Next starter SVGs, the empty `TEst/` folder and generated `tsconfig.tsbuildinfo`.
- Deleted the obsolete `scripts/progress-report.mjs` and `npm run progress` (they parsed the archived matrix).
- Rewrote the `progress`, `scribe` and `ship` agent/command prompts for milestone mode.
- No application code changed. Verification was still run: `tsc`, `lint`, `test:capture` and `build` all pass (see §5).
- Docs committed as `a076b6e`; tooling/cleanup committed as `daf2a86`.

### Flow decision (2026-12-04)

Accepted the reference order: **booth → invite → size → frame → ready**.
Updated `UI_CLONE_SPEC.md` (§1, §4–§6, screen/code and acceptance maps),
`DESIGN.md` screen table, `MASTER_ROADMAP.md` M1, `MVP_SCOPE.md` and
`REFERENCE.md`. The invite screen now auto-advances to size when the partner joins.

---

## 3. Milestone ledger

| Milestone | State | Evidence |
| --- | --- | --- |
| M1 — brand + wizard shell | **In progress** | `9162e37` (2026-12-06): booth/invite/size/frame steps, join-from-invite link, `?step=` restore and sessionStorage setup state. Earlier `0526cf4` (2026-12-05): light/pink tokens + Nunito, `ui/button`, wizard shell/step rail/timer/back pills, restyled home and room entry/ended states. Verification for `9162e37` unrecorded; UI kit beyond `ui/button` and shared setup persistence still missing |
| M2 — ready/shoot/pick + config v2 | **In progress** | `3118e2b` (2026-12-07): M2.1 get ready screen — new `ready-step.tsx` + `.module.css` with paired local/partner stage, Background/Face filter tabs (6 backgrounds + none, 4 CSS filters + none), six-slot order row, 3s countdown and disabled Song, "I'm ready" gated on an active room; setup flow is now frame → ready → camera and `?step=ready` restores. `68083f0` (2026-12-08): M2.2 shoot screen restyled — its own `?step=shoot` and "Say cheese" heading outside the setup shell, paired light stage with in-stage countdown/flash, six progress dots, latest-pair thumbnails, retry and readiness actions, classic experience kept behind the legacy styling; capture logic untouched. Deliverables 4 and 6 now exist and 5 is partial. `3761ab7` (2026-12-08): M2.3 pick your 4 + config v2 — new `wizard/steps/pick-step.tsx` + module (12-photo grid, numbered badges, replace-oldest, slot moves, live four-slot strip), `composition-strip-preview` resolves exactly four saved picks, `schemaVersion: 2` + `selectedPhotos` validated on client and server against the authorized gallery snapshot, the composition route derives the session from the gallery instead of the client, and migration `010` extends the validator while keeping v1 drafts valid. Still open: `010` unapplied, no live composition GET/PUT or save, ready-step presets still preview-only and per device, no two-device or visual run. `d94607b` (2026-12-08): config v2 setup — v2 now requires `boothId`/`sizeId`/`frameId` in `src/lib/capture-composition.ts` and, with the canonical frame colour, in `supabase/migrations/010_composition_config_v2.sql`; `src/lib/capture-composition-client.ts` resolves and saves the room's setup and honours the old background presets, and the pick preview uses the saved frame and per-size width (`src/lib/capture-strip-preview.ts`). Started before M1 close-out. `0f2ef0d` (2026-12-08): M2 config-v2 repair — migration `010` is repaired (the `CASE` parentheses plus an explicit 11-id filter allowlist) and `011` re-applies both validator bodies; the same commit adds the M3.1 filter screen and the shared filter list (recorded under M3). `009`/`010`/`011` are applied on `faiwhrqwpakfrnrdpmvi` and the live bodies match the repo, but no two-device pick sync, no 375/768/1440 visual pass, no live composition GET/PUT and no disposable replay are recorded |
| M3 — style/decorate/render/lock/done | **In progress** | `0f2ef0d` (2026-12-08): deliverable 1 only — `src/components/wizard/steps/style-step.tsx` + `.module.css` render "Pick a filter" at `?step=style` with eight preset cards (`original`, `mono`, `retro`, `film`, `cool`, `peach`, `automat`, `tower`), a filtered sample card per filter, a live strip preview and a save that keeps `Saved` / `Not saved` / `Partner changed the strip` states; the pick step gains "Continue to filters" once four picks are saved. `ae26fe5` (2026-12-09): deliverable 2 partly — `wizard/steps/decorate-step.tsx` + `.module.css` mount `?step=decorate` with five sticker emoji on the eight fixed anchors of `STRIP_STICKER_ANCHORS`, an 80-char caption, Draw `Soon`, and a `decorating` preview; stickers become editable draft state (`capture-composition-client.ts`, `use-capture-composition.ts`) and the style step's CTA saves then opens decorate. Delivered short of `MASTER_ROADMAP` deliverable 2: five curated emoji instead of 20, no caption colour, no `1/4` pagination. No renderer, lock or done screen; no browser or two-device run. `c93cae3` (2026-12-09): deliverable 3's module — new `src/lib/strip-renderer.ts` (344 lines) holds the single geometry (`getStripLayout`), cover crop, caption helpers, filename and a Canvas 2D `renderStripPng`; `capture-strip-preview.ts` re-exports it instead of duplicating metrics, `composition-strip-preview.tsx`/`.module.css` drive the preview from that layout, and `scripts/test-strip-renderer.mjs` adds 13 groups to `npm run test:capture` (110 groups pass). Still no caller for `renderStripPng`, no footer date text, no lock and no done screen; no browser or two-device run. `d2f0279` (2026-12-09): deliverables 4 and 5 in source — `finalize/route.ts` plus `012`'s `finalize_capture_composition` (host-only, acknowledged-revision-only, stamps `locked_at` once, never changes config or revision, revoked from PUBLIC/anon/authenticated), `isHost` in the gallery snapshot, `finalize()`/`canFinalize`/`lockedAt` and a 10-second/focus guest lock watch in `use-capture-composition.ts`, a `?step=done` screen with read-only preview, host `Lock strip`, `Save strip`/`Share` over `renderStripPng` and retryable render errors, the locked UTC date in the renderer footer, and `View final strip` CTAs in style and decorate. Short of `MASTER_ROADMAP` deliverable 5: no `Print` or `HD` cards, not even `Soon`. `012` is unapplied (local 012, blank remote), so no lock exists on production; no browser PNG and no two-device run; 119 Node/contract groups pass |
| M4 — polish/cleanup/ship | **Not started** | — |

### Existing backend capabilities (reuse, do not rebuild)

| Capability | State | Evidence |
| --- | --- | --- |
| Room create/join, capability auth, 30-min expiry | B | `c17e9ea`, admission/request suites |
| Six-moment synchronized capture | B | `a84f1cb`, capture suite |
| Twelve-photo read-only gallery | B | `a25138c`, gallery suite |
| Shared composition draft (config/revision/lock column) | B | `1e9e497`, `69eb1bd`; `009` objects confirmed present on `faiwhrqwpakfrnrdpmvi` (2026-12-07); `010`+`011` applied there (2026-12-08) so the validator now accepts the v2 shape the client sends; live GET/PUT still unexercised |
| Live strip preview over 12 photos | B | `16be8e1` |
| Host lock + PNG export for synchronized flow | B | `d2f0279`: server-side finalize (`finalize/route.ts` + `finalize_capture_composition` in `012`) and a client exporter with a real caller (`done-step.tsx` → `renderStripPng`). Source, SQL text and mocked-canvas tests only — `012` is local with a blank remote, and no browser has produced a PNG |
| Photo selection / setup / filter v2 | B | `3761ab7`: `selectedPhotos` (4 of 12) with server-side resolution against the gallery snapshot; `d94607b`: `boothId`/`sizeId`/`frameId` in the v2 shape on client and in `010`, frame colour canonicalised; `0f2ef0d`: one filter list of eight presets + three legacy ids across pick/editor/draft/preview, and `011` re-applies both validators. `009`–`011` are applied on `faiwhrqwpakfrnrdpmvi` and the live bodies match the repo; a live GET/PUT and a saved v2 draft are still unexercised |

---

## 4. Launch-blocking gaps

### M1 — entry and shell
- [x] Light tokens, Nunito Sans, dark theme gone from the surfaces that exist (home, room entry/ended); camera/gallery kept behind `.legacy-room` until M2
- [x] Wizard shell + five-step rail + timer/back pills; UI kit has only `ui/button` — pill, option-card, segmented, dialog, toast, icons, strip-preview still missing
- [x] Home hero with working Start/Join; "other ways" tiles omitted rather than faked
- [x] Booth picker; choice persists per device in `sessionStorage` — a saved draft now carries it (`d94607b`); live sharing unverified
- [x] Invite screen with code tiles, copy/share, waiting auto-advance to size
- [x] Size and frame pickers; choices persist per device in `sessionStorage` — a saved draft now carries both (`d94607b`); live sharing unverified
- [x] URL-driven step restore on refresh

### M2 — shoot and pick
- [ ] Get ready screen with split camera, backgrounds/filters, toolbar — partial in `3118e2b`: split stage, six-slot order row, 6+none backgrounds and 4+none filters ship; toolbar has only the 3s countdown and a disabled Song; filter/background are preview-only and per device
- [x] Restyled synchronized capture (logic unchanged) — `68083f0` adds the shoot screen's own step/heading, paired light stage, countdown/flash, six progress dots, latest pair and retry controls; no test or visual check recorded
- [x] Pick 4 of 12 with live strip and numbered slots — `3761ab7` adds `?step=pick`, numbered selection badges, replace-oldest, slot moves and the four-slot strip preview; no two-device or visual run recorded
- [x] Composition config v2 + migration 010 — `3761ab7` shipped `schemaVersion: 2` + `selectedPhotos`; `d94607b` adds `boothId`/`sizeId`/`frameId` and the canonical frame colour on client and in `010`; `0f2ef0d` parenthesizes the `CASE`, allowlists all 11 filter ids and adds `011_repair_composition_validators.sql`. `009`–`011` are applied on `faiwhrqwpakfrnrdpmvi`: `migration list` shows local + remote for all three, whitespace-stripped `prosrc` MD5 matches this repo for both validators, and live calls return true for the v2 config and false for an extra key, unknown booth, wrong frame colour, missing setup, duplicate slot, three photos, a `sepia` filter, an 81-char caption and a bad emoji. Still unverified: live GET/PUT, save, conflict, and a disposable replay
- [x] Shared selection conflict state — `3761ab7` surfaces "Partner changed the strip" with a Load latest action in the picker; mocked in `test-capture-composition-client.mjs` only

### M3 — style and output
- [x] Eight filters with live preview — `0f2ef0d` ships eight presets (`original`, `mono`, `retro`, `film`, `cool`, `peach`, `automat`, `tower`) in `src/lib/photo-filters.ts` with a filtered sample card, keyboard-navigable grid, a live strip preview and a persisted `photoFilter` save; the three legacy ids stay accepted. Source and contract tests only — no browser, two-device or 375/768/1440 visual check recorded
- [x] Stickers (fixed anchors) + caption; draw optional — `ae26fe5` ships "Decorate" at `?step=decorate`: five emoji (`❤️`, `⭐`, `✨`, `🌸`, `😊`) fill the next free slot of `STRIP_STICKER_ANCHORS` (eight anchors, max `MAX_FINALIZED_STICKERS`), a placed list removes stickers, and the caption tab writes up to `FINALIZED_CAPTION_MAX_LENGTH` (80) characters with the route's Unicode error; Draw is disabled and marked `Soon`, which the milestone allows. Stickers now travel in the draft (`capture-composition-client.ts`) instead of the old read-only passthrough. Short of `MASTER_ROADMAP` deliverable 2: 5 curated emoji, not 20; no caption colour; no `1/4` pagination. Source and contract tests only — no browser, two-device or 375/768/1440 check recorded
- [ ] Shared canvas renderer for preview and PNG — partial in `c93cae3`: `src/lib/strip-renderer.ts` ships one `getStripLayout()` geometry for `4cut` and `polaroid` (reserved `2x2`/`2cut` reuse four-cut), eight sticker anchors, 4:3 cover crop, caption normalize/wrap/contrast and `getStripFilename`, and the preview plus `src/lib/capture-strip-preview.ts` consume it instead of a second copy of the metrics. `renderStripPng` draws frame/preset borders, clipped filtered photos, stickers, caption and — since `d2f0279` — the locked UTC date into a PNG capped at 1200×4096. It now has a real caller: `done-step.tsx` pre-renders the file for `Save strip`/`Share`. Node/contract tests only (`scripts/test-strip-renderer.mjs`, now 14 groups, mocked canvas): no browser render, no iOS Safari/Android parity check
- [ ] Host lock + read-only final — partial in `d2f0279`: `POST .../composition/finalize` + `finalize_capture_composition` enforce host, `active` room, `completed` session and the acknowledged revision server-side, and the guest's style/decorate/done screens go read-only on a 10-second/focus watch that keeps unsaved edits. `012` is unapplied, so nothing is enforced on production yet, and no two-device lock has run
- [ ] Done screen with save/share; premium/print/video marked `Soon` — partial in `d2f0279`: `?step=done` ships "Your strip is ready", a read-only date-stamped preview, host `Lock strip`, `Save strip` (download) and `Share` (native files with download fallback), plus retrying render-failure notices. `Print` and `HD` cards are omitted rather than marked `Soon`; no browser has exercised Save, Share or a cancellation

### M4 — polish and ship
- [ ] Responsive 320–1440, sticky CTA safe areas
- [ ] Keyboard/focus/labels/reduced motion/contrast
- [ ] Loading/empty/error/offline/expired/conflict states
- [ ] Remove dead CSS/assets/docs; keep the archive
- [ ] Full tests + build + two-device run + iOS/Android/desktop
- [ ] Docs match reality

---

## 5. Verification record

Last recorded full-ish checks (2026-11-28, before `0711dc8`):

| Check | Result |
| --- | --- |
| `npm run test:capture` | 43 groups pass (13 capture + 30 gallery) |
| `node scripts/test-webrtc.mjs` | 10 groups pass |
| `node scripts/test-webrtc-origin.mjs` | 14 groups pass |
| `node scripts/test-room-admission.mjs` | 25 groups pass |
| `node scripts/test-room-request-security.mjs` | 38 groups pass |
| `npx --no-install tsc --noEmit --incremental false` | pass |
| `npm run lint` | 0 errors, 156 warnings (baseline) |
| `npm run build` | not run in that snapshot |

For `1e9e497` only `node scripts/test-capture-composition.mjs` was rerun: **14 groups pass, 2026-12-01**. For `69eb1bd` and `16be8e1`, no test output was recorded. Their suites are wired into `npm run test:capture` but were not reported as run.

**Docs-overhaul re-run (2026-12-03, uncommitted):**

| Check | Result |
| --- | --- |
| `npx --no-install tsc --noEmit --incremental false` | pass |
| `npm run lint` | 0 errors, warnings only (skill scripts + existing baseline) |
| `npm run test:capture` | 13 capture + 30 gallery groups pass |
| `npm run build` | pass (Next 16.3.1, 7 routes) |
| `git diff --check` | clean |

No application code was changed by the docs overhaul; these runs prove the working tree still compiles, lints, tests and builds.

**M1 UI checkpoint (`0526cf4`, 2026-12-05):** no verification output recorded for this commit. It changed 12 UI files; `tsc`, `lint`, `npm run test:capture` and `build` were not reported as run. Evidence for this checkpoint is source existence only.

**No live Postgres, Storage, TURN, proxy or physical-device acceptance exists for this snapshot.** Everything above is isolated Node/contract level.

**M1 setup checkpoint (`9162e37`, 2026-12-06):** no verification output recorded for this commit. It changed 16 files (four new step components + CSS modules, `src/lib/room-setup.ts`, `room-client.tsx`, `room/[code]/page.tsx`, and dev tunnel config). `tsc`, `lint`, `npm run test:capture`, `node scripts/test-webrtc-origin.mjs` and `build` were not reported as run, and no 375/768/1440 or two-device check was reported. Evidence for this checkpoint is source existence only.

**M2.1 get ready checkpoint (`3118e2b`, 2026-12-07):** no verification output recorded for this commit. It changed 6 files (new `ready-step.tsx` and `ready-step.module.css`, plus `src/lib/room-setup.ts`, `room-client.tsx`, `room/[code]/page.tsx`, `setup-steps.module.css`). `tsc`, `lint`, `npm run test:capture`, `node scripts/test-webrtc.mjs`, `node scripts/test-webrtc-origin.mjs` and `build` were not reported as run, and no test script for the ready step exists in `scripts/`. No 375/768/1440 or two-device check was reported. Evidence for this checkpoint is source existence only.

**Supabase migration dry run (2026-12-07, user-supplied output, no commit):** `npx supabase db push --linked --dry-run` printed `Warning: --linked is deprecated ... Use --remote instead`, `Target: project photobooth (faiwhrqwpakfrnrdpmvi) · production`, `DRY RUN: migrations will *not* be pushed to the database.` and `Remote database is up to date.` No DDL was executed. Read precisely: `db push` compares version numbers in `supabase_migrations.schema_migrations`, so this shows `004`–`009` are recorded as applied on that remote; on its own it does not prove the objects exist, and it does not know about `001`–`003`, which are not in this repo.

**Migration 009 object check (2026-12-07, user-supplied SQL editor output, no commit):** ran `select to_regclass('public.capture_compositions'), to_regprocedure('public.load_capture_composition(text,text)'), to_regprocedure('public.save_capture_composition(text,text,jsonb,integer)')` against `faiwhrqwpakfrnrdpmvi`. All three resolve: `capture_compositions`, `load_capture_composition(text,text)`, `save_capture_composition(text,text,jsonb,integer)`. So `009` was genuinely applied, not merely marked applied, and the "009 unapplied" blocker is closed. Still unrecorded: column-level shape (does the table carry the `config`/`revision`/`locked_at` columns the RPCs read), a `migration list --remote` run, and any live GET/PUT against `/api/rooms/[code]/capture-session/composition`. Earlier log entries are left as written; the `3118e2b` note that says objects are unverified is superseded by this paragraph.

**M2.2 shoot restyle (`68083f0`, 2026-12-08):** no verification output recorded for this commit. It changed 6 files (new `synchronized-capture-view.module.css` at 545 lines, plus `synchronized-capture-view.tsx`, `dual-camera-stage.tsx`, `room-client.tsx`, `src/lib/room-setup.ts` and `room/[code]/page.tsx`). `tsc`, `lint`, `npm run test:capture`, `node scripts/test-webrtc.mjs`, `node scripts/test-webrtc-origin.mjs` and `build` were not reported as run, and no shoot-screen test exists in `scripts/`. No 375/768/1440 or two-device check was reported. Evidence for this checkpoint is source existence only; the claim "capture logic unchanged" rests on the diff, which touches only the presentation block of `synchronized-capture-view.tsx`.

**M2.3 pick + config v2 (`3761ab7`, 2026-12-08):** run here on a clean tree at this commit, not supplied by the commit. `npm run test:capture` → **86 groups pass** (13 synchronized-capture, 30 capture-gallery, 17 capture-composition, 16 capture-composition-client, 10 capture-strip-preview). `npx --no-install tsc --noEmit --incremental false` → exit 0. `npm run lint` → **0 errors, 154 warnings**; `npx eslint` over the eight touched `.ts`/`.tsx` files → no warnings. `node scripts/test-webrtc.mjs` → 10 groups pass. `node scripts/test-webrtc-origin.mjs` → 15 groups pass. Everything is Node/contract level: compiled modules, mocked route calls, static markup, and SQL text patterns. Not run: `npm run build` (reserved for M4), a two-device pick sync, a 375/768/1440 visual pass, any live GET/PUT against the composition route, and any Postgres execution of `010`.

**M2.3 config v2 setup checkpoint (`d94607b`, 2026-12-08):** the commit body records no test output, so these were run here on a clean tree at this commit, not supplied by the commit. `npm run test:capture` → **89 groups pass** (13 synchronized-capture, 30 capture-gallery, 18 capture-composition, 18 capture-composition-client, 10 capture-strip-preview). `npx --no-install tsc --noEmit --incremental false` → exit 0. `npm run lint` → **0 errors, 154 warnings**, none in the files this commit touched. `node scripts/test-webrtc.mjs` → 10 groups pass. `node scripts/test-webrtc-origin.mjs` → 15 groups pass. Everything is Node/contract level: compiled modules, mocked route calls, static markup, and SQL text patterns. Not run: `npm run build` (reserved for M4), any Postgres execution or dry run of the rewritten `010`, a two-device pick, and a 375/768/1440 visual check. The 2026-12-07 dry run predates this migration text and does not cover it.

**M3.1 filter screen + M2 validator repair (`0f2ef0d`, 2026-12-08):** the commit body records no test output and no group counts were supplied for this checkpoint, so nothing here is a suite count. User-supplied on a clean tree at this commit: `npm run lint` → **0 errors, 154 warnings**; `npm run test:capture` → **all groups pass** (counts not supplied). `tsc`, `npm run build`, `node scripts/test-webrtc.mjs` and `node scripts/test-webrtc-origin.mjs` were not reported as run for this commit. The commit also extends `scripts/test-capture-strip-preview.mjs` (+211 lines), `test-capture-composition.mjs` (+33) and `test-capture-composition-client.mjs` (+58), so its group count is not comparable to the 89 groups recorded at `d94607b`.

**Live database checks (`faiwhrqwpakfrnrdpmvi`, 2026-12-08, user-supplied, no repo output):** `npx supabase db push --remote` applied `011_repair_composition_validators.sql`, and `migration list` shows `009`, `010` and `011` as local + remote. The MD5 of whitespace-stripped `prosrc` matches this repo for `is_valid_capture_composition_config` (`0ef68b5f…`) and `is_valid_photo_strip_render_config` (`e3df58df…`), so the file and the server agree and the `010` body that predated its `CASE` fix is superseded by `011`. Live calls: a v2 setup config returns true; an extra key, unknown booth, wrong frame colour, missing setup, duplicate slot, three photos, a `sepia` filter, an 81-character caption and a bad emoji all return false; all 11 filters (original, vintage, grayscale, warm, mono, retro, film, cool, peach, automat, tower) return true; `anon` and `authenticated` still cannot execute either validator. This proves the validator functions only — not a saved draft, not a composition GET/PUT, and not that a browser can reach the style screen.

**Docs sync (`a1a56fd`, 2026-12-08):** docs only (+6/−4 across `docs/UI_CLONE_SPEC.md`, `DEVELOPMENT_WORKFLOW.md`, `MASTER_ROADMAP.md`, `MVP_SCOPE.md`); it records `009`–`011` as applied on `faiwhrqwpakfrnrdpmvi` and notes the MD5 comparison method. No code or database change.

**M3.2 decorate screen (`ae26fe5`, 2026-12-09):** the commit body records no test output, so these were run here on a clean tree at this commit, not supplied by the commit. `npm run test:capture` → **97 groups pass** (13 synchronized-capture, 30 capture-gallery, 19 capture-composition, 22 capture-composition-client, 13 capture-strip-preview). `npx --no-install tsc --noEmit --incremental false` → exit 0. `npm run lint` → **0 errors, 154 warnings**; `npx eslint` over the six touched `.ts`/`.tsx` files → no output, exit 0. `node scripts/test-webrtc.mjs` → 10 groups pass. `node scripts/test-webrtc-origin.mjs` → 15 groups pass. `git diff --check HEAD~1 HEAD` → clean. Everything is Node/contract level: compiled modules, mocked route calls, static markup and SQL text patterns. Not run: `npm run build` (reserved for M4), any browser render of the decorate or style step, a 375/768/1440 visual pass, a two-device sticker/caption sync, and any live composition GET/PUT against `/api/rooms/[code]/capture-session/composition`. The `ae26fe5` diff changes no migration text, so the live-validator evidence from `0f2ef0d` still stands unchanged.

**M3.3 shared strip renderer (`c93cae3`, 2026-12-09):** the commit body records no test output, so these were run here on a clean tree at this commit, not supplied by the commit. `npm run test:capture` → **110 groups pass** (13 synchronized-capture, 30 capture-gallery, 19 capture-composition, 22 capture-composition-client, 13 capture-strip-preview, 13 strip-renderer). `node scripts/test-strip-renderer.mjs` alone → 13 groups pass. `npx --no-install tsc --noEmit --incremental false` → exit 0. `npm run lint` → **0 errors, 154 warnings**; `npx eslint` over `src/lib/strip-renderer.ts`, `src/lib/capture-strip-preview.ts` and `src/components/gallery/composition-strip-preview.tsx` → no output, exit 0. `node scripts/test-webrtc.mjs` → 10 groups pass; `node scripts/test-webrtc-origin.mjs` → 15 groups pass. Everything is Node/contract level: compiled modules, static markup and a mocked Canvas 2D context. Not run: `npm run build` (reserved for M4), any browser render or real canvas export, a 375/768/1440 visual pass, and any live composition GET/PUT. The suite header itself says "Node layout, static preview markup and mocked Canvas 2D only", so canvas-filter parity on real browsers is unproven.

**M3.4/M3.5 lock + done (`d2f0279`, 2026-12-09):** the commit body is empty and records no test output, so nothing below was supplied by the commit. Run here on a clean tree at this commit: `npm run test:capture` → **119 groups pass** (13 synchronized-capture, 31 capture-gallery, 22 capture-composition, 26 capture-composition-client, 13 capture-strip-preview, 14 strip-renderer). `npx --no-install tsc --noEmit --incremental false` → exit 0. `npm run lint` → **0 errors, 154 warnings**; `npx eslint` over the 14 touched `.ts`/`.tsx` files → no output, exit 0. `node scripts/test-webrtc.mjs` → 10 groups pass; `node scripts/test-webrtc-origin.mjs` → 15 groups pass. `git diff --check HEAD~1 HEAD` → clean, and the tree was clean at `d2f0279`. Everything is Node/contract level: compiled modules, mocked route calls and RPC clients, mocked React state/timers, static markup, SQL text patterns and a mocked Canvas 2D context. Not run here: `npm run build` (reserved for M4), any browser render or real PNG, any click on Save strip or Share, a 375/768/1440 visual pass, a two-device lock, and any Postgres execution of `012`. Live read: `npx supabase migration list --linked` → `012` present locally with a blank remote for `faiwhrqwpakfrnrdpmvi`, so `finalize_capture_composition` does not exist there and the finalize route cannot succeed until it is pushed.

---

## 6. Session log (newest first, append-only)

```
2026-12-09  d2f0279  feat(gallery): add the done step that locks and exports the strip
  M3.4/M3.5 lock + done checkpoint (23 files, +1021/-71). New
  src/app/api/rooms/[code]/capture-session/composition/finalize/route.ts
  (86 lines) is a POST that accepts only { expectedRevision }: it refuses a
  query string, a zero/fractional/oversized revision or an extra key, loads
  the authorized gallery, returns 401 room_access_denied for 401s and 409
  composition_not_ready for 409s, requires a ready snapshot, isHost and an
  active room, then calls finalize_capture_composition with the hashed
  capability and the x-capture-session-id header. It maps the SQL error codes
  (room_access_denied, host_required, composition_not_ready, session_changed,
  revision_conflict, invalid_request, invalid_render_config) and fails closed
  to 503 composition_unavailable on anything else, including a row whose
  status, revision, lockedAt, expiresAt or sessionId disagrees with the
  request.
  New supabase/migrations/012_finalize_capture_composition.sql (116 lines)
  adds finalize_capture_composition(text, text, integer): SECURITY DEFINER
  with a pinned search_path, the same room/session/composition FOR UPDATE
  order as save_capture_composition, membership and host checks, an active
  room and completed session, the session header as a precondition, an
  existing draft, the exact acknowledged revision and a valid stored config.
  It stamps locked_at only when null, re-checks expiry after the write and
  returns status/opaque_id/revision/config/locked_at/expires_at without
  touching config or revision. Revoked from PUBLIC, anon and authenticated;
  granted to service_role only.
  New wizard/steps/done-step.tsx (231 lines) + done-step.module.css (52)
  mount ?step=done as "Your strip is ready": a read-only
  CompositionStripPreview with the locked UTC date, host Lock strip disabled
  until canFinalize, guest "Waiting for the host to lock the strip", and
  rewritable notices for loading, finalizing, conflict, host_required,
  composition_not_ready, session_changed, invalid_render_config and
  unavailable. Once locked, LockedStripActions decodes the four previews
  (crossOrigin anonymous, 12s timeout capped to the room deadline, waits for
  document.fonts.ready), pre-renders renderStripPng so Share can open from
  the click, and offers Save strip (object-URL anchor, filename
  photobooth-{code}-{date}.png), Share (navigator.share with a canShare files
  check, AbortError swallowed, download fallback) and per-code render notices
  with Retry PNG. Host and guest render the same locked markup.
  capture-composition-client.ts carries lockedAt on a locked ready reply and
  adds parseFinalizeCaptureCompositionReply: a 200 must be locked at exactly
  the acknowledged revision before the deadline, 403 host_required, 409
  revision_conflict and 400 invalid_render_config are surfaced, everything
  else degrades safely. capture-gallery.ts/-server.ts add isHost to the
  snapshot and its validator. capture-composition-server.ts wraps the new RPC
  with the session header. use-capture-composition.ts adds finalizing,
  finalize(), canFinalize (host + saved + active + ready/retryable), lockedAt,
  a background watch request on GALLERY_POLL_INTERVAL_MS and window focus for
  guests, a foreground request that cancels a background one, and a lock path
  that keeps unsaved local edits while disabling writes. gallery/page.tsx and
  capture-gallery-client.tsx route step=done; style and decorate opt into the
  guest watch and swap their CTA for "View final strip" when locked; decorate
  shows "Finish" once the decorations are saved.
  strip-renderer.ts adds showDate/date metrics (10px / 1.2 / 700), grows the
  footer, exports getStripDate, accepts an optional lockedDate in
  renderStripPng and draws the UTC date in the caption colour; the filename
  reuses getStripDate. composition-strip-preview.tsx/-.module.css accept
  lockedAt, add the <time> date row, force the export width on Done and report
  the four photos visible immediately so Save/Share have bytes while the
  strip is offscreen. capture-strip-preview.ts re-exports getStripDate.
  Tests grew: test-capture-composition.mjs +3 groups (migration pattern and
  authority checks, finalize acceptance/refusals, SQL failure mapping),
  test-capture-gallery.mjs +1 (host flag independent of position),
  test-capture-composition-client.mjs +4 (finalize parsing, host lock with
  conflict and lost-reply retry, guest watch cadence/focus keeping unsaved
  edits, Done markup for host, guest, locked, missing photo and legacy
  collages), test-capture-strip-preview.mjs +1 locked style assertion,
  test-strip-renderer.mjs +1 (preview date markup, canvas text, filename) and
  scripts/lib/capture-gallery-fixtures.mjs +1 isHost field.
  Tests not recorded in this commit: the message has no body and supplies no
  counts. Run here on a clean tree at d2f0279 instead: npm run test:capture ->
  119 groups pass (13 synchronized-capture, 31 capture-gallery, 22
  capture-composition, 26 capture-composition-client, 13
  capture-strip-preview, 14 strip-renderer); npx --no-install tsc --noEmit
  --incremental false -> exit 0; npm run lint -> 0 errors, 154 warnings, none
  in the 14 touched .ts/.tsx files; node scripts/test-webrtc.mjs -> 10 groups
  pass; node scripts/test-webrtc-origin.mjs -> 15 groups pass; git diff
  --check HEAD~1 HEAD -> clean.
  Unverified: no npm run build (M4 only); migration 012 is NOT applied --
  npx supabase migration list --linked shows local 012 with a blank remote for
  faiwhrqwpakfrnrdpmvi, so the finalize RPC does not exist there and the route
  cannot lock anything on production; no browser render, so no real PNG, no
  Save click, no Share sheet or cancellation and no iOS Safari/Android parity;
  no 375/768/1440 visual pass on Done; no two-device lock (guest read-only
  proven only in mocked state/timers); no live composition GET/PUT and no
  Postgres execution of 012.
  No unrelated tooling or docs bundled; the only non-runtime change is the
  isHost field in the test fixture. Tree clean after commit.
  Next: push 012, then prove host lock + guest read-only on two devices and
  Save strip on desktop Chrome and iOS Safari; the M2 two-device close-out is
  still open.

2026-12-09  c93cae3  feat(gallery): share one strip layout between preview and export
  M3.3 renderer checkpoint (8 files, +777/-72). New
  src/lib/strip-renderer.ts (344 lines) is now the only strip geometry and
  carries the new guided-flow PNG renderer. Exports STRIP_STYLE_METRICS (plain 6/8/0/0/0,
  polaroid 8/8/24/0/0, retro 6/12/0/3/2 as gap/inset/footer/border/
  photoBorder), STRIP_SIZE_METRICS (4cut 220/208 footer 28; polaroid 260/220
  footer 32; the reserved 2x2 and 2cut still reuse the four-cut geometry),
  STRIP_EXPORT_WIDTH 1200, STRIP_EXPORT_SCALE and STRIP_EXPORT_MAX_HEIGHT
  4096, and STRIP_PREVIEW_ANCHORS (four corners then four mid-edges).
  getStripLayout(sizeId, stripStyle, {gallery, captionLineCount}) returns
  width/mobileWidth/height, inset/gap/border/photoBorder, border colour #1a1a1a,
  radius 0 in the gallery and 2/3 in the wizard, 4:3 photo frames and 4:3
  image rects per slot, the footer box and caption metrics (14px/1.5/500 in
  the gallery, 12px/1.25/700 in the wizard), sticker font/size/shadow and
  anchor coordinates inside the photo column. Also getStripCoverCrop,
  normalizeStripCaption, getStripCaptionColor (light text on #000000, black
  and slate frames), getStripFilename -> photobooth-{code}-{YYYY-MM-DD}.png,
  and renderStripPng(config, photos, getServerNow): validates all four slots
  (missing photo, failed decode, expired signed preview before and after
  encoding), creates a canvas, refuses a filter it cannot apply, measures
  caption lines with the preview's own DOM Range so native breaks match (with
  a canvas-measure fallback), scales the layout to min(1200/width,
  4096/height), clips to the strip radius, paints the preset border, clips
  and filters each photo, draws stickers at the shared anchors and the
  caption in the footer, and returns a PNG Blob or a typed retryable error
  (canvas_unavailable, filter_unavailable, canvas_tainted, render_failed,
  image_*).
  capture-strip-preview.ts deletes its duplicate STRIP_PREVIEW_STYLES,
  STRIP_PREVIEW_SIZES and caption helpers and re-exports getStripLayout,
  STRIP_PREVIEW_ANCHORS, STRIP_PREVIEW_SIZES, STRIP_PREVIEW_STYLES and the
  caption helpers from the renderer; only the filter map, background colour
  and slot resolution stay.
  composition-strip-preview.tsx drops its local STRIP_STICKER_ANCHORS copy,
  computes one layout with { gallery: !inWizard } and feeds the CSS module
  custom properties: gap, inset, footer height, border, photo border, border
  colour, strip/photo radius, photo aspect ratio, caption padding/top/size/
  line-height/weight, sticker font/size/shadow, plus width and mobile width
  whenever the wizard or a sizeId applies. The CSS module consumes them
  (padding-block-end is now the footer height, frame is content-box with
  aspect-ratio var and border radius, empty slots switch the dashed border to
  an inset outline), and the duplicated wizard overrides for padding, radius
  and caption metrics are gone.
  package.json appends scripts/test-strip-renderer.mjs to npm run
  test:capture. New scripts/test-strip-renderer.mjs (374 lines, 13 groups)
  covers layout sums, desktop/mobile preview parity with the scaled export,
  cover crop, anchor ordering, frame and retro borders, filter clipping,
  caption wrapping/80-code-unit cap/contrast, DOM line breaks, export caps and
  filename, plus every failure path against a mocked Canvas 2D context.
  Existing suites inject the new module: test-capture-composition-client.mjs
  compiles the renderer and passes it to capture-strip-preview, and
  test-capture-strip-preview.mjs does the same.
  Tests not recorded in this commit: the message has no body and supplies no
  counts. Run here on a clean tree at c93cae3 instead: npm run test:capture ->
  110 groups pass (13 synchronized-capture, 30 capture-gallery, 19
  capture-composition, 22 capture-composition-client, 13 capture-strip-preview,
  13 strip-renderer); npx --no-install tsc --noEmit --incremental false ->
  exit 0; npm run lint -> 0 errors, 154 warnings, none in the touched files;
  node scripts/test-webrtc.mjs -> 10 groups pass; node
  scripts/test-webrtc-origin.mjs -> 15 groups pass.
  Unverified: no npm run build (M4 only); the renderer is exercised against a
  mocked canvas only, so no real PNG exists and no browser, iOS Safari or
  Android Chrome parity run was done; no 375/768/1440 visual pass on the
  restyled preview; no live composition GET/PUT. renderStripPng has no caller
  in src/, so the app still cannot export anything, and the footer draws no
  date -- the date appears only in getStripFilename.
  No unrelated tooling or docs bundled beyond the test wiring. Tree clean
  after commit.
  Next: host lock (finalize route/RPC) and the done screen that calls
  renderStripPng with Save strip/Share, plus footer date text; the M2
  two-device close-out is still open.

2026-12-09  ae26fe5  feat(gallery): add the decorate step with stickers and caption
  M3.2 decorate checkpoint (12 files, +779/-117). New
  wizard/steps/decorate-step.tsx (205 lines) + decorate-step.module.css (198)
  mount ?step=decorate as "Decorate" inside WizardShell, with Frame/Shoot/Pick
  marked complete and a back link to ?step=style that confirms when the strip
  is unsaved. Stickers tab: five emoji from FINALIZED_STICKER_EMOJIS (heart,
  star, sparkle, flower, smiley) fill the next free slot of the eight
  STRIP_STICKER_ANCHORS; a placed list shows "n of 8" and removes each
  sticker with focus recovery; the grid is arrow-navigable and its add buttons
  report aria-disabled once all eight slots are filled. Text tab: an 80-char
  caption textarea (FINALIZED_CAPTION_MAX_LENGTH) with a live counter,
  aria-invalid and the route's Unicode error. Tabs are Stickers / Draw / Text
  with Draw disabled and marked Soon; there is no caption colour control and
  no 1/4 pagination. "Save decorations" is revision-checked; Saved, Not saved,
  Partner changed the strip, Load latest, Retry draft, locked and retryable
  notices reuse the draft hook, and the controls stay disabled until four
  picks are saved.
  composition-strip-preview.tsx exports STRIP_STICKER_ANCHORS (four corners,
  then four mid-edges) and adds a decorating mode: stickers render as
  absolutely positioned spans inside a new photoStack wrapper, the caption
  stays visible while decorating, and the wizard styling now keys off
  data-wizard so the picker and decorate share it while the picker still
  hides stickers.
  capture-composition-client.ts makes stickers first-class draft state:
  EditableCompositionConfig no longer omits them, createCaptureCompositionDraft
  carries config.stickers instead of a separate pass-through field,
  isCaptureCompositionDirty compares slot, id and emoji, and the PUT body maps
  only id/emoji/slot. use-capture-composition exposes savedConfig (revision >
  0 only) and returns !locked from load. style-step.tsx drops its local
  filter baseline for savedConfig and its CTA becomes "Continue to
  decorations": it saves a pending filter, waits for the result, then pushes
  ?step=decorate. gallery/page.tsx titles step=decorate "Decorate" and passes
  it through; capture-gallery-client mounts DecorateStep for it.
  Suites grew: test-capture-composition-client.mjs +166 (sticker dirty checks,
  a two-client sticker/caption save and conflict round trip, and a DecorateStep
  render that fills and frees slots and validates the caption),
  test-capture-strip-preview.mjs +99 (anchor positions, picker hides stickers,
  style step save-then-continue).
  Tests not recorded in this commit: the message lists none and no group
  counts were supplied. Run here on a clean tree at ae26fe5 instead: npm run
  test:capture -> 97 groups pass (13 synchronized-capture, 30 capture-gallery,
  19 capture-composition, 22 capture-composition-client, 13
  capture-strip-preview); npx --no-install tsc --noEmit --incremental false ->
  exit 0; npm run lint -> 0 errors, 154 warnings, none in the touched files;
  node scripts/test-webrtc.mjs -> 10 groups pass; node
  scripts/test-webrtc-origin.mjs -> 15 groups pass; git diff --check over the
  commit -> clean.
  Unverified: no npm run build (M4 only), no browser render of decorate or
  style, no 375/768/1440 visual pass, no two-device sticker/caption sync, no
  live composition GET/PUT or saved v2 draft on faiwhrqwpakfrnrdpmvi.
  Gaps vs MASTER_ROADMAP deliverable 2: five curated emoji instead of 20, no
  caption colour, no 1/4 pagination; Draw is honestly Soon. No migration,
  tooling or docs bundled. Tree clean after commit.
  Next: strip-renderer.ts shared by preview and PNG, then host lock and the
  done screen; the M2 two-device close-out is still open.

2026-12-08  0f2ef0d  feat(gallery): add the style step with shared photo filters
  M3.1 filter screen checkpoint (19 files, +942/-103) that also carries the
  M2 config-v2 validator repair and the Supabase MCP config; the user treats
  it as one checkpoint, not separate milestones. New
  wizard/steps/style-step.tsx (178 lines) and style-step.module.css (208)
  mount ?step=style as "Pick a filter": a keyboard-navigable grid of eight
  preset cards, each previewing the slot-0 pick through its CSS filter, a
  live CompositionStripPreview picker, the saved filter's label, an
  aria-live line with Saved / Not saved / Partner changed the strip, Load
  latest, Retry draft and a Save filter button enabled only when the filter
  differs from the acknowledged one. The back link asks before discarding an
  unsaved filter, and a stored legacy filter is appended to the grid rather
  than hidden.
  New src/lib/photo-filters.ts is the single filter source: eight presets
  (original, mono, retro, film, cool, peach, automat, tower) plus three
  legacy ids (vintage, grayscale, warm) and PHOTO_FILTER_CSS.
  photo-strip-finalization re-exports PhotoFilter and derives
  FINALIZED_PHOTO_FILTERS from it; capture-strip-preview's
  STRIP_PREVIEW_FILTERS becomes PHOTO_FILTER_CSS; the photo-strip-editor
  (legacy ids only) and composition-draft read the same labels, and the
  pick step shows the filter through CompositionStripPreview. pick-step.tsx
  adds useRouter/useTransition, canContinue when the
  draft is saved with four picks, a "Continue to filters" submit label and
  navigation to ?step=style. gallery/page.tsx accepts step=style and titles
  it "Pick a filter"; capture-gallery-client mounts StyleStep and shares one
  stepProps object with PickStep.
  supabase/migrations/010_composition_config_v2.sql parenthesizes the
  backgroundColor CASE that plpgsql parsed wrong and moves photoFilter to an
  explicit 11-id allowlist before substituting "original" for the classic
  validator, so non-legacy presets no longer fail invalid_render_config. New
  011_repair_composition_validators.sql (187 lines) CREATE OR REPLACEs both
  validator bodies and re-revokes PUBLIC/anon/authenticated: the render
  validator gains the 11 filter ids and the composition validator keeps the
  closed v2 shape while accepting every preset.
  Bundled unrelated tooling: opencode.jsonc adds the Supabase MCP remote
  server for project ref faiwhrqwpakfrnrdpmvi.
  Tests not recorded in this commit: the message lists none and no group
  counts were supplied. User-supplied on a clean tree: npm run lint -> 0
  errors, 154 warnings; npm run test:capture -> all groups pass. tsc, build,
  test-webrtc and test-webrtc-origin were not reported for this commit. The
  suites themselves grew (strip preview +211, composition client +58,
  composition +33), so its group count is not comparable to 89 at d94607b.
  Live, user-supplied: npx supabase db push --remote applied 011; migration
  list shows 009/010/011 local + remote on faiwhrqwpakfrnrdpmvi;
  whitespace-stripped prosrc MD5 matches the repo for both validators
  (0ef68b5f..., e3df58df...). Calls: v2 config true; extra key, unknown
  booth, wrong frame colour, missing setup, duplicate slot, three photos,
  sepia, 81-char caption and bad emoji false; all 11 filters true; anon and
  authenticated still cannot execute either validator.
  Unverified: no live composition GET/PUT or saved v2 draft, no two-device
  pick sync, no 375/768/1440 visual pass on pick or style, no npm run build
  (M4 only), and no disposable replay of 009-011 -- 011 went straight to
  production, which MASTER_ROADMAP lists as an M2 risk. Docs follow-up
  a1a56fd syncs the migration status in MASTER_ROADMAP, MVP_SCOPE,
  DEVELOPMENT_WORKFLOW and UI_CLONE_SPEC; docs only, no code.
  Next: M3 decorate (stickers + caption), then the shared renderer, while
  the M2 two-device close-out runs.

2026-12-08  d94607b  feat(gallery): save the booth frame and size in the strip config
  M2.3 config v2 setup checkpoint (12 files, +432/-108). room-setup.ts adds
  ROOM_FRAME_COLORS, one canonical colour per frame (black #17171c, white
  #ffffff, cream #f2e3c6, pink #f7a8c4, blue #9cc4f5, mint #a9e2c8, slate
  #6b7280). capture-composition.ts adds CaptureCompositionSetup and
  isCaptureCompositionSetupId, extends CaptureCompositionConfigV2 with
  boothId/sizeId/frameId (sizes include the reserved 2x2 and 2cut), and
  accepts exactly two shapes: the five-field v1 config, or a closed ten-field
  v2 object whose backgroundColor must equal ROOM_FRAME_COLORS[frameId]; the
  remaining render fields go through the classic validator with a white
  colour substituted. capture-composition-client.ts adds
  resolveCaptureCompositionSetup, which validates the stored ids and else
  restores the room's setup snapshot using the room code parsed from the
  /room/[code]/gallery path; the draft now copies the setup fields, counts
  them as dirty, and writes the resolved setup plus the frame's canonical
  colour, clamping stripStyle/photoFilter to the finalised lists. The older
  draft panel's five background presets still map onto frame ids
  (white/black/cream/mint/pink) when the frame did not change.
  capture-strip-preview.ts adds STRIP_PREVIEW_SIZES (4cut 220/208, polaroid
  260/220; 2x2 and 2cut reuse the four-cut geometry until their layouts
  exist), getStripPreviewBackgroundColor, and light caption text for #17171c
  and slate as well as #000000. composition-strip-preview.tsx/-.module.css
  always apply the style tokens, so the picker no longer zeroes borders or
  drops the filter, drive width from --strip-width/--strip-mobile-width,
  keep the placeholder centred over each frame, and give the picker retry a
  44px tap target. pick-step.tsx merges the resolved setup into the preview
  config; pick-step.module.css moves the card to --surface, makes the sticky
  footer solid and widens the desktop preview column to 256px/30%. The
  rewritten supabase/migrations/010_composition_config_v2.sql (189 lines)
  validates the closed v2 shape, allowlists booth and size ids, pins
  backgroundColor to the frame colour through a CASE, then runs the classic
  render checks; the exact v1 shape is still accepted.
  Tests not recorded in this commit: the message body lists none. Run here
  on a clean tree at d94607b instead: npm run test:capture -> 89 groups pass
  (13 synchronized-capture, 30 capture-gallery, 18 capture-composition,
  18 capture-composition-client, 10 capture-strip-preview); npx --no-install
  tsc --noEmit --incremental false -> exit 0; npm run lint -> 0 errors, 154
  warnings, none in the touched files; node scripts/test-webrtc.mjs -> 10
  groups pass; node scripts/test-webrtc-origin.mjs -> 15 groups pass.
  Unverified: no npm run build (M4 only), the rewritten 010 has not been
  dry-run or applied, no live composition GET/PUT or save, no two-device
  pick, no 375/768/1440 visual pass. The 2026-12-07 dry run predates this
  migration text. Bundles no unrelated tooling or docs; tree clean after
  commit. Gaps: ready-step backgrounds/filters stay preview-only and
  per-device, and the setup only reaches the partner once a draft is saved.
  Next: apply 010, two-device pick sync, then M3.

2026-12-08  3761ab7  feat(gallery): add the pick your 4 strip step
  M2.3 pick + config v2 checkpoint (15 files, +1334/-118). New
  wizard/steps/pick-step.tsx (254 lines) + pick-step.module.css (331):
  "Pick your 4" inside WizardShell with a 12-photo grid, numbered selection
  badges, aria-pressed tiles, arrow-key grid navigation, tap to toggle,
  replace-oldest once four are picked (array order records pick order, slot
  records print position), slot-move controls that swap two picks, a polite
  "n of 4 selected" counter, a live strip preview, Back to all photos with
  an unsaved-changes confirm, and a Save selection button enabled only at
  exactly four picks. Loading, saving, saved, not-saved, retryable, locked
  and "Partner changed the strip -" states are announced, with Load latest
  and retry controls. The gallery grid mounts it for ?step=pick (and for a
  bare link, via history.replaceState) and adds a "Pick your 4" link to the
  completed gallery; the gallery page now emits a step-aware title.
  composition-strip-preview.tsx/-.module.css grow a picker variant: config
  may be null, exactly four slots render in strip order, empty slots show a
  "+" placeholder, and picker mode drops the heading, caption and styling
  tokens and labels ownership as you/partner. capture-strip-preview.ts
  resolves slots through findCaptureCompositionPhoto instead of assuming all
  twelve photos.
  capture-composition.ts adds CAPTURE_COMPOSITION_SLOT_COUNT (4),
  SelectedPhoto and CaptureCompositionConfigV2 {schemaVersion: 2,
  selectedPhotos}; v1 configs stay valid, v2 requires the exact key set,
  four entries, moment 1-6, position A|B, slot 0-3, unique moment:position
  pairs and unique slots, and no extra keys per pick. capture-composition-
  client.ts builds v2 bodies without sessionId, includes the selection in
  dirtiness, suggests moments 1-4 A for a revision-zero draft, and requires
  schemaVersion in a 200 reply. The PUT route no longer trusts a client
  sessionId: it resolves the authorized gallery snapshot, rejects any pick
  missing from it, and maps gallery 401 to room_access_denied and 409 to
  composition_not_ready. supabase/migrations/010_composition_config_v2.sql
  (185 lines) replaces is_valid_capture_composition_config (v1 exact shape
  still accepted, v2 closed shape, 4 unique pairs and slots, REVOKE from
  PUBLIC/anon/authenticated) and save_capture_composition (validator call
  swapped only; 009 locks, grants and preconditions retained).
  Tests run on this tree (clean at 3761ab7), not provided by the commit:
  npm run test:capture -> 86 groups pass (13 synchronized-capture, 30
  capture-gallery, 17 capture-composition, 16 capture-composition-client,
  10 capture-strip-preview); npx --no-install tsc --noEmit
  --incremental false -> exit 0; npm run lint -> 0 errors, 154 warnings,
  none in the eight touched .ts/.tsx files; node scripts/test-webrtc.mjs ->
  10 groups pass; node scripts/test-webrtc-origin.mjs -> 15 groups pass.
  Unverified: npm run build (M4 only), no two-device pick sync, no
  375/768/1440 visual pass, no live GET/PUT against the composition route,
  and 010 has not been dry-run or applied -- until it is, v2 saves fail
  invalid_render_config.
  Gaps: MASTER_ROADMAP M2 deliverable 5 also lists boothId, sizeId and
  frameId, which this commit does not add; setup choices remain per-device
  in sessionStorage. No unrelated tooling or docs in this commit; the
  preceding chore fac6335 untracked supabase/.temp and added it to
  .gitignore. Next: apply 010, two-device pick sync, then M3.

2026-12-08  68083f0  feat(rooms): restyle the synchronized shoot screen
  M2.2 shoot checkpoint (6 files, +877/-254; 545 of the insertions are the
  new CSS module). New camera/synchronized-capture-view.module.css rebuilds
  the shoot screen on the light tokens: centered "Say cheese" h1, 48rem
  single column, paired stage, participant and connection pills, six
  progress dots with check marks, latest-pair photo grid, flash and
  countdown overlays, notice, action bar, controls, clock line, a room-shell
  wrapper driving data-shoot/data-capturing, and a room-details disclosure.
  synchronized-capture-view.tsx drops the separate "Bring both cameras"
  screen: an inactive camera renders a camera icon placeholder with "Your
  camera is off" / "Allow camera access in your browser" and a Share my
  camera CTA inside the same layout, so heading and progress row persist.
  The six-cell moment grid becomes an ordered dot list built from
  CAPTURE_MOMENT_COUNT with sr-only status text and aria-current; the
  header clock moves to a footer "Clock sync ±n ms"; status copy is
  rewritten; a new "Latest pair" section shows the last completed moment's
  two signed previews with a "Photo secured" fallback; readiness, retry and
  reconnect controls move to ui/button with secondary/primary variants;
  the countdown now announces through a visually hidden aria-live region
  instead of the overlay. New headingRef prop lets the room focus the shoot
  heading. dual-camera-stage.tsx consumes the shared module for the paired
  variant and dims an idle connection dot with bg-ink-3.
  room-client.tsx adds the RoomSetupUrlStep split (setupUrlStep vs
  setupStep), renders the synchronized shoot full width when there is no
  setup screen, the room is active and viewMode is camera, keeps CameraView
  and legacy-room styling for the classic experience, folds the old room
  status block into a Room details <details> on the shoot, restyles the
  end-room dialog for the shoot, lowercases the dialog buttons, and wraps
  the wizard in a roomShell div. room-setup.ts replaces getSetupStep with
  getSetupUrlStep (camera maps to 'shoot') and maps a requested shoot step
  back to the camera stage in restoreRoomSetup; a direct shoot link no
  longer overwrites saved setup. room/[code]/page.tsx accepts step=shoot
  and resumes capture only for a bare link or a shoot link. Capture and
  WebRTC logic is unchanged in this diff. Tests not recorded in this
  commit: tsc, lint, test:capture, test-webrtc, test-webrtc-origin and build
  were not reported as run; no visual or two-device check, and no
  shoot-screen suite exists. No unrelated tooling or docs bundled. Tree has
  only the never-commit supabase/.temp/cli-latest bump. Next: verify, then
  M2.3 pick 4 of 12.

2026-12-07  3118e2b  feat(rooms): add ready step with background and filter previews
  M2.1 get ready screen, the first M2 deliverable (6 files, +627/-20). New
  wizard/steps/ready-step.tsx mounts DualCameraStage variant="paired" with
  the room-owned local video and the partner stream, a Share camera / Try
  again prompt, a partner-status pill, camera and connection error blocks
  with stop-sharing and reconnect actions, a six-slot Capture order row
  (CAPTURE_MOMENT_COUNT), and an "I'm ready" CTA disabled until the room is
  active. The right panel is a Background / Face filter tablist
  (Home/End/arrow keys) with six CSS backgrounds plus none (blush, peach,
  lilac, mint, sky, honey) and four CSS filters plus none (soft, warm,
  mono, vivid); copy says the filter is preview-only and photos stay
  unchanged, and no face tracking is claimed. Toolbar shows the 3s
  countdown (CAPTURE_COUNTDOWN_MS) and a disabled Song / Soon button; the
  spec's 1 by 1, Guide, Flash and Flip controls are absent. New
  ready-step.module.css restyles the shared stage, swatches and filter
  variables. room-setup.ts adds 'ready' to SETUP_STEPS, BACKGROUND_IDS/
  FILTER_IDS, and sanitised backgroundId/filterId defaults (none).
  room-client.tsx mounts ReadyStep, moves frame.next to ready and
  ready.next to camera, sets the rail to Shoot with Frame completed, binds
  the stream to the ready video and detaches srcObject on unmount, stops
  the camera when backing out of ready, focuses the heading whenever setup
  can run (fixes the invite screen), and drops the next-to-invite fallback
  so Next always follows setupScreen.next. room/[code]/page.tsx computes
  initialSetupStep (now including ready) before the resume probe and only
  skips setup when status is not_ready and no step was requested, so an
  explicit setup link no longer jumps to a camera session another device
  initialized. setup-steps.module.css moves the card shadow into
  --option-shadow so the checked and focus-visible rings compose.
  Unverified: backgrounds and filters are preview-only and stored per
  device in sessionStorage, not in the composition draft (M2 config v2);
  shoot, pick, config v2 and migration 010 are not started. Tests not
  recorded in this commit: tsc, lint, test:capture, test-webrtc,
  test-webrtc-origin and build were not reported as run; no visual or
  two-device check, and no ready-step suite exists. Bundles the setup-state
  and shared card-focus changes the new step needs; no unrelated tooling or
  docs. Tree clean after commit. Migration 009: recorded applied on the
  remote project by the 2026-12-07 dry run (section 5); objects unverified.
  Next: verify, then M2.2 shoot restyle.

2026-12-06  9162e37  feat(rooms): add booth, invite, size and frame setup steps
  M1 setup checkpoint (16 files). New src/lib/room-setup.ts: booth/size/
  frame id allowlists, RoomSetup types, invite-review and camera stages,
  sessionStorage read/save at photobooth:setup:<code>, and restoreRoomSetup
  that sanitises stored values and falls back to classic/4cut/white/booth.
  New wizard/steps/: booth-step (six cards), invite-step (tiled code, copy
  link and code, Web Share with copy fallback, waiting/joined state, 1.2s
  auto-advance when joined, optional End room) plus JoinInviteButton,
  size-step (4 cut and Polaroid selectable; 2x2 and 2 cut marked Soon),
  frame-step (seven colours), with setup-steps.module.css and per-step
  modules. room-client.tsx splits RoomClient into a thin keyed
  PhotoStripProvider wrapper and RoomSession(props), mounts the setup
  screens ahead of the camera UI, syncs ?step= via history.replaceState,
  restores from URL then storage, focuses the setup heading on change, adds
  a camera-to-frame back path, and extracts openEndRoomDialog.
  room/[code]/page.tsx reads step and experience, passes initialSetupStep
  and skipSetup, and shows JoinInviteButton on the unavailable screen when
  the URL looks like a plain invite. Bundled unrelated dev tooling:
  next.config.ts allows *.ngrok-free.app, *.ngrok-free.dev and *.ngrok.app;
  package.json adds "tunnel": "ngrok http 3000"; webrtc-origin.ts renames
  the Quick Tunnel regex to DEV_TUNNEL_HOSTNAME and adds the ngrok domains;
  test-webrtc-origin.mjs adds a same-boundary ngrok check. Choices persist
  per device only — not shared and not written to the composition draft
  (M2 config v2). Tests not recorded in this commit: tsc, lint,
  test:capture, test-webrtc-origin and build were not reported as run; no
  visual or two-device run. Migration 009 still unapplied. Tree clean after
  commit. Next: verify M1, then M2.1 get ready screen.

2026-12-05  0526cf4  feat(ui): introduce light pink design system and wizard shell
  M1 checkpoint, UI only (12 files). globals.css carries the light/pink token
  set (pink ramp, ink/line scales, radii, booth shadows, CTA and hero
  gradients), a Tailwind @theme inline mapping, and .booth-button/.booth-focus
  helpers; .legacy-room isolates the old dark room CSS. layout.tsx loads
  Nunito Sans as --font-nunito and sets viewport-fit cover. New
  ui/button.tsx and wizard/ (wizard-shell, step-rail with Frame/Shoot/Pick/
  Style/Done, timer-pill, back-pill). room-client.tsx mounts WizardShell,
  derives the current step from photo/view state, and wraps the existing
  camera/gallery branches so they still render. page.tsx rebuilt as gradient
  hero + white card with working Start a room / Join a room (code form,
  pending/error states, pageshow reset) and a sample strip illustration;
  room/[code]/page.tsx and the room entry/ended/unavailable states restyled.
  Not built: booth, invite, size and frame screens, URL step restore, and
  most of the UI kit (only Button exists). Tests not recorded in this
  commit: tsc, lint, test:capture and build were not reported as run.
  Migration 009 still unapplied. Tree clean after commit.
  Next: M1.5 booth picker.

2026-12-03  daf2a86  chore: retire stale progress tooling and starter assets
  Committed the tooling/cleanup half of the docs overhaul: progress, scribe
  and ship agents plus next/record/ship commands now describe milestone
  checkpoints instead of micro-slices; removed the obsolete
  scripts/progress-report.mjs and the npm run progress alias that parsed the
  archived feature matrix; deleted the five unused Next starter SVGs in
  public/. package.json still parses. No app code changed. tsc, lint,
  test:capture and build were already run green on this tree (see §5).
  Working tree clean. Next: M1.1 tokens + shell.

2026-12-03  a076b6e  docs: rebuild design system, UI spec and roadmap
  Replaced DESIGN.md with the light/pink reference system (tokens, Nunito Sans,
  wizard shell, option cards, strip preview, dialogs, motion, responsive,
  accessibility, anti-patterns). Added UI_CLONE_SPEC.md with 11 screens,
  copy, states, data and code map. Rewrote MASTER_ROADMAP.md into four big
  milestones (M1 shell, M2 shoot/pick, M3 style/output, M4 ship),
  MVP_SCOPE.md with the new launch gates and cut list, PROGRESS.md,
  DEVELOPMENT_WORKFLOW.md, docs/README.md and archive/README.md. Archived
  PRODUCT.md, PRODUCT_VISION.md, PROJECT_REASSESSMENT.md,
  FEATURE_STATUS_MATRIX.md, M1-M4 reconstruction docs and
  SHARED_PHOTO_STRIP_V1. Added backend-reference banners to ARCHITECTURE.md
  and DATABASE.md; rewrote README.md and Claude.md for the new direction.
  Docs only; no app code changed. Re-ran tsc (pass), lint (0 errors, warnings
  only), test:capture (13 capture + 30 gallery groups pass) and build (pass).
  Not in this commit, still uncommitted: .opencode prompts, package.json
  alias removal, scripts/progress-report.mjs deletion, five public/*.svg
  deletions. Next: M1.1 tokens + shell.

2026-12-02  16be8e1  feat(capture): add live strip preview to the shared draft
  P4-lite: src/lib/capture-strip-preview.ts maps the four filters to CSS
  values, the three frames to gap/inset/footer/border tokens, and slot labels
  to capture order plus participant labels; it also normalizes the caption.
  composition-strip-preview.tsx renders the twelve cached photos as a fixed
  vertical figure, gates image src on IntersectionObserver demand, shows
  Loading/unavailable placeholders with per-photo retry, and drops entries
  past their TTL. composition-draft.tsx mounts it inside the draft panel,
  two columns from 880px; capture-gallery-client.tsx ref-counts gallery and
  strip visibility. package.json adds scripts/test-capture-strip-preview.mjs
  (7 checks) to test:capture. Tests not recorded: neither the new suite nor
  the full capture suite was reported as run. tsc, lint, build and the other
  suites were not rerun. No unrelated work bundled.

2026-12-02  69eb1bd  feat(capture): add client composition draft editor
  P3-lite B: src/lib/capture-composition-client.ts builds a draft from the
  server snapshot, detects dirtiness, builds the PUT body with
  expectedRevision, validates the caption and parses the 200/409 replies;
  use-capture-composition.ts loads the draft from the gallery, saves only on
  request, adopts the conflict revision/config on "load latest", and stops on
  room access loss or deadline. composition-draft.tsx + .module.css render
  background, frame, filter and caption controls with Loading/Saving/Saved/
  Not saved/Conflict notices. Tests not recorded. tsc, lint, build and other
  suites were not rerun.

2026-12-01  1e9e497  feat(capture): add shared composition draft with revisions
  P3-lite A: migration 009 adds capture_compositions (session_id PK, config
  jsonb, revision, locked_at, RLS, service-role-only load_/save_ RPCs) and
  GET/PUT /api/rooms/[code]/capture-session/composition does capability
  check, 16 KiB bound, field allowlist, initialize-once and expected_revision
  conflict returning 409. No UI, no item table, no receipts, no lock action.
  Migration 009 is NOT applied to any database. Verified: node
  scripts/test-capture-composition.mjs, 14 groups pass (2026-12-01) — SQL
  text patterns and mocked Supabase calls only, no Postgres or browser.

2026-11-29  0711dc8  feat(rooms): add room code copying and show local expiry
  P1b-lite: copy button with selectable fallback and aria-live feedback,
  local deadline in the room code card, landing copy rewritten to six
  synchronized moments / twelve photos / classic four-photo editor /
  30-minute rooms. Physical clipboard and AT checks still pending.

2026-11-28  Right-sized scope + progress agent
  Added MVP_SCOPE.md, .opencode/agents/progress.md, /next command and
  npm run progress. Corrected two stale matrix rows. No app code changed.

2026-11-28  Progress baseline
  Created this ledger + scripts/progress-report.mjs. No source changes.

2026-11-24  c17e9ea  fix(rooms): harden admission and mutation request security
  P1a: crypto RNG, shared request-security helper, admission retry/collision
  handling, tests for admission + request policy.

2026-11-24  73708b3  docs: add project reassessment and phased roadmap
  Five planning documents; no implementation.

2026-11-09  a25138c  feat: implement shared synchronized photo gallery
  Read-only twelve-photo gallery, protected previews, resume/handoff.

2026-11-04  a84f1cb  feat: implement synchronized six-moment capture
  Six paired moments, common-deadline scheduling, missing-side recovery.
```

---

## 7. The ritual (milestone mode)

**Session start**
1. Read this file, then `git log --oneline -5`, then `git status --short`.
2. Confirm the active milestone/task still matches reality; if not, fix this file first.
3. State the milestone outcome in one sentence before coding.

**During a milestone**
- Build the vertical outcome, not a layer of helpers.
- Keep the camera/gallery branches working behind the new shell at all times.
- Run the relevant test suite after each risky change, not after every file.

**Milestone end**
1. Run `npm run test:capture`, the WebRTC/origin suites, `tsc`, `lint`, `git diff --check`; run `build` before M4 ships.
2. Update the milestone ledger with commit + command result + date.
3. Append one session-log entry: what shipped, what failed, what is blocked.
4. Move the active task line.
5. Commit source and docs separately if the diff is large; never commit `.env.local` or secrets.

**When to distrust this file:** if a row says B/A and no commit hash and command result are next to it, treat it as C.
