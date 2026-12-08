# Photobooth master roadmap — visual parity in four milestones

**Date:** 2026-12-03
**Status:** active plan. Supersedes the previous P0–P7 micro-slice roadmap.
**Strategy:** keep the working capture, WebRTC, gallery, composition and Supabase backend. Rebuild the front-of-house into the light, pink, five-step wizard shown in the reference screenshots. Ship in four large milestones instead of fourteen small phases.

Companion docs:
- [DESIGN.md](../DESIGN.md) — colour, type, components, motion.
- [UI_CLONE_SPEC.md](../UI_CLONE_SPEC.md) — screen-by-screen content and data.
- [MVP_SCOPE.md](MVP_SCOPE.md) — what ships and what is cut.
- [PROGRESS.md](PROGRESS.md) — what is actually done, with evidence.

---

## 1. Rules of engagement

1. **Backend stays.** Do not rewrite room admission, capture sessions, WebRTC signalling, gallery persistence or Supabase RLS. Add only additive config fields and one migration when required.
2. **Visual parity is the goal.** The screenshots are the source of truth for layout, hierarchy, spacing and tone. Copy should match unless it would be dishonest.
3. **No fake features.** A button that cannot do the thing is labelled `Soon` or omitted. This applies to payments, video, print, games, solo mode and group-of-4.
4. **Big milestones, vertical outcomes.** Each milestone ends with a usable journey a human can click through, not a layer of infrastructure.
5. **One milestone, one review.** Commit at the end of a milestone (or at a clearly useful checkpoint inside it). Do not split into 20 tiny slices.
6. **Tests still run.** At minimum: `npm run test:capture`, the WebRTC/origin suites, `tsc --noEmit`, `lint`, and a production build before M4 ships.
7. **No new UI library.** Tailwind v4 + CSS Modules + inline SVG icons. No shadcn, no Framer Motion, no carousel library.
8. **Mobile is the primary device.** Every screen is checked at 375px first, then 768px, then 1440px.

---

## 2. Milestone map

```
M1  Brand + wizard shell + pre-shoot choices        (home → booth → invite → size → frame)
M2  Camera setup + shoot + pick 4                   (ready → shoot → pick)
M3  Style + decorate + final output                 (filter → decorate → done, lock, PNG)
M4  Polish + cleanup + ship                         (responsive, a11y, errors, real-device, deploy)
```

Estimated effort: **M1 2–3 sessions · M2 2–3 · M3 2–3 · M4 1–2.** These are sessions, not weeks. If a milestone exceeds its estimate, cut scope from the "nice" list, not from the core journey.

---

## M1 — Brand and wizard shell

**Outcome:** a stranger can open the site, start or join a room, pick a booth, share the invite code, and then choose size and frame. It looks like the reference. The camera still works underneath.

### Deliverables
1. **Design tokens and font.** Replace the dark variables in `src/app/globals.css` with the light/pink tokens from DESIGN.md. Load Nunito Sans in `src/app/layout.tsx`. Remove dark-only utility classes from the surfaces touched in this milestone.
2. **UI kit.** New `src/components/ui/` primitives: `button`, `pill`, `option-card`, `segmented-control`, `dialog`, `toast`, `icons`, `strip-preview`. Keep each under ~120 lines. Inline SVG icons; no icon package.
3. **Wizard shell.** `src/components/wizard/wizard-shell.tsx` + `step-rail.tsx` + `timer-pill.tsx` + `back-pill.tsx`. Five steps (Frame, Shoot, Pick, Style, Done), URL-driven step, mobile-compact rail.
4. **Home.** Rebuild `src/app/page.tsx` as the gradient hero with white card, Start/Join, three pastel "other ways" tiles marked `Soon`, and the hanging strip mock.
5. **Booth screen.** New step component with the six-card grid from UI_CLONE_SPEC. Persist the choice in `sessionStorage` until a composition exists; then write it to the draft config.
6. **Invite screen.** Five code tiles, copy link, share, waiting state, auto-advance to size on partner join. Reuse the existing room code and presence.
7. **Size and frame screens.** New step components with the grids from UI_CLONE_SPEC. Persist choices in `sessionStorage` until a composition exists; then write them to the draft config.
8. **Route/step state.** `/room/[code]?step=…` derived from server state. Back preserves choices. Refresh restores the step.

### Files
`src/app/page.tsx`, `src/app/layout.tsx`, `src/app/globals.css`, `src/app/room/[code]/page.tsx`, `src/components/room/room-client.tsx`, new `src/components/ui/*`, new `src/components/wizard/*`, `src/lib/room-setup.ts` (new, local setup state).

