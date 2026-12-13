# UI clone specification — the eleven-screen photobooth flow

**Purpose:** build the flow shown in the supplied screenshots on top of the existing capture, gallery, WebRTC and composition backend.
**Companion:** [DESIGN.md](DESIGN.md) owns colour/type/components. This file owns screens, copy, state and data.
**Rule:** visual parity first; backend behaviour stays. Do not rebuild capture or gallery to achieve a layout.

---

## 1. Flow at a glance

```
Home
 ├─ Start a room ───────────────┐
 └─ Join a room (code) ─────────┤
                                ▼
                    Pick a booth (6)
                                ▼
                    Invite partner (5-letter code)
                                ▼
                    Pick a size (4)
                                ▼
                    Pick a frame (7)
                                ▼
                    Get ready (camera + backgrounds)
                                ▼
                    Shoot (6 synchronized moments)
                                ▼
                    Pick your 4 (from 12 photos)
                                ▼
                    Pick a filter (8 presets)
                                ▼
                    Decorate (stickers / draw / text)
                                ▼
                    Done (final strip + save/share)
```

Routes: keep `/`, `/room/[code]?step=booth|invite|size|frame|ready|shoot|style|decorate|done`, and `/room/[code]/gallery?step=pick` for the completed-session picker. This makes refresh/back work without a client-only wizard state.

Server remains the source of truth for:
- room state, participant count, host, deadline;
- capture session completion and the 12 photo refs;
- composition draft revision/config/lock.

The wizard step is **derived**, not trusted:
- no session yet → `booth`/`invite`/`size`/`frame`;
- session ready but not completed → `ready`/`shoot`;
- completed session → `pick`/`style`/`decorate`/`done`;
- locked → `done` read-only.

---

## 2. Home — `/`

### Layout
- Full-viewport `--gradient-hero` (pink → violet) background.
- White rounded card, max 1180px × ~680px, radius 32px, shadow-lg, centred with 24px page padding.
- Two columns desktop (55/45); single column mobile (copy first, strip second, hide the strip below 480px).
- Top-left `‹ Activities` pill (white, shadow) — can be a no-op/back-to-home for now.

### Left column
1. Small pink badge: `인생네컷 · for two` (or `photo strip · for two` if Korean text is unwanted).
2. `Photobooth` — display 76px/900.
3. Subtitle: `One photo strip, both of you in it, taken from two places at once.`
4. Primary pill: `Start a room` + right-aligned `with your partner` (white 70% opacity). Calls `POST /api/rooms`.
5. Secondary pill: `Join a room` + right-aligned `with a code`. Opens an inline code field (not a new page). Calls `POST /api/rooms/join`.
6. Divider: `Other ways to play`.
7. Three pastel tiles:
   - `Just me` (pink) — **Soon** badge.
   - `Friends, one camera` (blue) — **Soon** badge.
   - `Group of 4` (violet) — **Soon** badge.

### Right column
- Hanging photo strip mock: black top bar, white string/shadow, 4 stacked sample photos, footer `getangie.com` (replace with your domain later), rotated -2deg.
- Use a CSS mock or a real sample image; do not ship someone else's copyrighted photos. Use a generated/placeholder sample.
- On hover, the strip swings 1deg — subtle, reduced-motion safe.

### States
- Creating: button label `Creating room…` + spinner, disabled.
- Join: code input uppercase, 5–20 chars, inline error below.
- Error: inline red text, not a browser alert.
- Existing room cookie: show `Resume room` if a valid capability exists (optional; do not block the main flow).

### Backend reuse
`POST /api/rooms`, `POST /api/rooms/join`, hard navigation to `/room/{code}` (keep the existing cookie-safe behaviour).

---

## 3. Pick a booth — `?step=booth`

### Layout
- Shared shell, no timer yet.
- Title `Pick a booth`, subtitle `Every booth has its own look. Your partner gets the same one.`
- Six wide cards in a row (desktop), horizontal scroll-snap (mobile).
- Card: mini strip illustration on a themed background, title, one-line description, pink circular arrow button bottom-right.
- Selected card: pink ring + check badge.
- Bottom CTA `Next`.

### Booths (v1)
| ID | Name | Description | Look |
| --- | --- | --- | --- |
| `classic` | Classic | clean & bright | white/cream |
| `christmas` | Christmas | cozy christmas night | navy + fairy lights |
| `birthday` | Birthday | party booth | pastel balloons |
| `vintage` | Vintage | 1930s photo automat | red curtain |
| `meme` | Meme | recreate the classics | dot grid |
| `namsan` | Namsan | dinner at the tower | purple city night |

