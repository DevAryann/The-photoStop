# MVP launch scope — visual parity edition

**Status:** active. Replaces the previous "right-sized" scope.
**Premise:** two people can make and download a shared keepsake without creating accounts.

---

## 1. What "launched" means

A stranger on a phone opens the site, starts a room, sends the code to a friend, both pick a booth/size/frame, both get ready and capture six synchronized moments, they pick four photos, apply a filter, add a sticker or caption, the host locks the strip, and both download the same PNG. The room expires and the link fails closed.

That is the product. Everything else waits.

---

## 2. In scope for v1

| # | Capability | Done when |
| --- | --- | --- |
| 1 | Home hero with create/join | Start and join work on phone + desktop; no dead "soon" tiles |
| 2 | Booth / size / frame pickers | Choices persist and are shared; the live preview updates |
| 3 | Five-letter invite screen | Code is readable, copy/share work, waiting auto-advances |
| 4 | Get ready screen | Camera, partner preview, backgrounds/filters, toolbar, `I'm ready` |
| 5 | Six-moment synchronized capture | Existing engine, restyled; countdown, progress, retry |
| 6 | Pick 4 of 12 | Exactly four, numbered, live strip, shared and refresh-safe |
| 7 | Filter presets | Eight filters, instant preview, persisted |
| 8 | Decorate | Five emoji choices, up to 8 stickers on fixed anchors, and an 80-character auto-contrast caption; Draw is `Soon` |
| 9 | Host lock + read-only final | Guest cannot edit; both see the same final |
| 10 | Client-rendered PNG download + native share fallback | Correct file on iOS Safari and desktop Chrome |
| 11 | Truthful copy + mobile-first responsive UI | No fake paywall, video, print, games, solo or group-of-4 |
| 12 | Room security and expiry | Third browser and expired link denied; no public photo |

---

## 3. Deliberately cut (do not build now)

| Cut | Why | Revisit if |
| --- | --- | --- |
| Real payments / HD upsell | Provider, tax, refunds, legal surface; not needed to prove the product | Real usage shows willingness to pay |
| Video capture/download | Separate pipeline and storage cost | After v1 |
| Print fulfillment | Partner, addresses, support burden | After v1 |
| Games / "play together" | Separate product; screenshots' games are not this backend | Never in this app |
| Solo mode / group of 4 | Backend is a two-participant synchronized room | After a solo capture design exists |
| Public result links / Instagram API | New viewer authorization and retention model | After v1 |
| AI face filters / background removal | Heavy dependency, privacy, latency | If users ask |
| Free drag/resize/rotate stickers | Touch/keyboard/export complexity | After v1 |
| Accounts, cloud gallery, admin | Not needed for anonymous keepsake | After v1 |
| CI pipeline, staging matrix, load tests | One deployment, low traffic, read logs | When failures are invisible |
| Favourites, themes, undo/redo, filter intensity | Not needed to get a strip out | Users ask for a specific one |

---

## 4. Engineering rules

- **No backend rewrite.** `010`/`011` cover config v2, `012` adds host lock and `013` shares setup. Applied migrations are frozen. See the [migration history gap](../DATABASE.md#current-migration-state) before any separately approved database work.
- **No new UI library.** Tailwind v4 + CSS Modules + inline SVG. No shadcn, Framer Motion, carousel or state library.
- **No fake actions.** A button that cannot do the thing is disabled with `Soon` or omitted.
- **One strip renderer.** Preview and export consume the same geometry/preset module; do not maintain two layouts.
- **Server validates.** Selection refs, config keys, caption, sticker count and lock authority are checked server-side. Never trust the client.
- **Mobile first.** 375px is the design target; desktop is an enhancement.
- **Big milestones.** Four milestones, not fourteen slices. Commit at meaningful checkpoints.
- **Every milestone passes:** `npm run test:capture`, `node scripts/test-webrtc.mjs`, `node scripts/test-webrtc-origin.mjs`, `npx --no-install tsc --noEmit --incremental false`, `npm run lint`, `git diff --check`. Run `npm run build` before M4 ships.

---

## 5. Milestones

| Milestone | What it becomes | Rough size |
| --- | --- | --- |
| M1 | Tokens, font, UI kit, wizard shell, home, booth, invite, size/frame | 2-3 sessions |
| M2 | Get ready, restyled shoot, pick 4, config v2 | 2–3 sessions |
| M3 | Filters, decorate, canvas render, host lock, done/download | 2–3 sessions |
| M4 | Responsive, a11y, states, cleanup, real-device, ship | 1–2 sessions |

Details: [MASTER_ROADMAP.md](MASTER_ROADMAP.md) · [Working timeline](MASTER_ROADMAP.md#5-working-timeline).

---

## 6. The only launch gates

Checked items have [M3 acceptance](PROGRESS.md#m3-acceptance) or [M4 verification](PROGRESS.md#m4-verification) evidence. Browser results cover desktop Chromium with fake cameras. Physical phone checks remain open.

- [ ] Fresh phone creates a room; a second device joins with the code.
- [x] Both choose booth/size/frame and share choices through Ready.
- [x] Six moments captured by both and twelve corresponding photos in the gallery.
- [x] Pick 4 works, persists on refresh, and syncs to the partner.
- [x] Filter and sticker/caption changes persist and sync.
- [x] Host locks; guest sees the same final and cannot edit.
- [ ] Download produces a correct PNG on iOS Safari and desktop Chrome.
- [ ] Expired room fails closed and no photo is publicly reachable. The real 30-minute expiry passed. Live bucket privacy still needs confirmation.
- [x] No fake paywall/video/print/game/solo/group action is clickable.
- [x] `npm run test:capture`, WebRTC/origin, admission and request-security suites, `tsc`, `lint`, `build` and `git diff --check` pass.
- [x] 375px and 1440px layouts reviewed, keyboard and reduced motion checked in Chromium.

Anything not on this list is not a launch blocker.

---

## 7. Decisions already made (defaults)

1. **Default flow:** two-person synchronized room, six moments, 12 photos, pick 4.
2. **Default size:** 4-cut vertical strip. Polaroid is the second size if time allows; 2×2 and 2-cut can ship later.
3. **Default frame:** Classic / White. Seven solid colours in v1.
4. **Default filter:** Original.
5. **Monetization:** no real payments in v1. Premium card is visual-only and labelled `Soon`.
6. **Solo/group:** visible as `Soon`, not functional.
7. **Retention:** room expires at 30 minutes; copy says "expires", not "deleted", until cleanup is verified.
8. **Output:** client-rendered PNG, fixed 4-cut size, native share with download fallback.

If any of these is wrong, change it before M2 starts; after that it becomes a migration/scope change.