### Acceptance
- Home, booth, invite, size and frame are visually consistent with DESIGN.md at 375/768/1440.
- Create and join still work; the room cookie still survives navigation.
- Invite auto-advances to size when the second participant joins.
- Refresh on any step restores the same step and choices.
- No dark-theme remnants on these screens.
- `tsc`, `lint`, and the existing tests still pass.

### Risks
- The current `room-client.tsx` is a 42KB monolith. Do not rewrite it in one go: extract the wizard shell first, keep the camera/gallery branches behind the new shell, and move one screen at a time.
- Dark-theme classes are scattered across camera/gallery components. M1 only needs the pre-shoot surfaces; leave camera restyling to M2.

---

## M2 — Camera setup, shoot, pick

**Outcome:** two people can join, get ready, capture six synchronized moments, and pick four photos for the strip. The picker is shared and survives refresh.

### Deliverables
1. **Get ready screen.** Restyle the camera stage into the split local/remote layout. Add the right-side setup panel with Background / Face filter tabs, the six-slot progress row, and the bottom toolbar (`3s`, `1 by 1`, `Guide`, `Flash`, `Flip`, `Song` disabled).
2. **Backgrounds.** Ship 6 CSS colour/gradient backgrounds + `none`. No image assets required. Face filters are CSS filters (`none`, `soft`, `warm`, `mono`, `vivid`). Do not claim ML face tracking.
3. **Shoot screen.** Restyle `synchronized-capture-view.tsx`: light stage, large countdown, six progress dots, flash, A/B thumbnails, retry panel in the new visual language. Keep the capture logic untouched.
4. **Pick your 4.** New `pick-step.tsx`: 12 photos, numbered selection badges, live strip preview, replace-oldest behaviour, keyboard move controls. Persist `selectedPhotos` in the composition draft.
5. **Config v2.** Add `schemaVersion`, `boothId`, `sizeId`, `frameId`, `selectedPhotos` to the composition config. Add migration `010_composition_config_v2.sql` to extend the SQL validator. Keep v1 drafts readable.
6. **Shared draft integration.** Use the existing revision-checked GET/PUT. Show `Saving…` / `Saved` / `Not saved` / `Partner changed the strip`. Do not silently overwrite.

### Files
`src/components/camera/synchronized-capture-view.tsx`, `src/components/camera/dual-camera-stage.tsx`, new `src/components/wizard/steps/ready-step.tsx`, `shoot-step.tsx`, `pick-step.tsx`, `src/lib/capture-composition*.ts`, `supabase/migrations/010_*.sql`, composition route, focused tests.

### Acceptance
- Two devices: create/join → ready → six moments captured → pick 4.
- The selected four survive refresh and are visible to both participants.
- A simultaneous selection change shows the conflict notice instead of losing work.
- The strip preview updates instantly and uses the chosen frame/size.
- Camera permission denied, partner offline and missing-side retry all have clear states.
- Capture/gallery/WebRTC test suites still pass.

### Risks
- Migrations `009`–`011` are recorded on `faiwhrqwpakfrnrdpmvi`; `011` repairs the validator bodies that `010` recorded before its `CASE` fix. Replay `009`–`011` in a disposable environment before claiming M2 done.
- `selectedPhotos` must be resolved server-side against the session snapshot. Do not accept arbitrary photo refs.
- The picker touches the composition API; keep the exact-key validator in sync on client and server or saves will fail.

---

## M3 — Style, decorate, done

**Outcome:** the full journey produces a real PNG that both participants can download. The final strip matches the preview. Host lock works.

### Deliverables
1. **Filter screen.** 8 filters from UI_CLONE_SPEC, filtered sample cards, live preview, persistence.
2. **Decorate screen.** Stickers (20 curated, fixed anchors, max 8), caption/text (80 chars, colour), optional simple draw (bounded strokes) or `Soon` if it threatens the milestone. Pagination `1/4`.
3. **Strip renderer.** New `src/lib/strip-renderer.ts`: pure layout geometry + Canvas 2D renderer for `4cut` (and `polaroid` if time). Shared by preview and export. Handles cover crop, frame colour, gaps, footer/date, caption, stickers, filter. No DOM-to-image library.
4. **Final lock.** Host locks the acknowledged revision via a new finalize route/RPC. Guest becomes read-only. Both reconcile to the same final snapshot. No unlock, no host transfer.
5. **Done screen.** Final strip, `Save strip` (PNG), `Share` (native share with download fallback), `Print` and `HD` cards marked `Soon`, no games. Download renders on the client, shows progress, and names the file `photobooth-{code}-{date}.png`.
6. **Truthful copy.** No "video", "HD $3", "print & ship" or "play together" action unless it actually works.