Booths are **visual themes**, not new capture modes. For v1 they set the default frame colour + background pattern + sticker pack. Store `boothId` in the composition config.

### Backend reuse
Share `boothId`, `sizeId` and `frameId` through `/api/rooms/[code]/setup` before the first draft. Cache confirmed choices in `sessionStorage` under `photobooth:setup:<code>` alongside the local stage, background and preview filter. When a choice is pending, Next shows `Saving…` until the save attempt finishes. If it fails, the wizard shows a sync warning. Ready continues polling for a partner's later picks. The first composition save carries the shared choices into the draft.

---

## 4. Invite — `?step=invite`

### Layout
- Title `Send this code to your partner`, subtitle `They type it in, or open your link.`
- White card, max 520px, with five code tiles (or as many characters as the room code uses).
- Two outline buttons: `Copy link`, `Share`.
- Waiting line: pink spinner + `Waiting for your partner…`.
- Below the card: text button `Take photos alone instead` — **Soon** for now; do not route to a broken solo flow.
- When the second participant joins, auto-advance to `size` (and show a 1.2s success state: check + `Partner joined`).

This screen comes **after the booth and before size/frame**, matching the reference. The host waits here for the partner to join, then both continue through size and frame. Do not block the room forever: keep the existing room deadline visible (timer appears once the wizard rail starts).

### Copy/share
- `Copy link` copies `${origin}/room/${code}`.
- `Share` uses `navigator.share` when available; fallback to copy with a toast.
- Keep a selectable code fallback for clipboard-denied browsers.

### Backend reuse
Existing room code, presence and room-state polling. No new endpoint.

---

## 5. Pick a size — `?step=size`

### Layout
- Title `Pick a size`, subtitle `Tap one. Either of you can choose.`
- Four cards in a row (desktop), 2×2 (mobile).
- Card: outline diagram of the layout (pink→violet gradient stroke), name, description.
- Selected: pink ring + pale pink fill + check.

### Sizes
| ID | Name | Description | Output |
| --- | --- | --- | --- |
| `4cut` | 4 cut | the classic strip | 4 landscape photos, vertical strip |
| `2x2` | 2 × 2 | four, on a card | 2×2 grid |
| `2cut` | 2 cut | two big photos | 2 landscape photos, vertical |
| `polaroid` | Polaroid | one shot | 1 square photo + thick bottom |

**v1 scope:** ship `4cut` and `polaroid` first; `2x2` and `2cut` can render with the same canvas layout engine in M3. If time is tight, show them disabled with `Soon` rather than fake them.

Store `sizeId`.

---

## 6. Pick a frame — `?step=frame`

### Layout
- Title `Pick a frame`, subtitle `Your photos go in the white boxes.`
- Category chips (two rows, scroll on mobile): `Simple` (active), `Patterns` (with `NEW` dot), `Christmas`, `Coquette`, `Sweet Dates`, `Scrapbook`, `Collage`, `Travel`, `Food`, `Fall`, `Winter`, `Cozy Frames`, `Namsan`, `Birthday`.
- Seven colour cards: Black, White, Cream, Pink, Blue, Mint, Slate. Each card shows a mini strip with that frame colour.
- Selected: pink ring + pale pink card + check.
- Bottom CTA `Next`.

### v1 scope
- Ship `Simple` with the seven solid colours.
- Other categories are visible but `Soon` (do not ship empty grids). A category chip that is not implemented should be disabled with a tiny `Soon` label.
- Patterns can be CSS (dots, stripes) in M3 if time allows.

Store `frameId` (`black|white|cream|pink|blue|mint|slate`) and map to `backgroundColor` for the existing renderer.

---

## 7. Get ready — `?step=ready`

### Layout
- Shared shell with timer.
- Title `Get ready`, subtitle `Backgrounds and face filters are optional.`
- Two-column desktop:
  - Left (60%): camera stage. Split view when the partner is connected: local camera left, remote camera right, names as small pink pills bottom-left. When alone: single local preview + `Waiting for partner` overlay.
  - Right (40%): setup panel.
- Bottom row under the stage: six empty frame slots (`1–6`) showing capture progress.
- Bottom-right: primary `I'm ready`.

### Setup panel
- Segmented tabs: `Background` | `Face filter`.
- Background grid: circular thumbnails (64px), grouped by category (`TRAVEL`, `COZY`, `SEASONAL`, `SOLID`). v1 backgrounds:
  - `none` (default)
  - 6 CSS gradients / blurred colour fields (no image assets needed)
  - 4 bundled sample images if available.
- Face filter grid: `none`, `soft`, `warm`, `mono`, `vivid` — these are **CSS/canvas filters**, not ML face tracking. Do not claim face detection.
- Bottom toolbar (icon + tiny label, 6 items): `3s` (timer), `1 by 1` (count), `Guide` (thirds overlay), `Flash` (screen flash), `Flip` (front/back camera), `Song` (muted/disabled with `Soon`).
- Only `3s`, `1 by 1`, `Guide`, `Flash`, `Flip` are functional in v1. `Song` is disabled.

### States
- Camera permission: request only here, with a clear explanation and retry.
- Partner offline: show `Waiting for partner…` but allow the host to see the stage; do not start capture until both are ready.
- Both ready: `I'm ready` becomes `Start shooting` for the host (or auto-start after a 3s countdown if both pressed ready).
- Error: inline panel with `Try again` and browser-permission guidance.

### Backend reuse
Existing `use-camera`, `use-room-webrtc`, `SynchronizedCaptureView` camera plumbing. This screen is a restyle + setup state, not a new capture engine.

---

## 8. Shoot — `?step=shoot`

### Layout
- Minimal chrome: step rail + timer only (no Back during an active countdown; Back pauses/aborts with confirmation).
- Title `Say cheese` (or no title once capturing; the stage owns the screen).
- Camera stage: local + remote side by side on desktop; stacked/picture-in-picture on mobile.
- Six progress dots under the stage; current moment highlighted, completed checked.
- Big countdown `3 · 2 · 1` over the stage, white 96px/900 with a soft shadow.
- Flash overlay on capture (white, 120ms).
- After each moment: two thumbnails drop into the strip preview (A/B).
- After moment 6: auto-advance to `pick` with a 1.5s `All six captured` success state.

### Behaviour
- Reuse the existing synchronized six-moment capture, common deadline, missing-side recovery and retry.
- Keep the current countdown length (3s default, configurable in Get ready).
- Do not add filters/backgrounds to the **captured source**; filters are preview/export only (unless you deliberately bake them, which v1 does not).
- If a moment fails on one side, show the existing retry panel in the new visual language.

### Backend reuse
`SynchronizedCaptureView` logic, capture session APIs, WebRTC. Only the presentation layer changes.

---

## 9. Pick your 4 — `/room/[code]/gallery?step=pick`

### Layout
- Title `Pick your 4`, subtitle `Tap a photo to swap it in or out. You both edit the same strip.`
- Desktop: two columns.
  - Left/centre: the 12 captured photos in two rows (or a 6-column filmstrip), each 4:3, with a numbered badge when selected (`1–4`). Unselected photos are dimmed to 55% and have a `+` badge.
  - Right: live strip preview (4 slots) updating instantly.
- Mobile: 3-column photo grid, sticky mini strip at top.
- Bottom CTA `Next` (disabled until exactly 4 are selected).

### Selection rules
- Exactly 4 photos. Default: moments 1–4, participant A (or alternate A/B for variety).
- Tap toggles. If 4 are already selected and the user taps a 5th, replace the oldest selected slot (show a tiny toast `Swapped moment 1`). Do not block with a modal.
- Number badges reflect strip order; provide `Move up`/`Move down` via a small drag handle or arrow buttons for keyboard users.
- Partner edits are shared through the existing composition draft (revision + conflict notice). If a conflict occurs, keep the local selection and show `Partner changed the strip — Load latest`.

### Data
Add to composition config v2:
```ts
selectedPhotos: Array<{
  moment: number;        // 1..6
  position: 'A' | 'B';   // participant position
  slot: 0 | 1 | 2 | 3;   // strip order
}>
```
Validate exactly 4 unique `(moment, position)` pairs and unique slots on the server. Do not accept arbitrary URLs or photo IDs from the client; resolve refs from the session snapshot.

### Backend reuse
Gallery snapshot (`CaptureGallerySnapshot.photos`), existing composition GET/PUT. Additive config fields only.

---

## 10. Pick a filter — `?step=style`