### Files
`src/components/wizard/steps/style-step.tsx`, `decorate-step.tsx`, `done-step.tsx`, `src/lib/strip-renderer.ts`, `src/lib/photo-strip-finalization.ts` (extend presets), composition finalize route, new `src/components/editor/strip-canvas.tsx`, tests.

### Acceptance
- Filter and sticker changes persist and sync.
- Host lock is enforced server-side; guest cannot edit after lock.
- The downloaded PNG matches the on-screen preview (crop, order, filter, frame, caption, stickers).
- PNG opens correctly on iOS Safari, Android Chrome and desktop Chrome/Edge.
- Render failure, missing photo, OOM and share cancellation have clear fallbacks.
- No payment, print or video button pretends to work.

### Risks
- Canvas filter parity varies by browser. Test each filter in the target browsers; if a filter cannot render faithfully, disable it in both preview and export rather than exporting a different look.
- Emoji stickers render differently per OS. Prefer bundled SVG/PNG stickers for the export.
- Long strips and high DPI can exhaust mobile memory. Cap output dimensions and provide one smaller fallback.

---

## M4 — Polish, cleanup, ship

**Outcome:** the app is ready for real users on real phones, the repo is clean, and the docs match reality.

### Deliverables
1. **Responsive pass.** 320px, 375px, 414px, 768px, 1024px, 1440px. No horizontal scroll. Sticky CTAs respect safe areas.
2. **Accessibility pass.** Keyboard journey, focus rings, labels, live regions, reduced motion, contrast. Fix the top 10 issues, not a full WCAG audit.
3. **State pass.** Loading, empty, error, offline, expired room, partner left, camera denied, save conflict, render failure. Every state has a next action.
4. **Motion pass.** Step transitions, selection, strip build, countdown. 150–320ms. Reduced-motion safe.
5. **Cleanup.** Remove dead dark-theme CSS, unused starter assets, obsolete scripts and stale docs. Keep the archive. Ensure `.env.example` is complete and no secrets are committed.
6. **Verification.** Full test suites, `tsc`, `lint`, production build, two-device manual run, iOS Safari + Android Chrome + desktop, expired-room and third-browser denial.
7. **Docs truth.** Update PROGRESS with real evidence. Fix any doc that describes a feature that does not exist.

### Acceptance
- A fresh phone creates a room; a second device joins; six moments; pick 4; filter; decorate; host locks; both download a correct PNG.
- The room expires and fails closed; photos are not publicly reachable.
- No console errors on the main journey; no layout shift on load.
- `npm run build` passes.
- The repo has no starter junk or contradictory active docs.

---

## 3. What we are deliberately not building

| Item | Why | Revisit |
| --- | --- | --- |
| Real payments / HD upsell | Payment provider, tax, refunds, legal surface. Not needed to prove the product. | After real usage |
| Video capture/download | Different pipeline, storage and cost. | After v1 |
| Print fulfillment | Partner, addresses, support burden. | After v1 |
| Games / "play together" | Separate product surface; screenshots' games are not part of this backend. | Never in this app |
| Solo capture / group of 4 | Backend is a two-participant synchronized room. Needs a different capture model. | After v1 |
| Public result links / Instagram API | New viewer authorization, privacy and retention model. Native file share is enough. | After v1 |
| AI background removal / face tracking | Heavy dependency, privacy questions, latency. CSS filters first. | If users ask |
| Free drag/resize/rotate stickers | Touch/keyboard/export complexity. Fixed anchors first. | After v1 |
| Accounts, cloud gallery, analytics dashboard | Not needed for the anonymous keepsake journey. | After v1 |
| CI pipeline, staging matrix, load tests | You deploy from one machine and read logs. Add only if failures become invisible. | When needed |

---

## 4. Dependency order and handoff

```
M1 tokens/shell/home/booth/invite/size/frame
  └→ M2 ready/shoot/pick + config v2
       └→ M3 filter/decorate/render/lock/done
            └→ M4 polish/cleanup/ship
```

Do not start M2 before M1's shell is stable; do not start M3's renderer before M2's selection is persisted. M4 can begin partially in parallel once M3 is feature-complete.

At the end of each milestone, record in PROGRESS:
- commit hash and date;
- what a human can now do;
- exact commands run and results;
- what is still unverified;
- the next milestone's first task.

**Immediate next action:** M1.1 — replace the global tokens and font, then build the shared shell and home hero. No backend changes. No migration.