### Layout
- Title `Pick a filter`, subtitle `It changes the whole strip, for both of you.`
- Desktop: strip preview on the left, filter grid on the right.
- Mobile: preview on top, 2-column filter grid below.
- Filter cards: a cropped sample of the first selected photo with the filter applied, name below, selected ring + check.
- Bottom CTA `Next`.

### Filters (v1)
| ID | Name | CSS filter |
| --- | --- | --- |
| `original` | Original | `none` |
| `mono` | Mono | `grayscale(100%)` |
| `retro` | Retro | `sepia(35%) saturate(85%) contrast(92%) brightness(106%)` |
| `film` | Film | `contrast(108%) saturate(88%) sepia(12%)` |
| `cool` | Cool | `saturate(105%) hue-rotate(-8deg) brightness(102%)` |
| `peach` | Peach | `sepia(18%) saturate(118%) hue-rotate(-10deg) brightness(104%)` |
| `automat` | Automat | `contrast(115%) saturate(110%) brightness(96%)` |
| `tower` | Tower Glow | `sepia(10%) saturate(120%) hue-rotate(8deg) brightness(108%)` |

These map to `photoFilter` in the existing config (extend the allowed list; keep `original|vintage|grayscale|warm` as aliases so old drafts still render).

---

## 11. Decorate — `?step=decorate`

### Layout
- Title `Decorate`, subtitle `Make the strip yours with stickers and a caption.`
- Desktop: strip preview left, controls right.
- Mobile: preview top, controls below.
- Segmented tabs: `Stickers`, disabled `Draw · Soon`, `Text`.
- Sticker grid: five white 56px tiles in a wrapping grid.
- `Save decorations` saves edits. `Finish` (pink pill) opens Done once the draft is saved. A saved strip can continue without decorations.

### Stickers
- Five emoji: heart, star, sparkle, flower and smiley. Emoji appearance can vary by OS.
- Tap a sticker to fill the next free anchor (four corners and four mid-edges, eight placements maximum). Remove a sticker from the placed list.
- The larger pack, pagination and free placement are deferred.

### Draw and text
- Draw remains a disabled `Soon` tab.
- Text accepts one footer caption, up to 80 characters. Preview and PNG use the same automatic contrast colour for the selected frame. Manual caption colour is deferred.

Save through the existing `stickers` and `caption` draft fields.

---

## 12. Done — `?step=done`

### Layout
- Title `Your strip is ready`.
- At 768px and wider, strip preview on the left and action panel on the right. Below 768px, stack the strip above the actions. The panel is at most 520px wide.
- Action panel:
  1. Primary 56px pill `Save strip` — downloads the PNG.
  2. White secondary pills with a 1px `--line` border: `Share` and disabled `Copy link · Soon`.
  3. Two informational cards: `Print this strip · Soon` and `HD download · Premium coming soon`. Both are non-interactive; no price or fulfillment partner is shown.
- Omit extra quality actions, payments, video and games.

### Final behaviour
- The host locks the acknowledged revision with `Lock strip`; the guest sees a waiting message while the draft is unlocked.
- The guest learns of the lock within one 10-second poll or on focus, keeps unsaved edits in the open editor, and can no longer save or edit there. Both participants can open the same locked strip on Done.
- Client Canvas uses the shared preview geometry and caps the output at 1200×4096. The filename `photobooth-{code}-{yyyy-mm-dd}.png` and the footer date use the UTC lock date.
- Announce `Preparing your strip…`, `Saved to your device` or the render failure in the status region. A render failure offers `Retry PNG`.
- Share uses native file sharing when supported and falls back to downloading the PNG. Cancelling the system sheet restores both actions without downloading.

### Backend reuse
The synchronized composition's finalize route accepts `{ expectedRevision }`. It derives the host and session from authorized room state and calls the service-role-only RPC from `012_finalize_capture_composition.sql`. Rendering uses private signed photo previews; the final PNG is generated on-device. Locking preserves the room's original expiry.

---

## 13. Config v2 (additive)

Legacy v1 config (migration `009` / `is_valid_photo_strip_render_config`):
```ts
{ backgroundColor, stripStyle, photoFilter, stickers, caption }
```

Current v2:
```ts
{
  schemaVersion: 2,
  boothId: 'classic' | 'christmas' | 'birthday' | 'vintage' | 'meme' | 'namsan',
  sizeId: '4cut' | '2x2' | '2cut' | 'polaroid',
  frameId: 'black' | 'white' | 'cream' | 'pink' | 'blue' | 'mint' | 'slate',
  backgroundColor: string,        // derived from frameId, kept for old renderer
  stripStyle: 'plain' | 'polaroid' | 'retro',
  photoFilter: PhotoFilter,       // extended list
  selectedPhotos: SelectedPhoto[], // exactly 4, unique slots
  stickers: PhotoStripSticker[],  // bounded
  caption: string
}
```

Implementation notes:
- `010_composition_config_v2.sql` extends the SQL validator. V1 configs remain readable for old drafts.
- `011_repair_composition_validators.sql` re-applies the shipped validator bodies on databases that recorded `010` before its `CASE` fix. Both are applied on `faiwhrqwpakfrnrdpmvi`.
- `src/lib/capture-composition.ts`, `capture-composition-client.ts` and the composition route validate and save the v2 shape using the exact keys above.
- Do not trust `selectedPhotos` blindly: resolve each `(moment, position)` against the session snapshot and reject unknown/duplicate pairs.
- Bound arrays and strings; no URLs, CSS, HTML or font names from the client.
- Keep the v1 compatibility path when changing this config.

---

## 14. Screen-to-code map

| Screen | New / changed files | Reuses |
| --- | --- | --- |
| Home | `src/app/page.tsx` | room create/join APIs |
| Shell + rail | `src/components/wizard/wizard-shell.tsx`, `step-rail.tsx` | room state/deadline |
| Booth | `src/components/wizard/steps/booth-step.tsx` | shared room setup |
| Invite | `.../invite-step.tsx` | room presence, code |
| Size | `.../size-step.tsx` | shared room setup |
| Frame | `.../frame-step.tsx` | shared room setup |
| Ready | `.../ready-step.tsx`, restyled camera components | `use-camera`, `use-room-webrtc` |
| Shoot | restyled `synchronized-capture-view.tsx` | capture session APIs |
| Pick | `.../pick-step.tsx` | gallery snapshot, composition |
| Filter | `src/components/wizard/steps/style-step.tsx` | composition config |
| Decorate | `src/components/wizard/steps/decorate-step.tsx` | composition config |
| Done | `src/components/wizard/steps/done-step.tsx`, `src/lib/strip-renderer.ts` | composition lock, canvas |
| UI kit | `src/components/ui/button.tsx`, `pill.tsx`, `option-card.tsx`, `dialog.tsx`, `toast.tsx`, `icons.tsx` | — |

Keep components small. No barrel files. No new state library: React state + the existing hooks are enough.

---

## 15. What not to clone

- **Games / "Play something together"** — separate product, needs its own backend and content. Omit or mark `Soon`.
- **Real payments / HD upsell** — no payment provider in v1. Visual card only, labelled `Soon`.
- **Print fulfillment** — no partner, no address collection, no order state.
- **Video download** — no video capture in v1.
- **Group of 4 / solo capture** — the backend is a two-participant synchronized room. Show as `Soon`; do not fake a working button.
- **Public result links / Instagram share** — no public viewer/authorization model. Native share of the file is fine.
- **AI face filters / background removal** — not in v1. CSS filters and colour backgrounds only.

---

## 16. Acceptance per screen

These are release checks. The [M3 acceptance record](project-roadmap/PROGRESS.md#m3-acceptance) covers the two desktop profiles and manual Share cancellation; physical-device parity remains open.

| Screen | Done when |
| --- | --- |
| Home | Start and Join both work on phone + desktop; no dead tiles; gradient hero looks intentional at 375px and 1440px |
| Booth | Selection persists on refresh; partner sees the same booth after joining |
| Invite | Code is readable, copy/share work, waiting state auto-advances to Size when partner joins |
| Size | Four cards render; selected size drives the strip preview geometry |
| Frame | Seven colours render; selected frame updates the live preview |
| Ready | Camera permission, partner preview, background/filter tabs and toolbar render; `I'm ready` starts capture |
| Shoot | Six moments capture with countdown, progress and retry; auto-advance to Pick |
| Pick | Exactly 4 selected, live preview, refresh retains selection, partner conflict is visible |
| Filter | Eight filters preview instantly; selection persists and syncs |
| Decorate | Stickers add/remove within the bound; caption works; skip works |
| Done | Host locks, both see the same strip, PNG downloads and opens correctly on iOS/Android/desktop |
